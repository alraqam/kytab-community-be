import time
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock

import pytest
import time_machine
from jose import jwt

from src.backend.core.settings import settings
from src.backend.identity.auth.exceptions.auth import InvalidTokenError
from src.backend.identity.auth.managers.auth import AuthManager
from src.backend.identity.auth.services.email import create_verification_token
from src.backend.identity.auth.services.security import PasswordService, TokenService, hash_token

pytestmark = pytest.mark.unit


@pytest.fixture
def host_timezone(monkeypatch):
    """Switches the process timezone for one test and restores UTC afterwards."""

    def _set(tz: str):
        monkeypatch.setenv("TZ", tz)
        time.tzset()

    yield _set
    monkeypatch.setenv("TZ", "UTC")
    time.tzset()


def _lifetime_seconds(payload: dict) -> float:
    return payload["exp"] - datetime.now(timezone.utc).timestamp()


# --- lifetime / timezone ---------------------------------------------------- #

@pytest.mark.parametrize("tz", ["UTC", "Asia/Tashkent", "America/New_York"])
def test_access_token_lifetime_matches_setting_in_any_host_timezone(host_timezone, tz):
    host_timezone(tz)
    service = TokenService()

    payload = service.decode(service.encode("1"))

    assert _lifetime_seconds(payload) == pytest.approx(settings.ACCESS_EXPIRES * 60, abs=5)


@pytest.mark.parametrize("tz", ["UTC", "Asia/Tashkent", "America/New_York"])
def test_refresh_token_lifetime_matches_setting_in_any_host_timezone(host_timezone, tz):
    host_timezone(tz)
    service = TokenService()

    payload = service.decode(service.encode("1", is_refresh=True))

    assert _lifetime_seconds(payload) == pytest.approx(settings.REFRESH_EXPIRES * 60, abs=5)


@pytest.mark.parametrize("tz", ["UTC", "Asia/Tashkent", "America/New_York"])
def test_two_factor_pending_token_lives_five_minutes_in_any_host_timezone(host_timezone, tz):
    host_timezone(tz)
    service = TokenService()

    payload = service.decode(service.encode_two_factor_pending("1"))

    assert _lifetime_seconds(payload) == pytest.approx(5 * 60, abs=5)


# --- claims ------------------------------------------------------------------ #

def test_encode_access_token_sets_subject_and_access_flag():
    service = TokenService()

    payload = service.decode(service.encode("42"))

    assert payload["sub"] == "42"
    assert payload["is_refresh"] is False


def test_encode_refresh_token_sets_refresh_flag():
    service = TokenService()

    payload = service.decode(service.encode("42", is_refresh=True))

    assert payload["is_refresh"] is True


def test_encode_gives_each_token_a_unique_jti():
    service = TokenService()

    jtis = {service.decode(service.encode("1"))["jti"] for _ in range(50)}

    assert len(jtis) == 50


# --- rejection ---------------------------------------------------------------- #

def test_decode_when_expired_raises_invalid_token():
    service = TokenService()
    with time_machine.travel(datetime.now(timezone.utc) - timedelta(minutes=settings.ACCESS_EXPIRES + 1)):
        token = service.encode("1")

    with pytest.raises(InvalidTokenError):
        service.decode(token)


def test_decode_just_before_expiry_succeeds():
    service = TokenService()
    with time_machine.travel(datetime.now(timezone.utc) - timedelta(minutes=settings.ACCESS_EXPIRES - 1)):
        token = service.encode("1")

    assert service.decode(token)["sub"] == "1"


def test_decode_when_signature_tampered_raises_invalid_token():
    service = TokenService()
    header, payload, signature = service.encode("1").split(".")
    tampered = f"{header}.{payload}.{signature[:-2]}{'AA' if signature[-2:] != 'AA' else 'BB'}"

    with pytest.raises(InvalidTokenError):
        service.decode(tampered)


