"""Refresh, logout, sessions (FR-ACC-02)."""

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from src.backend.identity.auth.models.auth import Session
from src.backend.identity.auth.services.security import TokenService
from tests import factories
from tests.identity.auth.conftest import API, login

pytestmark = pytest.mark.integration


# --------------------------------------------------------------------------- #
# Refresh
# --------------------------------------------------------------------------- #

async def test_refresh_rotates_token_pair(client, db_session, user, logged_in):
    response = await client.post(f"{API}/refresh", json={"refresh_token": logged_in["refresh_token"]})

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["refresh_token"] != logged_in["refresh_token"]
    assert body["session_id"] == logged_in["session_id"]
    assert TokenService().decode(body["access_token"])["sub"] == str(user.id)


async def test_refresh_with_already_rotated_token_returns_401(client, logged_in):
    await client.post(f"{API}/refresh", json={"refresh_token": logged_in["refresh_token"]})

    response = await client.post(f"{API}/refresh", json={"refresh_token": logged_in["refresh_token"]})

    assert response.status_code == 401


async def test_refresh_with_access_token_returns_401(client, logged_in):
    response = await client.post(f"{API}/refresh", json={"refresh_token": logged_in["access_token"]})

    assert response.status_code == 401


async def test_refresh_with_valid_jwt_but_no_session_returns_401(client, user):
    token = TokenService().encode(str(user.id), is_refresh=True)

    response = await client.post(f"{API}/refresh", json={"refresh_token": token})

    assert response.status_code == 401


async def test_refresh_after_session_revoked_returns_401(client, db_session, logged_in):
    session_row = await db_session.get(Session, logged_in["session_id"])
    session_row.revoked_at = datetime.now(timezone.utc)
    await db_session.flush()

    response = await client.post(f"{API}/refresh", json={"refresh_token": logged_in["refresh_token"]})

    assert response.status_code == 401


async def test_refresh_after_session_expired_returns_401(client, db_session, logged_in):
    session_row = await db_session.get(Session, logged_in["session_id"])
    session_row.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
    await db_session.flush()

    response = await client.post(f"{API}/refresh", json={"refresh_token": logged_in["refresh_token"]})

    assert response.status_code == 401


async def test_refresh_when_user_suspended_returns_403(client, db_session, user, logged_in):
    user.is_active = False
    await db_session.flush()

    response = await client.post(f"{API}/refresh", json={"refresh_token": logged_in["refresh_token"]})

    assert response.status_code == 403


@pytest.mark.parametrize("token", ["", "garbage", "a.b.c"])
async def test_refresh_with_garbage_returns_401(client, token):
    response = await client.post(f"{API}/refresh", json={"refresh_token": token})

    assert response.status_code == 401


# --------------------------------------------------------------------------- #
# Logout
# --------------------------------------------------------------------------- #

async def test_logout_revokes_session_and_refresh_stops_working(client, db_session, logged_in):
    response = await client.post(f"{API}/logout", json={"refresh_token": logged_in["refresh_token"]})

    assert response.status_code == 204
    session_row = await db_session.get(Session, logged_in["session_id"])
    await db_session.refresh(session_row)
    assert session_row.revoked_at is not None
    refresh = await client.post(f"{API}/refresh", json={"refresh_token": logged_in["refresh_token"]})
    assert refresh.status_code == 401


@pytest.mark.parametrize("token", ["", "garbage", "a.b.c"])
async def test_logout_with_garbage_token_returns_401(client, token):
    response = await client.post(f"{API}/logout", json={"refresh_token": token})

    assert response.status_code == 401


async def test_logout_with_access_token_returns_401(client, logged_in):
    response = await client.post(f"{API}/logout", json={"refresh_token": logged_in["access_token"]})

    assert response.status_code == 401


async def test_logout_with_unknown_refresh_token_returns_401(client, user):
    token = TokenService().encode(str(user.id), is_refresh=True)

    response = await client.post(f"{API}/logout", json={"refresh_token": token})

    assert response.status_code == 401


async def test_logout_twice_with_same_token_is_harmless(client, db_session, logged_in):
    await client.post(f"{API}/logout", json={"refresh_token": logged_in["refresh_token"]})

    response = await client.post(f"{API}/logout", json={"refresh_token": logged_in["refresh_token"]})

    assert response.status_code in (204, 401)
    session_row = await db_session.get(Session, logged_in["session_id"])
    await db_session.refresh(session_row)
    assert session_row.revoked_at is not None


# --------------------------------------------------------------------------- #
# Sessions list / revoke
# --------------------------------------------------------------------------- #

async def test_sessions_list_shows_only_own_active_sessions(client, db_session, user, other_user):
    first = (await login(client, user.username)).json()
    second = (await login(client, user.username)).json()
    await login(client, other_user.username)
    await client.post(f"{API}/logout", json={"refresh_token": first["refresh_token"]})

    response = await client.get("/api/v1/session/", headers=factories.auth_headers(user))

    assert response.status_code == 200
    assert [s["id"] for s in response.json()] == [second["session_id"]]
    assert response.json()[0]["user_id"] == user.id


async def test_sessions_list_hides_expired_sessions(client, db_session, user, logged_in):
    session_row = await db_session.get(Session, logged_in["session_id"])
    session_row.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    await db_session.flush()

    response = await client.get("/api/v1/session/", headers=factories.auth_headers(user))

    assert response.json() == []


async def test_revoke_own_session_revokes_it(client, db_session, user, logged_in):
    response = await client.delete(f"/api/v1/session/{logged_in['session_id']}", headers=factories.auth_headers(user))

    assert response.status_code == 200
    session_row = await db_session.get(Session, logged_in["session_id"])
    await db_session.refresh(session_row)
    assert session_row.revoked_at is not None


async def test_revoke_other_users_session_returns_403_and_keeps_it(client, db_session, other_user, logged_in):
    response = await client.delete(
        f"/api/v1/session/{logged_in['session_id']}", headers=factories.auth_headers(other_user)
    )

    assert response.status_code == 403
    session_row = await db_session.get(Session, logged_in["session_id"])
    await db_session.refresh(session_row)
    assert session_row.revoked_at is None


async def test_revoke_unknown_session_returns_404(client, auth_headers):
    response = await client.delete("/api/v1/session/999999", headers=auth_headers)

    assert response.status_code == 404


async def test_revoke_without_auth_returns_401(client, logged_in):
    response = await client.delete(f"/api/v1/session/{logged_in['session_id']}")

    assert response.status_code == 401
