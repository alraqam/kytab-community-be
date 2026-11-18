from datetime import datetime
from enum import Enum
from urllib.parse import urlparse

from pydantic import BaseModel, Field, field_validator

from src.backend.core.time import UtcDatetime, ensure_known_timezone


class RSVPStatus(str, Enum):
    """Possible responses a user can give to a club event RSVP."""

    yes = "yes"
    no = "no"
    maybe = "maybe"

def _check_meeting_url(value: str | None) -> str | None:
    """Accepts only http(s) links, so a link like "javascript:..." can never be rendered."""
    if value is None or value == "":
        return None
    parsed = urlparse(value.strip())
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError("Meeting link must be an http(s) URL")
    return value.strip()


class CreateClubEvent(BaseModel):
    """Request payload for creating a new club event."""

    title: str = Field(max_length=100)
    description: str | None = Field(default=None, max_length=512)
    start_at: UtcDatetime
    end_at: UtcDatetime
    timezone: str = Field(max_length=50)
    location_text: str | None = Field(default=None, max_length=100)
    meeting_url: str | None = Field(default=None, max_length=100)

    @field_validator("timezone")
    @classmethod
    def validate_timezone(cls, value: str | None) -> str | None:
        """Checks the time zone is a known IANA name."""
        return ensure_known_timezone(value)

    @field_validator("meeting_url")
    @classmethod
    def validate_meeting_url(cls, value: str | None) -> str | None:
        """Checks the meeting link is an http(s) URL."""
        return _check_meeting_url(value)

class UpdateClubEvent(BaseModel):
    """Request payload for updating a club event's fields."""

    # Every field is optional: only the ones sent are changed.
    title: str | None = Field(default=None, max_length=100)
    description: str | None = Field(default=None, max_length=512)
    start_at: UtcDatetime | None = None
    end_at: UtcDatetime | None = None
    timezone: str | None = Field(default=None, max_length=50)
    location_text: str | None = Field(default=None, max_length=100)
    meeting_url: str | None = Field(default=None, max_length=100)

    @field_validator("timezone")
    @classmethod
    def validate_timezone(cls, value: str | None) -> str | None:
        """Checks the time zone is a known IANA name."""
        return ensure_known_timezone(value)

    @field_validator("meeting_url")
    @classmethod
    def validate_meeting_url(cls, value: str | None) -> str | None:
        """Checks the meeting link is an http(s) URL."""
        return _check_meeting_url(value)

class GetClubEvent(BaseModel):
    """Response payload representing a club event."""

    id: int
    club_id: int
    title: str
    description: str | None = None
    start_at: datetime
    end_at: datetime
    timezone: str
    location_text: str | None = None
    meeting_url: str | None = None
    created_by_id: int | None = None
    created_by_username: str | None = None
    created_at: datetime
    updated_at: datetime


class CreateEventRSVP(BaseModel):
    """Request payload for RSVPing to a club event."""

    status: RSVPStatus

class GetEventRSVP(BaseModel):
    """Response payload representing a user's RSVP to a club event."""

    id: int
    event_id: int
    user_id: int
    username: str | None = None
    response: RSVPStatus
    created_at: datetime

class SetEventReminder(BaseModel):
    """Request payload for setting the current member's reminder for an event."""

    # Minutes before the start to remind; None turns the reminder off.
    minutes_before: int | None = Field(default=None, ge=5, le=10080)

class GetEventReminder(BaseModel):
    """The current member's reminder for an event; minutes_before is None when it is off."""

    event_id: int
    minutes_before: int | None = None
