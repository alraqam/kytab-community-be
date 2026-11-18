from datetime import datetime
from enum import Enum

from pydantic import BaseModel, Field

from src.backend.clubs.club_membership.models.membership import ClubInviteLink
from src.backend.clubs.clubs.schemas.club import GetClub, ClubCurrentBook



# FR-CLB-04: invite links expire after 14 days unless the creator picks otherwise.
DEFAULT_INVITE_LINK_DAYS = 14

class MemberRole(str, Enum):
    """Roles a user can hold within a club."""

    member = "member"
    club_owner = "club_owner"
    club_moderator = "club_moderator"

class InvitationStatus(str, Enum):
    """Lifecycle states of a club invitation."""

    pending = "pending"
    accepted = "accepted"
    declined = "declined"
    expired = "expired"

class JoinRequestStatus(str, Enum):
    """Lifecycle states of a club join request."""

    pending = "pending"
    accepted = "accepted"
    rejected = "rejected"
    expired = "expired"
    # The requester took the request back (they may send a new one, within the daily limit).
    withdrawn = "withdrawn"

class GetMembership(BaseModel):
    """Response payload representing a club membership."""

    id: int
    club_id: int
    club_name: str | None = None
    user_id: int
    username: str | None = None
    role: MemberRole
    created_at: datetime

class UpdateMemberRole(BaseModel):
    """Request payload for changing a member's role."""

    role: MemberRole

class ManageMember(BaseModel):
    """Request payload identifying a member to act on (e.g. kick)."""

    member_id: int

class SendInvitation(BaseModel):
    """Request payload for inviting a user to a club."""

    club_id: int
    user_id: int

class GetInvitation(BaseModel):
    """Response payload representing a club invitation."""

    id: int
    club_id: int
    club_name: str | None = None
    invited_by_id: int
    invited_by_username: str | None = None
    invited_user_id: int
    invited_user_username: str | None = None
    status: InvitationStatus
    expires_at: datetime
    created_at: datetime
    updated_at: datetime

class SendJoinRequest(BaseModel):
    """Request payload for requesting to join a club."""

    club_id: int
    # Answer to the club's join question, if it has one.
    answer: str | None = Field(default=None, max_length=1000)

class GetJoinRequest(BaseModel):
    """Response payload representing a club join request."""

    id: int
    club_id: int
    club_name: str | None = None
    user_id: int
    username: str | None = None
    status: JoinRequestStatus
    answer: str | None = None
    expires_at: datetime
    created_at: datetime
    updated_at: datetime

class CreateBlockedMember(BaseModel):
    """Request payload for blocking a user from a club."""

    user_id: int

class GetBlockedMember(BaseModel):
    """Response payload representing a blocked club member."""

    id: int
    user_id: int
    username: str | None = None
    club_id: int
    club_name: str | None = None

class InviteLinkStatus(str, Enum):
    """States an invite link can be in."""

    active = "active"
    expired = "expired"
    revoked = "revoked"
    used_up = "used_up"

class CreateInviteLink(BaseModel):
    """Request payload for creating an invite link."""

    # Days until the link expires (FR-CLB-04: 14 by default); an explicit null means it never expires.
    expires_in_days: int | None = Field(default=DEFAULT_INVITE_LINK_DAYS, ge=1, le=365)
    # How many times the link can be used; None means unlimited.
    max_uses: int | None = Field(default=None, ge=1, le=1000)

class GetInviteLink(BaseModel):
    """Response payload representing an invite link."""

    id: int
    code: str
    club_id: int
    created_by_id: int
    created_by_username: str | None = None
    created_by_fullname: str | None = None
    uses: int
    max_uses: int | None = None
    expires_at: datetime | None = None
    revoked_at: datetime | None = None
    created_at: datetime
    status: InviteLinkStatus

class UseInviteLink(BaseModel):
    """Request payload for joining a club through an invite link."""

    # Answer to the club's join question; used when the link leads to a join request.
    answer: str | None = Field(default=None, max_length=1000)

class InviteLinkResult(str, Enum):
    """Outcome of using an invite link: joined the club, or a join request was sent."""

    member = "member"
    pending = "pending"

class GetInviteLinkResult(BaseModel):
    """Response payload for using an invite link."""

    result: InviteLinkResult

class GetInviteLanding(BaseModel):
    """What the invite-link landing page shows: the link, its club, the books being read, and a few members."""

    link: GetInviteLink
    club: GetClub
    current_books: list[ClubCurrentBook] = []
    member_names: list[str] = []

def to_get_invite_link(link: ClubInviteLink) -> GetInviteLink:
    """Builds a GetInviteLink response with its status worked out from revocation, expiry, and uses.

    Args:
        link: ClubInviteLink instance to serialize.

    Returns:
        GetInviteLink response payload.
    """
    if link.revoked_at is not None:
        link_status = InviteLinkStatus.revoked
    elif link.expires_at is not None and link.expires_at <= datetime.now():
        link_status = InviteLinkStatus.expired
    elif link.max_uses is not None and link.uses >= link.max_uses:
        link_status = InviteLinkStatus.used_up
    else:
        link_status = InviteLinkStatus.active
    return GetInviteLink(
        id=link.id,
        code=link.code,
        club_id=link.club_id,
        created_by_id=link.created_by_id,
        created_by_username=link.created_by_username,
        created_by_fullname=link.created_by_fullname,
        uses=link.uses,
        max_uses=link.max_uses,
        expires_at=link.expires_at,
        revoked_at=link.revoked_at,
        created_at=link.created_at,
        status=link_status,
    )

class InvitationEmail(BaseModel):
    """Request payload carrying a club invite email token."""

    token: str