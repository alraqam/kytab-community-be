"""Email verification, password change/reset, account info, deletion."""

from datetime import datetime, timedelta, timezone

import pytest
import time_machine
from sqlalchemy import select

from src.backend.core.rate_limit import MAX_ATTEMPTS
from src.backend.identity.auth.models.auth import Session, User
from src.backend.identity.auth.services.email import create_password_reset_token, create_verification_token
from tests import factories
from tests.identity.auth.conftest import API, login

pytestmark = pytest.mark.integration

NEW_PASSWORD = "Brand-New-Pass-2"


# --------------------------------------------------------------------------- #
# Verify email
# --------------------------------------------------------------------------- #

async def test_verify_email_marks_user_verified(client, db_session):
    user = await factories.make_user(db_session, is_verified=False)

    response = await client.get(f"{API}/verify-email", params={"token": create_verification_token(user.id)})

    assert response.status_code == 200
    await db_session.refresh(user)
    assert user.is_verified is True


async def test_verify_email_with_expired_link_returns_400(client, db_session):
    user = await factories.make_user(db_session, is_verified=False)
    with time_machine.travel(datetime.now(timezone.utc) - timedelta(hours=25)):
        token = create_verification_token(user.id)

    response = await client.get(f"{API}/verify-email", params={"token": token})

    assert response.status_code == 400
    await db_session.refresh(user)
    assert user.is_verified is False


async def test_verify_email_with_garbage_token_returns_error_with_string_detail(client):
    response = await client.get(f"{API}/verify-email", params={"token": "garbage"})

    assert response.status_code in (400, 401)
    assert response.json()["detail"] == "Invalid verification token"


async def test_verify_email_with_access_token_is_rejected(client, db_session):
    user = await factories.make_user(db_session, is_verified=False)

    response = await client.get(f"{API}/verify-email", params={"token": factories.access_token(user)})

    assert response.status_code in (400, 401)
    await db_session.refresh(user)
    assert user.is_verified is False


async def test_verify_email_for_deleted_user_returns_404(client):
    response = await client.get(f"{API}/verify-email", params={"token": create_verification_token(999999)})

    assert response.status_code == 404


async def test_resend_verification_by_email_and_username_sends_link(client, db_session, celery_calls):
    user = await factories.make_user(db_session, is_verified=False)

    await client.post(f"{API}/resend-verification", json={"email": user.email})
    await client.post(f"{API}/resend-verification", json={"email": user.username})

    assert [a[0] for a, _ in celery_calls.named("send_verification_email")] == [user.email, user.email]


async def test_resend_verification_for_verified_or_unknown_sends_nothing_same_response(client, user, celery_calls):
    verified = await client.post(f"{API}/resend-verification", json={"email": user.email})
    unknown = await client.post(f"{API}/resend-verification", json={"email": "ghost@example.com"})

    assert verified.status_code == unknown.status_code == 200
    assert verified.json() == unknown.json()
    assert celery_calls.named("send_verification_email") == []


# --------------------------------------------------------------------------- #
# Forgot / reset password (FR-ACC-04)
# --------------------------------------------------------------------------- #

async def test_forgot_password_for_verified_user_sends_reset_email(client, user, celery_calls):
    response = await client.post(f"{API}/forgot-password", json={"email": user.email})

    assert response.status_code == 200
    (args, _), = celery_calls.named("send_password_reset_email")
    assert args[0] == user.email


async def test_forgot_password_unknown_and_unverified_look_identical_and_send_nothing(client, db_session, celery_calls):
    unverified = await factories.make_user(db_session, is_verified=False)

    unknown = await client.post(f"{API}/forgot-password", json={"email": "ghost@example.com"})
    not_verified = await client.post(f"{API}/forgot-password", json={"email": unverified.email})

    assert unknown.status_code == not_verified.status_code == 200
    assert unknown.json() == not_verified.json()
    assert celery_calls.named("send_password_reset_email") == []


async def test_forgot_password_rate_limited_after_max_requests(client, user):
    for _ in range(MAX_ATTEMPTS):
        await client.post(f"{API}/forgot-password", json={"email": user.email})

    response = await client.post(f"{API}/forgot-password", json={"email": user.email})

    assert response.status_code == 429


