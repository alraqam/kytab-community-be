from datetime import datetime, date
from enum import Enum

from pydantic import BaseModel


class FeedItemType(str, Enum):
    """Kinds of activity that can appear in a user's home feed."""

    review = "review"
    club = "club"

class FeedItem(BaseModel):
    """Response payload representing a single item in a user's home feed."""

    type: FeedItemType
    created_at: datetime
    actor_id: int | None = None
    actor_username: str | None = None
    club_id: int | None = None
    club_name: str | None = None
    review_id: int | None = None
    work_id: int | None = None
    work_title: str | None = None
    rating: float | None = None
    body: str | None = None
    # Review items: the author marked the review as containing spoilers.
    contains_spoiler: bool = False


class CurrentReading(BaseModel):
    """One book in the home "Hozir o'qiyapsiz" card: a club read (with the club's stage) or a personal read."""

    club_id: int | None = None
    club_name: str | None = None
    work_id: int
    work_title: str
    cover_url: str | None = None
    author: str | None = None
    # Club reads: the stage the club is on by date and where it ends.
    milestone_label: str | None = None
    target_page: int | None = None
    target_date: date | None = None
    # Personal reads: pages read out of the edition's page count.
    pages_read: int | None = None
    total_pages: int | None = None
    # 0-100 through the whole book.
    progress: int = 0
    updated_at: datetime | None = None

class MyClubProgress(BaseModel):
    """One of the user's clubs and how far the user is in its current read."""

    club_id: int
    club_name: str
    role: str
    work_id: int | None = None
    work_title: str | None = None
    milestone_label: str | None = None
    # 0-100 through the whole book by the user's own marker; None without an active read.
    progress: int | None = None

class HomeSummary(BaseModel):
    """Home hero and sidebar."""

    reading: list[CurrentReading] = []
    clubs: list[MyClubProgress] = []
    # Posts by others in the user's clubs in the last 7 days.
    new_posts: int = 0
    # Open polls in the user's clubs the user has not voted in.
    new_polls: int = 0

class ClubActivityKind(str, Enum):
    """Kinds of items in the club activity feed."""

    thread = "thread"
    post = "post"
    milestone_opened = "milestone_opened"
    event = "event"
    poll = "poll"

class ClubActivityItem(BaseModel):
    """One item of the home club activity feed; which fields are set depends on `kind`.

    Gated text never leaves the server: `body` is None when `locked` is True.
    """

    id: str
    kind: ClubActivityKind
    created_at: datetime
    club_id: int
    club_name: str
    actor_id: int | None = None
    actor_username: str | None = None
    actor_fullname: str | None = None
    # thread, post
    thread_id: int | None = None
    thread_title: str | None = None
    milestone_id: int | None = None
    milestone_label: str | None = None
    # thread
    reply_count: int | None = None
    participant_names: list[str] | None = None
    # post
    locked: bool | None = None
    unlock_page: int | None = None
    body: str | None = None
    # milestone_opened
    reached: bool | None = None
    thread_count: int | None = None
    # event
    event_id: int | None = None
    event_title: str | None = None
    start_at: datetime | None = None
    going_count: int | None = None
    my_rsvp: str | None = None
    # poll
    poll_id: int | None = None
    poll_title: str | None = None
    candidate_count: int | None = None
    closes_at: datetime | None = None
    voted: bool | None = None
