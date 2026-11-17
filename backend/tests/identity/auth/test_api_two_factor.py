"""TOTP two-factor authentication (FR-ACC-05) and OAuth sign-in (FR-ACC-03)."""

from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock

import time_machine

import pyotp
import pytest
from sqlalchemy import func, select

from src.backend.core.rate_limit import MAX_ATTEMPTS
from src.backend.identity.auth.exceptions.auth import InvalidOAuthTokenError
from src.backend.identity.auth.models.auth import OAuthAccount, User
from src.backend.identity.auth.services.oauth import OAuthService
from src.backend.identity.profile.models.profile import Profile
from src.backend.library.shelf.models.shelf import Shelf
from tests import factories
from tests.identity.auth.conftest import API, login

pytestmark = pytest.mark.integration

TWO_FA = "/api/v1/2fa"


async def _pre_auth(client, user) -> str:
    response = await login(client, user.username)
    assert response.json().get("two_factor_required"), response.text
    return response.json()["pre_auth_token"]


def _code(user) -> str:
    return pyotp.TOTP(user.totp_secret).now()


# --------------------------------------------------------------------------- #
# Setup / enable / disable
# --------------------------------------------------------------------------- #

async def test_setup_then_enable_with_valid_code_returns_recovery_codes(client, db_session, user, auth_headers):
    setup = await client.post(f"{TWO_FA}/setup", headers=auth_headers)
    assert setup.status_code == 200
    secret = setup.json()["secret"]

    response = await client.post(f"{TWO_FA}/enable", headers=auth_headers, json={"code": pyotp.TOTP(secret).now()})

    assert response.status_code == 200
    assert len(response.json()["recovery_codes"]) == 10
    await db_session.refresh(user)
    assert user.is_2fa_enabled is True


async def test_enable_with_wrong_code_returns_401_and_stays_disabled(client, db_session, user, auth_headers):
    await client.post(f"{TWO_FA}/setup", headers=auth_headers)

    response = await client.post(f"{TWO_FA}/enable", headers=auth_headers, json={"code": "000000"})

    assert response.status_code == 401
    await db_session.refresh(user)
    assert user.is_2fa_enabled is False


async def test_enable_without_setup_returns_400(client, auth_headers):
    response = await client.post(f"{TWO_FA}/enable", headers=auth_headers, json={"code": "123456"})

    assert response.status_code == 400


async def test_setup_when_already_enabled_returns_409_and_keeps_secret(client, db_session, user_2fa):
    old_secret = user_2fa.totp_secret

    response = await client.post(f"{TWO_FA}/setup", headers=factories.auth_headers(user_2fa))

    assert response.status_code == 409
    await db_session.refresh(user_2fa)
    assert user_2fa.totp_secret == old_secret


async def test_disable_with_wrong_password_returns_401(client, db_session, user_2fa):
    response = await client.post(
        f"{TWO_FA}/disable", headers=factories.auth_headers(user_2fa), json={"password": "Wrong-Pass-1"}
    )

    assert response.status_code == 401
    await db_session.refresh(user_2fa)
    assert user_2fa.is_2fa_enabled is True


async def test_disable_with_password_turns_off_and_clears_secret(client, db_session, user_2fa):
    response = await client.post(
        f"{TWO_FA}/disable", headers=factories.auth_headers(user_2fa), json={"password": factories.DEFAULT_PASSWORD}
    )

    assert response.status_code == 204
    await db_session.refresh(user_2fa)
    assert user_2fa.is_2fa_enabled is False and user_2fa.totp_secret is None


# --------------------------------------------------------------------------- #
# Verify (second login step)
# --------------------------------------------------------------------------- #

async def test_verify_with_valid_totp_issues_tokens(client, user_2fa):
    pre_auth = await _pre_auth(client, user_2fa)

    response = await client.post(f"{TWO_FA}/verify", json={"pre_auth_token": pre_auth, "code": _code(user_2fa)})

    assert response.status_code == 200
    assert "access_token" in response.json()


async def test_verify_with_wrong_code_returns_401(client, user_2fa):
    pre_auth = await _pre_auth(client, user_2fa)

    response = await client.post(f"{TWO_FA}/verify", json={"pre_auth_token": pre_auth, "code": "000000"})

    assert response.status_code == 401


async def test_verify_with_access_token_instead_of_pre_auth_returns_401(client, user_2fa):
    response = await client.post(f"{TWO_FA}/verify", json={
        "pre_auth_token": factories.access_token(user_2fa), "code": _code(user_2fa),
    })

    assert response.status_code == 401


async def test_recovery_code_works_exactly_once(client, user, auth_headers):
    setup = await client.post(f"{TWO_FA}/setup", headers=auth_headers)
    secret = setup.json()["secret"]
    codes = (await client.post(f"{TWO_FA}/enable", headers=auth_headers,
                               json={"code": pyotp.TOTP(secret).now()})).json()["recovery_codes"]

    first = await client.post(f"{TWO_FA}/verify", json={"pre_auth_token": await _pre_auth(client, user), "code": codes[0]})
    second = await client.post(f"{TWO_FA}/verify", json={"pre_auth_token": await _pre_auth(client, user), "code": codes[0]})

    assert first.status_code == 200
    assert second.status_code == 401


async def test_verify_brute_force_is_limited_per_user_not_per_pre_auth_token(client, user_2fa):
    # With the password known, each new login gives a fresh pre-auth token. The
    # lockout must follow the account, or the 6-digit code can be brute-forced.
    pre_auth = await _pre_auth(client, user_2fa)
    for _ in range(MAX_ATTEMPTS):
        await client.post(f"{TWO_FA}/verify", json={"pre_auth_token": pre_auth, "code": "000000"})

    with time_machine.travel(datetime.now(timezone.utc) + timedelta(seconds=5)):
        fresh_pre_auth = await _pre_auth(client, user_2fa)  # a later login -> different token
        assert fresh_pre_auth != pre_auth
        response = await client.post(f"{TWO_FA}/verify", json={"pre_auth_token": fresh_pre_auth, "code": "000000"})

    assert response.status_code == 429


