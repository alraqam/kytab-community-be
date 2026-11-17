"""Registration, login, /me."""

from datetime import datetime, timezone

import pytest
from sqlalchemy import func, select

from src.backend.core.rate_limit import MAX_ATTEMPTS
from src.backend.identity.auth.models.auth import Session, User
from src.backend.identity.auth.services.email import decode_verification_token
from src.backend.identity.auth.services.security import TokenService, hash_token
from src.backend.identity.profile.models.profile import Profile
from src.backend.library.shelf.models.shelf import Shelf
from tests import factories
from tests.identity.auth.conftest import API

pytestmark = pytest.mark.integration

REGISTER = dict(username="new_reader", email="new@example.com", password="Good-Pass-1", fullname="New Reader")


async def _user_count(db_session) -> int:
    return await db_session.scalar(select(func.count()).select_from(User))


# --------------------------------------------------------------------------- #
# Register
# --------------------------------------------------------------------------- #

async def test_register_creates_unverified_user_with_profile_and_default_shelves(client, db_session, celery_calls):
    response = await client.post(f"{API}/register", json=REGISTER)

    assert response.status_code == 201, response.text
    body = response.json()
    assert body["username"] == "new_reader"
    assert body["is_verified"] is False
    assert "hashed_password" not in body and "password" not in body
    user = await db_session.get(User, body["id"])
    assert user.has_password is True and user.role == "user"
    profile = await db_session.scalar(select(Profile).where(Profile.user_id == user.id))
    assert profile.fullname == "New Reader"
    shelves = (await db_session.scalars(select(Shelf.name).where(Shelf.user_id == user.id))).all()
    assert sorted(shelves) == ["currently_reading", "did_not_finish", "read", "want_to_read"]
    (args, _), = celery_calls.named("send_verification_email")
    assert args[0] == "new@example.com"
    assert decode_verification_token(args[1]) == user.id


async def test_register_duplicate_username_any_case_returns_409(client, db_session, user):
    before = await _user_count(db_session)

    response = await client.post(f"{API}/register", json={**REGISTER, "username": user.username.upper()})

    assert response.status_code == 409
    assert await _user_count(db_session) == before


async def test_register_duplicate_email_returns_409(client, db_session, user):
    before = await _user_count(db_session)

    response = await client.post(f"{API}/register", json={**REGISTER, "email": user.email})

    assert response.status_code == 409
    assert await _user_count(db_session) == before


async def test_register_duplicate_email_in_other_case_returns_409(client, db_session, user):
    before = await _user_count(db_session)

    response = await client.post(f"{API}/register", json={**REGISTER, "email": user.email.upper()})

    assert response.status_code == 409
    assert await _user_count(db_session) == before


@pytest.mark.parametrize("field, value, status", [
    ("username", "1bad", 400),
    ("username", "ab", 422),
    ("email", "not-an-email", 422),
    ("password", "weak", 400),
    ("password", 12345678, 400),
    ("fullname", "", 422),
    ("fullname", "a" * 513, 422),
])
async def test_register_invalid_field_is_rejected_without_creating_user(client, db_session, field, value, status):
    response = await client.post(f"{API}/register", json={**REGISTER, field: value})

    assert response.status_code == status, response.text
    assert await _user_count(db_session) == 0


@pytest.mark.parametrize("missing", ["username", "email", "password", "fullname"])
async def test_register_missing_field_returns_422(client, missing):
    payload = {k: v for k, v in REGISTER.items() if k != missing}

    response = await client.post(f"{API}/register", json=payload)

    assert response.status_code == 422


async def test_register_ignores_role_in_payload(client, db_session):
    response = await client.post(f"{API}/register", json={**REGISTER, "role": "admin", "is_verified": True})

    assert response.status_code == 201
    user = await db_session.get(User, response.json()["id"])
    assert user.role == "user"
    assert user.is_verified is False


async def test_register_after_repeated_duplicate_failures_returns_429(client, user):
    for _ in range(MAX_ATTEMPTS):
        await client.post(f"{API}/register", json={**REGISTER, "username": user.username})

    response = await client.post(f"{API}/register", json=REGISTER)

    assert response.status_code == 429


# --------------------------------------------------------------------------- #
# Login
# --------------------------------------------------------------------------- #

async def test_login_with_username_returns_tokens_and_creates_session(do_login, db_session, user):
    response = await do_login(user.username, **{"user-agent": "pytest-device"})

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["token_type"] == "Bearer"
    assert TokenService().decode(body["access_token"])["sub"] == str(user.id)
    session_row = await db_session.get(Session, body["session_id"])
    assert session_row.user_id == user.id
    assert session_row.refresh_token_hash == hash_token(body["refresh_token"])
    assert session_row.device_label == "pytest-device"
    assert session_row.revoked_at is None


async def test_login_with_email_returns_tokens(do_login, user):
    response = await do_login(user.email)

    assert response.status_code == 200, response.text


async def test_login_with_username_in_other_case_returns_tokens(do_login, user):
    response = await do_login(f"  {user.username.upper()} ")

    assert response.status_code == 200, response.text


async def test_login_with_email_in_other_case_returns_tokens(do_login, user):
    response = await do_login(user.email.upper())

    assert response.status_code == 200, response.text


