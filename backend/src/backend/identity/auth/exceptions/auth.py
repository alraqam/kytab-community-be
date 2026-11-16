from src.backend.core.exceptions import Unauthorized, Conflict, BadRequest, Forbidden, NotFound


class InvalidTokenError(Unauthorized):
    """Raised when a JWT token is missing, expired, or has an invalid signature."""

class InvalidUsernameError(BadRequest):
    """Raised when a username does not match the required format."""

class WeakPasswordError(BadRequest):
    """Raised when a password fails strength requirements."""

class SamePasswordError(Conflict):
    """Raised when the new password is identical to the current password."""

class InvalidUsernameOrPasswordError(Unauthorized):
    """Raised when login credentials do not match any user."""

class UsernameAlreadyExists(Conflict):
    """Raised when a registration or update attempts to use an already taken username."""

class UsernameChangeTooSoonError(Conflict):
    """Raised when a user attempts to change their username before the 30-day cooldown has elapsed."""

class EmailAlreadyExists(Conflict):
    """Raised when a registration or update attempts to use an already registered email."""

class LinkExpiredError(BadRequest):
    """Raised when a verification or password-reset link has expired."""

class InvalidTokenTypeError(Unauthorized):
    """Raised when a token's type claim does not match the expected type."""

class UnverifiedUserError(Forbidden):
    """Raised when an action requires a verified email but the user is unverified."""

class InactiveUserError(Forbidden):
    """Raised when a suspended (inactive) user tries to sign in or use the API."""

class NotSessionOwnerError(Forbidden):
    """Raised when a user attempts to revoke a session they do not own."""

class SessionNotFoundError(NotFound):
    """Raised when no session matches the given ID or token."""

class UserDeletionError(BadRequest):
    """Raised when a user account cannot be deleted."""

class TwoFactorAlreadyEnabledError(Conflict):
    """Raised when a user tries to set up or enable two-factor authentication while it is already active."""

class TwoFactorNotEnabledError(BadRequest):
    """Raised when a user tries to disable two-factor authentication while it is not active."""

class TwoFactorSetupNotStartedError(BadRequest):
    """Raised when a user tries to enable two-factor authentication before requesting a setup secret."""

class InvalidTwoFactorCodeError(Unauthorized):
    """Raised when a submitted TOTP or recovery code does not match."""

class InvalidOAuthTokenError(Unauthorized):
    """Raised when an OAuth identity token is malformed, expired, or fails signature verification."""

class OAuthEmailNotVerifiedError(Forbidden):
    """Raised when an OAuth provider does not report a verified email for a first-time sign-in."""