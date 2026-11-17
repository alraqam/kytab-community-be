import re
from datetime import datetime
from enum import Enum

from pydantic import BaseModel, Field, EmailStr, field_validator

from src.backend.identity.auth.exceptions.auth import InvalidUsernameError
from src.backend.identity.auth.validators.password import validate_password


class UserRoleEnum(str, Enum):
    """System-level user roles.

    - user: regular reader.
    - admin: full platform access, including role management and configuration.
    - moderator: platform moderator (staff below admin); handles moderation,
      announcements, and club enforcement, but cannot manage roles or configuration.
    - librarian: catalog curator.
    """

    user = "user"
    admin = "admin"
    moderator = "moderator"
    librarian = "librarian"

# Roles that count as platform staff (admin or platform moderator).
STAFF_ROLES = frozenset({UserRoleEnum.admin, UserRoleEnum.moderator})


class Token(BaseModel):
    """Authentication token pair returned after successful login or token refresh."""

    access_token: str
    refresh_token: str
    session_id: int
    token_type: str = "Bearer"

class RefreshToken(BaseModel):
    """Request payload for refreshing the access token using a refresh token."""

    refresh_token: str

class UserBase(BaseModel):
    """Shared user fields with username format validation; base for register and update schemas."""

    username: str = Field(min_length=3, max_length=100)
    email: EmailStr

    @field_validator("username")
    @classmethod
    def validate_username(cls, value: str) -> str:
        """Validates that the username starts with a letter and contains only letters, digits, and underscores.

        Args:
            value: Username string to validate.

        Returns:
            The username lowercased.

        Raises:
            InvalidUsernameError: When the username does not match the required format.
        """
        if not re.fullmatch(r'^[A-Za-z][A-Za-z0-9_]*$', value):
            raise InvalidUsernameError("Username must consist of letters and numbers")
        return value.lower()

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        """Stores emails lowercased so "A@x.com" and "a@x.com" are the same account.

        Args:
            value: Validated email address.

        Returns:
            The email lowercased.
        """
        return value.lower()


class UserRegister(UserBase):
    """Request payload for registering a new user; validates password strength on input."""

    password: str
    fullname: str = Field(min_length=1, max_length=512)

    @field_validator("password", mode="before")
    @classmethod
    def validate_password(cls, value):
        """Validates the password against strength requirements.

        Args:
            value: Plain-text password to validate.

        Returns:
            The original password string if valid.
        """
        return validate_password(value)

class ChangeUserPassword(BaseModel):
    """Request payload for changing the user's password; validates the new password on input.

    old_password may be omitted only by users without a password yet (Google/Apple sign-ups).
    All other sessions are signed out; session_id (from the login response) keeps the caller's own one.
    """

    old_password: str | None = None
    new_password: str
    session_id: int | None = None

    @field_validator("new_password", mode="before")
    @classmethod
    def validate_password(cls, value):
        """Validates the new password against strength requirements.

        Args:
            value: Plain-text password to validate.

        Returns:
            The original password string if valid.
        """
        return validate_password(value)

class ForgotPassword(BaseModel):
    """Request payload for initiating a password reset via email."""

    email: str


class ResetPassword(BaseModel):
    """Request payload for completing a password reset; validates the new password on input."""

    token: str
    new_password: str

    @field_validator("new_password", mode="before")
    @classmethod
    def validate_password(cls, value):
        """Validates the new password against strength requirements.

        Args:
            value: Plain-text password to validate.

        Returns:
            The original password string if valid.
        """
        return validate_password(value)


class UpdateUser(UserBase):
    """Request payload for updating the user's profile fields (username, email, etc.)."""

class GetMe(BaseModel):
    """Response payload for the current user, without credentials or secrets."""

    id: int
    email: str
    username: str
    role: str
    is_active: bool
    is_verified: bool
    is_2fa_enabled: bool
    has_password: bool
    username_changed_at: datetime | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None

class ResendVerification(BaseModel):
    """Request payload for sending the email-verification link again.

    email also accepts a username, so the login page can send whatever the user typed.
    """

    email: str

class TwoFactorRequired(BaseModel):
    """Response returned from login when the account has two-factor authentication enabled."""

    two_factor_required: bool = True
    pre_auth_token: str

class TwoFactorSetup(BaseModel):
    """Response payload with the pending TOTP secret and its provisioning URI."""

    secret: str
    provisioning_uri: str

class TwoFactorEnable(BaseModel):
    """Request payload for confirming a pending TOTP secret and enabling two-factor authentication."""

    code: str

class TwoFactorRecoveryCodes(BaseModel):
    """Response payload with newly generated single-use recovery codes."""

    recovery_codes: list[str]

class TwoFactorDisable(BaseModel):
    """Request payload for disabling two-factor authentication."""

    password: str

class TwoFactorVerify(BaseModel):
    """Request payload for completing a pending login with a TOTP or recovery code."""

    pre_auth_token: str
    code: str

class OAuthProviderEnum(str, Enum):
    """Supported OAuth identity providers for federated sign-in."""

    google = "google"
    apple = "apple"

class OAuthLogin(BaseModel):
    """Request payload for signing in via an OAuth provider's identity token."""

    id_token: str

class GetSession(BaseModel):
    """Response payload describing a user's active session."""

    id: int
    user_id: int
    username: str | None = None
    device_label: str
    ip_address: str
    last_active_at: datetime
    expires_at: datetime