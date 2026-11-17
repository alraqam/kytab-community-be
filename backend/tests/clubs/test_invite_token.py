from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
import time_machine
from jose import jwt

from src.backend.clubs.club_membership.services.email import create_club_invite_token, decode_club_invite_token
from src.backend.core.settings import settings
from src.backend.identity.auth.exceptions.auth import InvalidTokenError

pytestmark = pytest.mark.unit

INVITATION = SimpleNamespace(id=31, club_id=5)


def _signed(claims: dict, key: str = None) -> str:
    claims.setdefault("exp", datetime.now(timezone.utc) + timedelta(days=1))
    return jwt.encode(claims, key or settings.CLUB_INVITE_SECRET_KEY, algorithm="HS256")


async def test_invite_token_round_trip_returns_invitation_id():
    assert await decode_club_invite_token(create_club_invite_token(INVITATION)) == 31


async def test_invite_token_valid_just_before_14_days():
    with time_machine.travel(datetime.now(timezone.utc) - timedelta(days=13, hours=23)):
        token = create_club_invite_token(INVITATION)

    assert await decode_club_invite_token(token) == 31


async def test_invite_token_after_14_days_raises_invalid_token():
    with time_machine.travel(datetime.now(timezone.utc) - timedelta(days=14, minutes=1)):
        token = create_club_invite_token(INVITATION)

    with pytest.raises(InvalidTokenError):
        await decode_club_invite_token(token)


async def test_invite_token_signed_with_access_token_secret_raises_invalid_token():
    token = _signed({"inv": "31", "type": "club_invite"}, key=settings.TOKEN_SECRET_KEY)

    with pytest.raises(InvalidTokenError):
        await decode_club_invite_token(token)


async def test_invite_token_with_wrong_type_raises_invalid_token():
    with pytest.raises(InvalidTokenError):
        await decode_club_invite_token(_signed({"inv": "31", "type": "password_reset"}))


@pytest.mark.parametrize("claims", [{"type": "club_invite"}, {"type": "club_invite", "inv": "abc"}])
async def test_invite_token_with_missing_or_bad_invitation_id_raises_invalid_token(claims):
    with pytest.raises(InvalidTokenError):
        await decode_club_invite_token(_signed(claims))


@pytest.mark.parametrize("garbage", ["", "abc", "a.b.c"])
async def test_invite_token_garbage_raises_invalid_token(garbage):
    with pytest.raises(InvalidTokenError):
        await decode_club_invite_token(garbage)
