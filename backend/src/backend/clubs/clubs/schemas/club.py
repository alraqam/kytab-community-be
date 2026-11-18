from datetime import datetime
from enum import Enum

from pydantic import BaseModel, Field, field_validator

from src.backend.catalog.books.schemas.genre import GetGenre
from src.backend.catalog.books.schemas.work import GetWork
from src.backend.clubs.clubs.models.club import Club, DEFAULT_CLUB_MEMBER_CAP


class ClubTypes(str, Enum):
    """Visibility levels a club can have: public, private, or secret."""

    public = "public"
    private = "private"
    secret = "secret"

class ClubPublicTypes(str, Enum):
    """Visibility levels exposed in public club listings, excluding secret clubs."""

    public = "public"
    private = "private"

def _clean_club_name(value: str | None) -> str | None:
    """Trims a club name and rejects one that is empty or only spaces.

    Args:
        value: Name as sent, or None (update payloads leave it unchanged).

    Returns:
        The trimmed name, or None.

    Raises:
        ValueError: When the name is empty after trimming.
    """
    if value is None:
        return None
    value = value.strip()
    if not value:
        raise ValueError("Club name can not be empty")
    return value


class CreateClub(BaseModel):
    """Request payload for creating a new club."""

    name: str = Field(max_length=256)
    description: str | None = Field(max_length=1024)
    # Optional; shown only to platform staff (admins and platform moderators).
    opening_reason: str | None = Field(default=None, max_length=1024)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str | None) -> str | None:
        """Trims the name; an empty or blank name is rejected."""
        return _clean_club_name(value)

class UpdateClub(BaseModel):
    """Request payload for updating a club's details."""

    name: str | None = Field(default=None, max_length=256)
    description: str | None = Field(default=None, max_length=1024)
    club_type: ClubTypes | None = None
    # Matches Club.language (String(20)).
    language: str | None = Field(default=None, max_length=20)
    # Raising the cap beyond the platform default is a future premium lever (FR-CLB-23);
    # for now owners/moderators may only lower it, not raise it.
    member_cap: int | None = Field(default=None, ge=1, le=DEFAULT_CLUB_MEMBER_CAP)
    # Gradient shown when the club has no cover image (1-based index of the front's palette).
    cover_tone: int | None = Field(default=None, ge=1, le=8)
    # Replaces all of the club's genres; an empty list clears them.
    genre_ids: list[int] | None = None
    # Question shown to people requesting to join; an empty string removes it.
    join_question: str | None = Field(default=None, max_length=300)
    members_can_invite: bool | None = None

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str | None) -> str | None:
        """Trims the name; an empty or blank name is rejected."""
        return _clean_club_name(value)

class AddClubGenre(BaseModel):
    """Request payload for associating a genre with a club."""

    club_id: int
    genre_id: int

class ManageClubModerators(BaseModel):
    """Request payload identifying a user to promote or transfer club ownership to."""

    user_id: int

class GetClub(BaseModel):
    """Response payload representing a club."""

    id: int
    name: str
    description: str | None
    club_type: ClubTypes
    cover: str | None = None
    cover_tone: int | None = None
    language: str | None = None
    join_question: str | None = None
    members_can_invite: bool = True
    owner_id: int
    owner_username: str | None = None
    genres: list[GetGenre] = []
    is_archived: bool
    member_cap: int
    member_count: int = 0
    created_at: datetime

class ClubCurrentBook(BaseModel):
    """A book a club is currently reading (one per active reading session)."""

    session_id: int
    work_id: int
    title: str | None = None
    deadline: datetime

class GetClubPreview(BaseModel):
    """Limited view of a club shown before joining (FR-CLB-04): name, description, member count, and current book(s)."""

    id: int
    name: str
    description: str | None
    club_type: ClubTypes
    member_count: int
    join_question: str | None = None
    members_can_invite: bool = True
    # Someone posted in the club's discussions in the last 7 days.
    active_this_week: bool = False
    current_books: list[ClubCurrentBook] = []

class GetAdminClub(GetClub):
    """Response payload representing a club for platform staff, including staff-only fields."""

    opening_reason: str | None = None
    platform_manager_id: int | None = None
    platform_manager_username: str | None = None

class AssignPlatformManager(BaseModel):
    """Request payload for manually assigning a club to a platform moderator."""

    user_id: int

class GetPlatformManagerLoad(BaseModel):
    """A platform moderator and the number of active (non-archived) clubs assigned to them."""

    manager_id: int
    username: str
    active_clubs: int

class AssignUnassignedClubsResult(BaseModel):
    """Result of assigning clubs that had no platform moderator."""

    assigned: int

class ClubSort(str, Enum):
    """Orderings of the club directory."""

    popular = "popular"
    newest = "newest"
    most_active = "most_active"

class ClubSizeFilter(str, Enum):
    """Member-count ranges of the club directory's size filter."""

    any = "any"
    lt20 = "lt20"
    from20to100 = "20to100"
    gt100 = "gt100"

class ClubCardBook(BaseModel):
    """The book a club is reading now, as shown on a directory card."""

    work_id: int
    title: str
    author: str | None = None
    cover_url: str | None = None

class GetClubCard(GetClub):
    """A club as shown in the directory: the club plus its current book and recent activity."""

    current_book: ClubCardBook | None = None
    # Language codes ("uz", "ru", "en") found in the free-text `language`.
    language_codes: list[str] = []
    # Someone posted in the club's discussions in the last 7 days.
    active_this_week: bool = False

class FacetCount(BaseModel):
    """How many clubs match one value of a directory filter."""

    value: str
    count: int

class ClubFacets(BaseModel):
    """Counts for the directory's filter sidebar; each ignores its own filter."""

    types: list[FacetCount] = []
    languages: list[FacetCount] = []

class GetClubDiscovery(BaseModel):
    """One page of the club directory."""

    items: list[GetClubCard]
    page: int
    size: int
    total_items: int
    total_pages: int
    facets: ClubFacets

class GetBookReadingInClubs(BaseModel):
    """A book and how many clubs are reading it now ("Klublarda hozir o'qilmoqda")."""

    work: GetWork
    club_count: int

class GetClubReadingWork(BaseModel):
    """A club reading a given book now (book page sidebar)."""

    club_id: int
    name: str
    club_type: ClubTypes
    member_count: int
    cover: str | None = None
    cover_tone: int | None = None
    # Label of the stage the club is on by date, e.g. "2-bosqich".
    stage_label: str | None = None

def to_get_admin_club(club: Club, cover_url: str | None) -> GetAdminClub:
    """Builds a GetAdminClub response with the stored cover key replaced by a presigned URL.

    Args:
        club: Club instance to serialize.
        cover_url: Presigned URL to expose in place of the stored cover key.

    Returns:
        GetAdminClub response payload.
    """
    result = GetAdminClub.model_validate(club, from_attributes=True)
    result.cover = cover_url
    result.member_count = len(club.members)
    return result

def to_get_club(club: Club, cover_url: str | None) -> GetClub:
    """Builds a GetClub response with the stored cover key replaced by a presigned URL.

    Args:
        club: Club instance to serialize.
        cover_url: Presigned URL to expose in place of the stored cover key.

    Returns:
        GetClub response payload.
    """
    result = GetClub.model_validate(club, from_attributes=True)
    result.cover = cover_url
    result.member_count = len(club.members)
    return result