async def test_reset_password_changes_password_and_revokes_all_sessions(client, db_session, user):
    first = (await login(client, user.username)).json()
    token = create_password_reset_token(user)

    response = await client.post(f"{API}/reset-password", json={"token": token, "new_password": NEW_PASSWORD})

    assert response.status_code == 204
    assert (await login(client, user.username)).status_code == 401
    assert (await login(client, user.username, NEW_PASSWORD)).status_code == 200
    refresh = await client.post(f"{API}/refresh", json={"refresh_token": first["refresh_token"]})
    assert refresh.status_code == 401


async def test_reset_password_token_is_single_use(client, user):
    token = create_password_reset_token(user)
    await client.post(f"{API}/reset-password", json={"token": token, "new_password": NEW_PASSWORD})

    response = await client.post(f"{API}/reset-password", json={"token": token, "new_password": "Another-Pass-3"})

    assert response.status_code in (400, 401)


async def test_reset_password_with_weak_new_password_returns_400_and_keeps_old(client, user):
    token = create_password_reset_token(user)

    response = await client.post(f"{API}/reset-password", json={"token": token, "new_password": "weak"})

    assert response.status_code == 400
    assert (await login(client, user.username)).status_code == 200


async def test_reset_password_with_garbage_token_returns_401(client):
    response = await client.post(f"{API}/reset-password", json={"token": "garbage", "new_password": NEW_PASSWORD})

    assert response.status_code == 401


# --------------------------------------------------------------------------- #
# Change password
# --------------------------------------------------------------------------- #

async def test_change_password_with_correct_old_password(client, user, auth_headers):
    response = await client.put(f"{API}/password", headers=auth_headers, json={
        "old_password": factories.DEFAULT_PASSWORD, "new_password": NEW_PASSWORD,
    })

    assert response.status_code == 204
    assert (await login(client, user.username, NEW_PASSWORD)).status_code == 200


@pytest.mark.parametrize("old_password", ["Wrong-Pass-1", None])
async def test_change_password_with_wrong_or_missing_old_password_returns_401(client, user, auth_headers, old_password):
    response = await client.put(f"{API}/password", headers=auth_headers, json={
        "old_password": old_password, "new_password": NEW_PASSWORD,
    })

    assert response.status_code == 401
    assert (await login(client, user.username)).status_code == 200


async def test_change_password_for_oauth_user_without_password_needs_no_old_password(client, db_session):
    user = await factories.make_user(db_session, has_password=False)

    response = await client.put(f"{API}/password", headers=factories.auth_headers(user), json={
        "new_password": NEW_PASSWORD,
    })

    assert response.status_code == 204
    await db_session.refresh(user)
    assert user.has_password is True


async def test_change_password_revokes_other_sessions(client, user, auth_headers):
    # ASVS L2 (NFR-SEC-01) V3.3: a password change ends the other sessions.
    other_device = (await login(client, user.username)).json()

    await client.put(f"{API}/password", headers=auth_headers, json={
        "old_password": factories.DEFAULT_PASSWORD, "new_password": NEW_PASSWORD,
    })

    refresh = await client.post(f"{API}/refresh", json={"refresh_token": other_device["refresh_token"]})
    assert refresh.status_code == 401


async def test_change_password_keeps_the_callers_session_when_given(client, user, auth_headers):
    this_device = (await login(client, user.username)).json()
    other_device = (await login(client, user.username)).json()

    await client.put(f"{API}/password", headers=auth_headers, json={
        "old_password": factories.DEFAULT_PASSWORD, "new_password": NEW_PASSWORD,
        "session_id": this_device["session_id"],
    })

    kept = await client.post(f"{API}/refresh", json={"refresh_token": this_device["refresh_token"]})
    ended = await client.post(f"{API}/refresh", json={"refresh_token": other_device["refresh_token"]})
    assert kept.status_code == 200
    assert ended.status_code == 401


