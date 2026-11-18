from src.backend.core.exceptions import BadRequest, NotFound, Forbidden


class InvalidAvatarUrlError(BadRequest):
    """Raised when an uploaded avatar image has an unsupported type or exceeds the size limit."""

class ProfileNotFoundError(NotFound):
    """Raised when the requested profile does not exist."""

class PrivateProfileError(Forbidden):
    """Raised when attempting to view a profile whose visibility is set to private."""

class InvalidLinkUrlError(BadRequest):
    """Raised when a provided link URL is not a valid HTTP/HTTPS URL."""

class InvalidGenreError(BadRequest):
    """Raised when a favorite genre is not one of the catalog's genres."""