async def test_verify_same_totp_code_cannot_be_replayed(client, user_2fa):
    code = _code(user_2fa)
    first = await client.post(f"{TWO_FA}/verify", json={"pre_auth_token": await _pre_auth(client, user_2fa), "code": code})

    second = await client.post(f"{TWO_FA}/verify", json={"pre_auth_token": await _pre_auth(client, user_2fa), "code": code})

    assert first.status_code == 200
    assert second.status_code == 401


# --------------------------------------------------------------------------- #
# OAuth (provider verification is the mocked edge)
# --------------------------------------------------------------------------- #

def _claims(**overrides):
    claims = {"sub": "google-sub-1", "email": "oauth@example.com", "email_verified": True, "name": "OAuth Person"}
    claims.update(overrides)
    return claims


@pytest.fixture
def oauth_claims(mocker):
    def _set(claims=None, error=None):
        mock = AsyncMock(return_value=claims, side_effect=error)
        mocker.patch.object(OAuthService, "verify", mock)
        return mock
    return _set


async def test_oauth_new_email_creates_verified_passwordless_user(client, db_session, oauth_claims):
    oauth_claims(_claims())

    response = await client.post(f"{API}/oauth/google", json={"id_token": "tok"})

    assert response.status_code == 200, response.text
    user = await db_session.scalar(select(User).where(User.email == "oauth@example.com"))
    assert user.is_verified is True and user.has_password is False
    assert (await db_session.scalar(select(Profile).where(Profile.user_id == user.id))).fullname == "OAuth Person"
    assert await db_session.scalar(select(func.count()).select_from(Shelf).where(Shelf.user_id == user.id)) == 4
    link = await db_session.scalar(select(OAuthAccount).where(OAuthAccount.user_id == user.id))
    assert (link.provider, link.provider_user_id) == ("google", "google-sub-1")


async def test_oauth_verified_email_links_existing_account(client, db_session, user, oauth_claims):
    oauth_claims(_claims(email=user.email))

    response = await client.post(f"{API}/oauth/google", json={"id_token": "tok"})

    assert response.status_code == 200
    assert await db_session.scalar(select(func.count()).select_from(User)) == 1
    assert await db_session.scalar(select(OAuthAccount.user_id)) == user.id


async def test_oauth_known_subject_signs_in_same_user_even_if_email_changed(client, db_session, user, oauth_claims):
    db_session.add(OAuthAccount(user_id=user.id, provider="google", provider_user_id="google-sub-1"))
    await db_session.flush()
    oauth_claims(_claims(email="different@example.com"))

    response = await client.post(f"{API}/oauth/google", json={"id_token": "tok"})

    assert response.status_code == 200
    assert response.json()["access_token"]
    assert await db_session.scalar(select(func.count()).select_from(User)) == 1


@pytest.mark.parametrize("claims", [_claims(email_verified=False), _claims(email_verified="false"), _claims(email=None)])
async def test_oauth_without_verified_email_returns_403(client, db_session, oauth_claims, claims):
    oauth_claims(claims)

    response = await client.post(f"{API}/oauth/google", json={"id_token": "tok"})

    assert response.status_code == 403
    assert await db_session.scalar(select(func.count()).select_from(User)) == 0


async def test_oauth_invalid_provider_token_returns_401(client, oauth_claims):
    oauth_claims(error=InvalidOAuthTokenError("bad token"))

    response = await client.post(f"{API}/oauth/google", json={"id_token": "tok"})

    assert response.status_code == 401


async def test_oauth_unknown_provider_returns_422(client):
    response = await client.post(f"{API}/oauth/facebook", json={"id_token": "tok"})

    assert response.status_code == 422


async def test_oauth_for_suspended_user_returns_403(client, db_session, oauth_claims):
    user = await factories.make_user(db_session, is_active=False)
    oauth_claims(_claims(email=user.email))

    response = await client.post(f"{API}/oauth/google", json={"id_token": "tok"})

    assert response.status_code == 403


async def test_oauth_sign_in_still_requires_2fa_when_enabled(client, db_session, user_2fa, oauth_claims):
    oauth_claims(_claims(email=user_2fa.email))

    response = await client.post(f"{API}/oauth/google", json={"id_token": "tok"})

    assert response.status_code == 200
    assert "access_token" not in response.json()
    assert response.json().get("two_factor_required") is True


async def test_oauth_2fa_pre_auth_token_completes_with_totp(client, user_2fa, oauth_claims):
    oauth_claims(_claims(email=user_2fa.email))
    pre_auth = (await client.post(f"{API}/oauth/google", json={"id_token": "tok"})).json()["pre_auth_token"]

    response = await client.post(f"{TWO_FA}/verify", json={"pre_auth_token": pre_auth, "code": _code(user_2fa)})

    assert response.status_code == 200
    assert "access_token" in response.json()


async def test_oauth_known_subject_with_2fa_also_requires_code(client, db_session, user_2fa, oauth_claims):
    db_session.add(OAuthAccount(user_id=user_2fa.id, provider="google", provider_user_id="google-sub-1"))
    await db_session.flush()
    oauth_claims(_claims(email=user_2fa.email))

    response = await client.post(f"{API}/oauth/google", json={"id_token": "tok"})

    assert response.json().get("two_factor_required") is True
    assert "access_token" not in response.json()
