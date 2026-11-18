from src.backend.core.exceptions import TooManyRequests, Forbidden, Conflict, NotFound, BadRequest


class IsNotClubOwnerError(Forbidden):
    """Raised when a non-owner/moderator attempts a privileged club operation."""


class AlreadyClubMemberError(Conflict):
    """Raised when a user tries to join a club they already belong to."""


class NotClubMemberError(Forbidden):
    """Raised when an operation on a public club requires membership but the user is not a member."""


class ClubAccessDeniedError(NotFound):
    """Raised when a non-member requests private or secret club content.

    Maps to 404 so the response is indistinguishable from the club not existing,
    per the platform's privacy guarantee for non-public clubs.
    """


class InvitationNotFoundError(NotFound):
    """Raised when an invitation with the given ID does not exist."""


class UnavailableInvitationError(BadRequest):
    """Raised when an invitation is expired or not in pending status."""


class UnavailableRequestError(BadRequest):
    """Raised when a join request is expired or not in pending status."""


class JoinRequestNotFound(NotFound):
    """Raised when a join request with the given ID does not exist."""

class ExpiredInvitationError(BadRequest):
    """Raised when an invitation has expired."""

class ExpiredRequestError(BadRequest):
    """Raised when a join request has expired."""

class MemberAlreadyBlockedError(Conflict):
    """Raised when a user is already blocked from the club."""

class ClubBlockNotFoundError(NotFound):
    """Raised when a club block with the given ID does not exist."""

class ClubModeratorError(Conflict):
    """Raised when an operation on a club moderator's role is not permitted."""

class ClubOwnerError(Conflict):
    """Raised when an operation targeting the club owner is not permitted."""

class PrivateClubError(Conflict):
    """Raised when a user attempts to directly join a non-public club."""

class MemberBlockedError(Conflict):
    """Raised when a user blocked from the club attempts a club action."""

class DuplicateInvitationError(Conflict):
    """Raised when a pending invitation already exists for the target user."""

class InviteeEmailDisabledError(Conflict):
    """Raised when the invited user does not accept email invitations."""

class ClubMemberCapReachedError(Conflict):
    """Raised when a club has reached its maximum member count."""

class InviteLinkNotFoundError(NotFound):
    """Raised when no invite link matches the given ID or code."""

class InviteLinkUnavailableError(Conflict):
    """Raised when an invite link is expired, revoked, or used up."""


class DuplicateJoinRequestError(Conflict):
    """Raised when the user already has a pending join request for the club."""


class JoinRequestLimitError(TooManyRequests):
    """Raised when the user sent too many join requests to one club within a day."""


class NotJoinRequestOwnerError(Forbidden):
    """Raised when a user tries to withdraw someone else's join request."""