async def test_login_wrong_password_and_unknown_user_give_same_401(do_login, user):
    wrong_password = await do_login(user.username, "Wrong-Pass-1")
    unknown_user = await do_login("nobody_here", "Wrong-Pass-1")

    assert wrong_password.status_code == unknown_user.status_code == 401
    assert wrong_password.json() == unknown_user.json()


async def test_login_unverified_user_returns_403(do_login, db_session):
    user = await factories.make_user(db_session, is_verified=False)

    response = await do_login(user.username)

    assert response.status_code == 403


async def test_login_unverified_user_with_wrong_password_returns_401(do_login, db_session):
    # Otherwise "unverified" leaks that the account exists without knowing the password.
    user = await factories.make_user(db_session, is_verified=False)

    response = await do_login(user.username, "Wrong-Pass-1")

    assert response.status_code == 401


async def test_login_suspended_user_returns_403_and_creates_no_session(do_login, db_session):
    user = await factories.make_user(db_session, is_active=False)

    response = await do_login(user.username)

    assert response.status_code == 403
    assert await db_session.scalar(select(func.count()).select_from(Session)) == 0


async def test_login_soft_deleted_user_restores_account(do_login, db_session):
    user = await factories.make_user(db_session, is_deleted=True, deleted_at=datetime.now(timezone.utc))

    response = await do_login(user.username)

    assert response.status_code == 200
    await db_session.refresh(user)
    assert user.is_deleted is False and user.deleted_at is None


async def test_login_with_2fa_enabled_returns_pre_auth_token_not_access_token(do_login, db_session, user_2fa):
    response = await do_login(user_2fa.username)

    assert response.status_code == 200
    body = response.json()
    assert body["two_factor_required"] is True
    assert "access_token" not in body
    assert await db_session.scalar(select(func.count()).select_from(Session)) == 0


async def test_login_after_max_failures_is_locked_even_with_correct_password(do_login, user):
    for _ in range(MAX_ATTEMPTS):
        await do_login(user.username, "Wrong-Pass-1")

    response = await do_login(user.username)

    assert response.status_code == 429


async def test_login_success_resets_failure_counter(do_login, user):
    for _ in range(MAX_ATTEMPTS - 1):
        await do_login(user.username, "Wrong-Pass-1")
    assert (await do_login(user.username)).status_code == 200

    for _ in range(MAX_ATTEMPTS - 1):
        await do_login(user.username, "Wrong-Pass-1")

    assert (await do_login(user.username)).status_code == 200


async def test_login_lockout_cannot_be_bypassed_by_switching_to_email(do_login, user):
    for _ in range(MAX_ATTEMPTS):
        await do_login(user.username, "Wrong-Pass-1")

    response = await do_login(user.email, "Wrong-Pass-1")

    assert response.status_code == 429


@pytest.mark.parametrize("variant", [str.upper, str.title, lambda u: f" {u}"], ids=["upper", "title", "space"])
async def test_login_lockout_cannot_be_bypassed_by_changing_username_case(do_login, user, variant):
    for _ in range(MAX_ATTEMPTS):
        await do_login(user.username, "Wrong-Pass-1")

    response = await do_login(variant(user.username), "Wrong-Pass-1")

    assert response.status_code == 429


# --------------------------------------------------------------------------- #
# /me
# --------------------------------------------------------------------------- #

@pytest.mark.parametrize("headers", [
    {},
    {"Authorization": "Bearer garbage"},
    {"Authorization": "Basic dXNlcjpwYXNz"},
])
async def test_me_without_valid_bearer_returns_401(client, headers):
    response = await client.get(f"{API}/me", headers=headers)

    assert response.status_code == 401


async def test_me_with_refresh_token_returns_401(client, user):
    token = TokenService().encode(str(user.id), is_refresh=True)

    response = await client.get(f"{API}/me", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 401


async def test_me_for_hard_deleted_user_returns_401(client, db_session, user, auth_headers):
    await db_session.delete(user)
    await db_session.flush()

    response = await client.get(f"{API}/me", headers=auth_headers)

    assert response.status_code == 401


async def test_me_when_suspended_returns_403(client, db_session, user, auth_headers):
    user.is_active = False
    await db_session.flush()

    response = await client.get(f"{API}/me", headers=auth_headers)

    assert response.status_code == 403


async def test_me_when_account_soft_deleted_returns_401(client, db_session, user, auth_headers):
    user.is_deleted = True
    user.deleted_at = datetime.now(timezone.utc)
    await db_session.flush()

    response = await client.get(f"{API}/me", headers=auth_headers)

    assert response.status_code == 401


async def test_me_does_not_expose_secrets(client, db_session, user_2fa):
    response = await client.get(f"{API}/me", headers=factories.auth_headers(user_2fa))

    assert response.status_code == 200
    assert {"hashed_password", "totp_secret"}.isdisjoint(response.json())


async def test_register_stores_email_lowercased(client, db_session):
    response = await client.post(f"{API}/register", json={**REGISTER, "email": "Mixed.Case@Example.COM"})

    assert response.status_code == 201
    assert response.json()["email"] == "mixed.case@example.com"


async def test_login_lockout_does_not_lock_other_accounts(do_login, user, other_user):
    for _ in range(MAX_ATTEMPTS):
        await do_login(user.username, "Wrong-Pass-1")

    assert (await do_login(other_user.username)).status_code == 200
