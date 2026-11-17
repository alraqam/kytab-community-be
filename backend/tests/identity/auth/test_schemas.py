import pytest
from pydantic import ValidationError

from src.backend.identity.auth.exceptions.auth import InvalidUsernameError, WeakPasswordError
from src.backend.identity.auth.schemas.auth import ResetPassword, UserRegister

pytestmark = pytest.mark.unit

VALID = dict(username="reader_1", email="reader@example.com", password="Good-Pass-1", fullname="Reader One")


def _register(**overrides):
    return UserRegister(**{**VALID, **overrides})


def test_register_valid_payload_lowercases_username():
    assert _register(username="Reader_ONE").username == "reader_one"


@pytest.mark.parametrize("username", ["1reader", "_reader", "rea der", "reader-1", "rëader", "читатель"])
def test_register_rejects_bad_username_format(username):
    with pytest.raises((InvalidUsernameError, ValidationError)):
        _register(username=username)


@pytest.mark.parametrize("username", ["ab", "a" * 101])
def test_register_rejects_username_length(username):
    with pytest.raises(ValidationError):
        _register(username=username)


@pytest.mark.parametrize("email", ["not-an-email", "a@", "@b.com", ""])
def test_register_rejects_invalid_email(email):
    with pytest.raises(ValidationError):
        _register(email=email)


@pytest.mark.parametrize(
    "password",
    [
        "Sh-1a",          # too short
        "lower-case-1",   # no uppercase
        "UPPER-CASE-1",   # no lowercase
        "No-Digits-Here", # no digit
        "NoSpecial123",   # no special character
    ],
)
def test_register_rejects_weak_password(password):
    with pytest.raises((WeakPasswordError, ValidationError)):
        _register(password=password)


@pytest.mark.parametrize("password", ["Good-Pass-1", "Пароль-Good-1", "Aa1_aaaa"])
def test_register_accepts_strong_password(password):
    assert _register(password=password).password == password


def test_register_rejects_non_string_password():
    with pytest.raises((WeakPasswordError, ValidationError)):
        _register(password=12345678)


def test_register_rejects_fullname_longer_than_profile_column():
    # Profile.fullname is String(512); longer input would fail at the DB with a 500.
    with pytest.raises(ValidationError):
        _register(fullname="a" * 513)


def test_register_rejects_empty_fullname():
    with pytest.raises(ValidationError):
        _register(fullname="")


def test_reset_password_validates_new_password_strength():
    with pytest.raises((WeakPasswordError, ValidationError)):
        ResetPassword(token="t", new_password="weak")
