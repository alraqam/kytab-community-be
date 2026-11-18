"""Rules about a poll's lifecycle."""

from src.backend.clubs.voting.models.voting import VotingPoll
from src.backend.clubs.voting.schemas.voting import VotingStatus
from src.backend.core.time import utcnow_naive


def is_poll_open(poll: VotingPoll) -> bool:
    """A poll takes votes and nominations while it is active and its closing time has not passed.

    The `check_expired_polls` task closes expired polls every minute; the deadline is also
    checked here so nothing slips through in the gap before the task runs.

    Args:
        poll: VotingPoll instance (closes_at is stored as naive UTC).

    Returns:
        True while the poll is open.
    """
    return poll.status == VotingStatus.active and poll.closes_at > utcnow_naive()
