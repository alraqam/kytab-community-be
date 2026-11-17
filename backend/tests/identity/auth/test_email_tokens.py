"""Email verification and password reset tokens."""

from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
import time_machine
from jose import ExpiredSignatureError, JWTError, jwt

from src.backend.core.settings import settings
from src.backend.identity.auth.exceptions.auth import InvalidTokenError, InvalidTokenTypeError
from src.backend.identity.auth.services.email import (
    create_password_reset_token,
    create_verification_token,
    decode_password_reset_token,
    decode_verification_token,
)

pytestmark = pytest.mark.unit


def _user(user_id=7, hashed_password="$argon2id$hash-v1"):
    return SimpleNamespace(id=user_id, hashed_password=hashed_password)


def _manager_returning(user):
    return SimpleNamespace(get_user_by_id=AsyncMock(return_value=user))


# --- email verification -------------------------------------------------------- #

def test_verification_token_round_trip_returns_user_id():
    assert decode_verification_token(create_verification_token(15)) == 15


def test_verification_token_after_24_hours_raises_expired():
    with time_machine.travel(datetime.now(timezone.utc) - timedelta(hours=24, minutes=1)):
        token = create_verification_token(15)

    with pytest.raises(ExpiredSignatureError):
        decode_verification_token(token)


def test_verification_decode_when_wrong_type_raises_invalid_token_type():
    token = jwt.encode(
        {"sub": "15", "type": "something_else", "exp": datetime.now(timezone.utc) + timedelta(hours=1)},
        settings.TOKEN_SECRET_KEY, algorithm="HS256",
    )

    with pytest.raises(InvalidTokenTypeError):
        decode_verification_token(token)


def test_verification_decode_when_access_token_given_raises_invalid_token_type():
    from src.backend.identity.auth.services.security import TokenService

    with pytest.raises(InvalidTokenTypeError):
        decode_verification_token(TokenService().encode("15"))


def test_verification_decode_when_tampered_raises_jwt_error():
    token = create_verification_token(15)

    with pytest.raises(JWTError):
        decode_verification_token(token[:-3] + "xyz")


# --- password reset ------------------------------------------------------------- #

async def test_reset_token_round_trip_returns_user_id():
    user = _user()

    user_id = await decode_password_reset_token(create_password_reset_token(user), _manager_returning(user))

    assert user_id == user.id


async def test_reset_token_after_password_changed_raises_invalid_token():
    user = _user(hashed_password="old-hash")
    token = create_password_reset_token(user)
    user.hashed_password = "new-hash"  # password was reset once already

    with pytest.raises(InvalidTokenError):
        await decode_password_reset_token(token, _manager_returning(user))


async def test_reset_token_after_10_minutes_raises_invalid_token():
    user = _user()
    with time_machine.travel(datetime.now(timezone.utc) - timedelta(minutes=10, seconds=30)):
        token = create_password_reset_token(user)

    with pytest.raises(InvalidTokenError):
        await decode_password_reset_token(token, _manager_returning(user))


async def test_reset_token_for_deleted_user_raises_invalid_token():
    token = create_password_reset_token(_user())

    with pytest.raises(InvalidTokenError):
        await decode_password_reset_token(token, _manager_returning(None))


async def test_reset_decode_when_verification_token_given_raises_invalid_token():
    user = _user()

    with pytest.raises(InvalidTokenError):
        await decode_password_reset_token(create_verification_token(user.id), _manager_returning(user))


async def test_reset_decode_when_token_of_other_user_with_swapped_sub_raises_invalid_token():
    victim, attacker = _user(1, "victim-hash"), _user(2, "attacker-hash")
    token = create_password_reset_token(attacker)
    header, _, signature = token.split(".")
    forged_claims = jwt.encode(
        {"sub": "1", "type": "password_reset", "exp": datetime.now(timezone.utc) + timedelta(minutes=5)},
        "irrelevant", algorithm="HS256",
    ).split(".")[1]

    with pytest.raises(InvalidTokenError):
        await decode_password_reset_token(f"{header}.{forged_claims}.{signature}", _manager_returning(victim))


@pytest.mark.parametrize("garbage", ["", "abc", "a.b.c"])
async def test_reset_decode_when_garbage_raises_invalid_token(garbage):
    with pytest.raises(InvalidTokenError):
        await decode_password_reset_token(garbage, _manager_returning(_user()))


async def test_reset_decode_when_sub_not_numeric_raises_invalid_token():
    user = _user()
    token = jwt.encode(
        {"sub": "abc", "type": "password_reset", "exp": datetime.now(timezone.utc) + timedelta(minutes=5)},
        settings.TOKEN_SECRET_KEY + user.hashed_password, algorithm="HS256",
    )

    with pytest.raises(InvalidTokenError):
        await decode_password_reset_token(token, _manager_returning(user))
