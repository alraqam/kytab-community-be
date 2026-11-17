import re
from datetime import datetime, timedelta, timezone

import pyotp
import pytest
import time_machine

from src.backend.identity.auth.services.two_factor import RECOVERY_CODE_COUNT, TOTPService, generate_recovery_codes

pytestmark = pytest.mark.unit

NOW = datetime(2026, 11, 17, 12, 0, 15, tzinfo=timezone.utc)


def _code_at(secret: str, moment: datetime) -> str:
    return pyotp.TOTP(secret).at(moment)


def test_generate_secret_is_base32_and_random():
    service = TOTPService()

    secrets = {service.generate_secret() for _ in range(20)}

    assert len(secrets) == 20
    assert all(re.fullmatch(r"[A-Z2-7]{32}", s) for s in secrets)


def test_provisioning_uri_contains_issuer_and_email():
    uri = TOTPService().provisioning_uri("JBSWY3DPEHPK3PXP", "reader@example.com")

    assert uri.startswith("otpauth://totp/")
    assert "issuer=BookClub" in uri
    assert "reader%40example.com" in uri


@pytest.mark.parametrize("offset_seconds", [0, -30, 30])
def test_verify_accepts_current_and_adjacent_window(offset_seconds):
    secret = pyotp.random_base32()
    code = _code_at(secret, NOW + timedelta(seconds=offset_seconds))

    with time_machine.travel(NOW, tick=False):
        assert TOTPService().verify(secret, code) is True


@pytest.mark.parametrize("offset_seconds", [-90, 90])
def test_verify_rejects_code_two_windows_away(offset_seconds):
    secret = pyotp.random_base32()
    code = _code_at(secret, NOW + timedelta(seconds=offset_seconds))

    with time_machine.travel(NOW, tick=False):
        assert TOTPService().verify(secret, code) is False


@pytest.mark.parametrize("code", ["", "000000x", "12345", "abcdef"])
def test_verify_rejects_malformed_code(code):
    with time_machine.travel(NOW, tick=False):
        assert TOTPService().verify(pyotp.random_base32(), code) is False


def test_verify_rejects_code_of_other_secret():
    code = _code_at(pyotp.random_base32(), NOW)

    with time_machine.travel(NOW, tick=False):
        assert TOTPService().verify(pyotp.random_base32(), code) is False


def test_recovery_codes_default_count_unique_and_hex():
    codes = generate_recovery_codes()

    assert len(codes) == RECOVERY_CODE_COUNT
    assert len(set(codes)) == RECOVERY_CODE_COUNT
    assert all(re.fullmatch(r"[0-9a-f]{10}", c) for c in codes)