async def test_change_password_cannot_keep_another_users_session(client, db_session, user, other_user, auth_headers):
    others = (await login(client, other_user.username)).json()

    await client.put(f"{API}/password", headers=auth_headers, json={
        "old_password": factories.DEFAULT_PASSWORD, "new_password": NEW_PASSWORD,
        "session_id": others["session_id"],
    })

    # Not touched: only the caller's own sessions are revoked.
    refresh = await client.post(f"{API}/refresh", json={"refresh_token": others["refresh_token"]})
    assert refresh.status_code == 200


# --------------------------------------------------------------------------- #
# Update username / email (FR-ACC-06)
# --------------------------------------------------------------------------- #

async def test_update_username_sets_changed_at(client, db_session, user, auth_headers):
    response = await client.put(f"{API}/info", headers=auth_headers, json={"username": "renamed", "email": user.email})

    assert response.status_code == 204
    await db_session.refresh(user)
    assert user.username == "renamed"
    assert user.username_changed_at is not None


async def test_update_username_again_within_30_days_returns_409(client, db_session, auth_headers, user):
    user.username_changed_at = datetime.now(timezone.utc) - timedelta(days=29)
    await db_session.flush()

    response = await client.put(f"{API}/info", headers=auth_headers, json={"username": "renamed", "email": user.email})

    assert response.status_code == 409
    await db_session.refresh(user)
    assert user.username != "renamed"


async def test_update_username_after_30_days_succeeds(client, db_session, auth_headers, user):
    user.username_changed_at = datetime.now(timezone.utc) - timedelta(days=31)
    await db_session.flush()

    response = await client.put(f"{API}/info", headers=auth_headers, json={"username": "renamed", "email": user.email})

    assert response.status_code == 204


async def test_update_keeping_same_username_does_not_start_cooldown(client, db_session, user, auth_headers):
    response = await client.put(f"{API}/info", headers=auth_headers, json={"username": user.username, "email": user.email})

    assert response.status_code == 204
    await db_session.refresh(user)
    assert user.username_changed_at is None


async def test_update_to_taken_username_returns_409(client, auth_headers, user, other_user):
    response = await client.put(f"{API}/info", headers=auth_headers, json={
        "username": other_user.username, "email": user.email,
    })

    assert response.status_code == 409


async def test_update_to_taken_email_returns_409(client, auth_headers, user, other_user):
    response = await client.put(f"{API}/info", headers=auth_headers, json={
        "username": user.username, "email": other_user.email,
    })

    assert response.status_code == 409


async def test_update_email_requires_verifying_the_new_address(client, db_session, user, auth_headers, celery_calls):
    # FR-ACC-01: the account's email must be verified. Changing it must not keep
    # is_verified=True for an address nobody has confirmed.
    response = await client.put(f"{API}/info", headers=auth_headers, json={
        "username": user.username, "email": "changed@example.com",
    })

    assert response.status_code == 204
    await db_session.refresh(user)
    assert user.email == "changed@example.com"
    assert user.is_verified is False
    (args, _), = celery_calls.named("send_verification_email")
    assert args[0] == "changed@example.com"


async def test_update_email_case_only_change_keeps_verification(client, db_session, user, auth_headers, celery_calls):
    response = await client.put(f"{API}/info", headers=auth_headers, json={
        "username": user.username, "email": user.email.upper(),
    })

    assert response.status_code == 204
    await db_session.refresh(user)
    assert user.is_verified is True
    assert celery_calls.named("send_verification_email") == []


# --------------------------------------------------------------------------- #
# Delete account (FR-ACC-07)
# --------------------------------------------------------------------------- #

async def test_delete_account_soft_deletes_and_revokes_sessions(client, db_session, user, logged_in, auth_headers):
    response = await client.delete(f"{API}/delete", headers=auth_headers)

    assert response.status_code == 200
    await db_session.refresh(user)
    assert user.is_deleted is True and user.deleted_at is not None
    refresh = await client.post(f"{API}/refresh", json={"refresh_token": logged_in["refresh_token"]})
    assert refresh.status_code == 401
    assert (await client.get(f"{API}/me", headers=auth_headers)).status_code == 401


async def test_sign_in_after_delete_restores_account(client, db_session, user, auth_headers):
    await client.delete(f"{API}/delete", headers=auth_headers)

    response = await login(client, user.username)

    assert response.status_code == 200
    await db_session.refresh(user)
    assert user.is_deleted is False
