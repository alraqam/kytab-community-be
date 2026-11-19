from datetime import datetime

from typing import Annotated

from pydantic import BaseModel, StringConstraints

# Trimmed and non-empty: a blank title or body would publish an empty banner.
AnnouncementTitle = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]
AnnouncementBody = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class CreateAnnouncement(BaseModel):
    """Request payload for creating a new announcement."""

    title: AnnouncementTitle
    body: AnnouncementBody

class UpdateAnnouncement(BaseModel):
    """Request payload for updating an announcement's title and/or body."""

    title: AnnouncementTitle | None = None
    body: AnnouncementBody | None = None

class GetAnnouncement(BaseModel):
    """Response payload representing an announcement."""

    id: int
    created_by_id: int | None = None
    created_by_username: str | None = None
    title: str
    body: str
    is_published: bool
    published_at: datetime | None = None
    created_at: datetime
