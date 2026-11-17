"""Proves the test harness works: DB, rollback isolation, auth headers, mocked edges."""

import pytest
from sqlalchemy import func, select

from src.backend.identity.auth.models.auth import User

pytestmark = pytest.mark.integration


async def test_me_with_factory_user_returns_that_user(client, user, auth_headers):
    response = await client.get("/api/v1/auth/me", headers=auth_headers)

    assert response.status_code == 200, response.text
    assert response.json()["id"] == user.id
    assert response.json()["username"] == user.username


async def test_rows_from_previous_test_are_rolled_back(db_session):
    count = await db_session.scalar(select(func.count()).select_from(User))

    assert count == 0


async def test_register_dispatches_verification_email_without_broker(client, db_session, celery_calls):
    response = await client.post("/api/v1/auth/register", json={
        "username": "smoke_user",
        "email": "smoke@example.com",
        "password": "Smoke-Pass-123!",
        "fullname": "Smoke User",
    })

    assert response.status_code in (200, 201), response.text
    calls = celery_calls.named("send_verification_email")
    assert len(calls) == 1
    assert calls[0][0][0] == "smoke@example.com"
    assert await db_session.scalar(select(User.id).where(User.username == "smoke_user")) is not None
