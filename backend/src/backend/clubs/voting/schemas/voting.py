from datetime import datetime
from enum import Enum

from pydantic import BaseModel, Field

from src.backend.core.time import UtcDatetime


class VotingStatus(str, Enum):
    """Possible statuses of a voting poll: active or closed."""

    active = "active"
    closed = "closed"

class CreateVotingPoll(BaseModel):
    """Request payload for creating a new voting poll with a title, optional description, and a closing datetime."""

    title: str = Field(max_length=100)
    description: str | None = Field(default=None, max_length=300)
    closes_at: UtcDatetime

class UpdateVotingPoll(BaseModel):
    """Request payload for updating the closing datetime of an existing poll."""

    closes_at: UtcDatetime

class GetVotingPoll(BaseModel):
    """Voting poll data returned in API responses."""

    id: int
    club_id: int
    club_name: str | None = None
    created_by_id: int | None = None
    created_by_username: str | None = None
    title: str | None = None
    description: str | None = None
    closes_at: datetime
    status: str
    created_at: datetime
    updated_at: datetime

class CreatePollCandidate(BaseModel):
    """Request payload for nominating a work as a candidate in a poll."""

    work_id: int

class GetPollCandidate(BaseModel):
    """Poll candidate data returned in API responses."""

    id: int
    poll_id: int
    work_id: int
    work_title: str | None = None

class CreatePollVote(BaseModel):
    """Request payload for casting a vote for a poll candidate."""

    candidate_id: int

class GetPollVote(BaseModel):
    """Poll vote data returned in API responses."""

    id: int
    poll_id: int
    user_id: int
    username: str | None = None
    candidate_id: int
    created_at: datetime
    updated_at: datetime

class GetPollResult(BaseModel):
    """Vote count per candidate returned from the poll results endpoint."""

    candidate_id: int
    work_id: int
    work_title: str | None = None
    vote_count: int

class NominationStatus(str, Enum):
    """Review states of a member's book nomination."""

    pending = "pending"
    approved = "approved"
    rejected = "rejected"

class CreatePollNomination(BaseModel):
    """Request payload for a member proposing a book for a poll."""

    work_id: int

class GetPollNomination(BaseModel):
    """Poll nomination data returned in API responses."""

    id: int
    poll_id: int
    work_id: int
    work_title: str | None = None
    nominated_by_id: int
    nominated_by_username: str | None = None
    status: NominationStatus
    # Set once approved: the poll candidate created from the nomination.
    candidate_id: int | None = None
    created_at: datetime