def test_decode_when_payload_swapped_to_other_user_raises_invalid_token():
    service = TokenService()
    _, _, signature = service.encode("1").split(".")
    header, payload, _ = service.encode("2").split(".")

    with pytest.raises(InvalidTokenError):
        service.decode(f"{header}.{payload}.{signature}")


def test_decode_when_signed_with_other_secret_raises_invalid_token():
    forged = jwt.encode(
        {"sub": "1", "is_refresh": False, "exp": datetime.now(timezone.utc) + timedelta(minutes=5)},
        "not-the-real-secret",
        algorithm="HS256",
    )

    with pytest.raises(InvalidTokenError):
        TokenService().decode(forged)


def test_decode_when_alg_none_raises_invalid_token():
    import base64
    import json

    def b64(data: dict) -> str:
        return base64.urlsafe_b64encode(json.dumps(data).encode()).rstrip(b"=").decode()

    exp = int((datetime.now(timezone.utc) + timedelta(minutes=5)).timestamp())
    unsigned = f"{b64({'alg': 'none', 'typ': 'JWT'})}.{b64({'sub': '1', 'is_refresh': False, 'exp': exp})}."

    with pytest.raises(InvalidTokenError):
        TokenService().decode(unsigned)


@pytest.mark.parametrize("garbage", ["", "abc", "a.b.c", "Bearer x.y.z"])
def test_decode_when_garbage_raises_invalid_token(garbage):
    with pytest.raises(InvalidTokenError):
        TokenService().decode(garbage)


# --- token type confusion at get_me (rejected before any DB lookup) ----------- #

@pytest.fixture
def auth_manager():
    manager = AuthManager(MagicMock())
    manager.user_repo = MagicMock()  # must never be reached in these tests
    return manager


async def test_get_me_when_refresh_token_raises_invalid_token(auth_manager):
    token = TokenService().encode("1", is_refresh=True)

    with pytest.raises(InvalidTokenError):
        await auth_manager.get_me(token)
    auth_manager.user_repo.get_user_by_id.assert_not_called()


async def test_get_me_when_two_factor_pending_token_raises_invalid_token(auth_manager):
    token = TokenService().encode_two_factor_pending("1")

    with pytest.raises(InvalidTokenError):
        await auth_manager.get_me(token)
    auth_manager.user_repo.get_user_by_id.assert_not_called()


async def test_get_me_when_email_verification_token_raises_invalid_token(auth_manager):
    # Same signing secret as access tokens; must not work as a bearer token.
    token = create_verification_token(1)

    with pytest.raises(InvalidTokenError):
        await auth_manager.get_me(token)
    auth_manager.user_repo.get_user_by_id.assert_not_called()


@pytest.mark.parametrize("sub", [None, "", "abc", "-1", "1.5"])
async def test_get_me_when_subject_not_a_user_id_raises_invalid_token(auth_manager, sub):
    claims = {"is_refresh": False, "exp": datetime.now(timezone.utc) + timedelta(minutes=5)}
    if sub is not None:
        claims["sub"] = sub
    token = jwt.encode(claims, settings.TOKEN_SECRET_KEY, algorithm=settings.TOKEN_ALGORITHM)

    with pytest.raises(InvalidTokenError):
        await auth_manager.get_me(token)
    auth_manager.user_repo.get_user_by_id.assert_not_called()


# --- passwords / hashing ------------------------------------------------------ #

def test_password_hash_verifies_only_the_original_password():
    service = PasswordService()
    hashed = service.hash("Correct-Horse-1")

    assert hashed != "Correct-Horse-1"
    assert service.verify("Correct-Horse-1", hashed) is True
    assert service.verify("correct-Horse-1", hashed) is False


def test_password_hash_is_salted():
    service = PasswordService()

    assert service.hash("Same-Pass-1") != service.hash("Same-Pass-1")


def test_hash_token_is_deterministic_sha256_hex():
    assert hash_token("abc") == hash_token("abc")
    assert hash_token("abc") != hash_token("abd")
    assert len(hash_token("abc")) == 64
