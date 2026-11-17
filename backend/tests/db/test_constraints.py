"""Unique constraints the managers rely on (duplicate-request races end at the DB)."""

from datetime import date, datetime, timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from src.backend.clubs.club_membership.models.membership import ClubBlocked, ClubMembership
from src.backend.clubs.reading_session.models.reading_session import MilestoneProgress
from src.backend.clubs.thread.models.thread import PostReaction
from src.backend.clubs.voting.models.voting import PollCandidate, PollVote, VotingPoll
from src.backend.identity.auth.models.auth import OAuthAccount, User
from src.backend.identity.blocked_users.models.blocked_user import BlockedUser
from src.backend.identity.follow.models.follow import Follow, FollowRequest
from src.backend.library.progress.models.progress import ProgressLog, ReadingPeriod
from src.backend.library.reading_goals.models.reading_goal import ReadingGoal
from src.backend.library.reviews.models.review import ReviewLike
from src.backend.library.shelf.models.shelf import Shelf, ShelfItem
from src.backend.notifications.models.notification import NotificationPreference
from tests import factories

pytestmark = pytest.mark.integration


async def insert_twice(db_session, make_row):
    """Inserts the first row, then expects the duplicate to be rejected by the database."""
    db_session.add(make_row())
    await db_session.flush()
    with pytest.raises(IntegrityError):
        async with db_session.begin_nested():
            db_session.add(make_row())
            await db_session.flush()


async def test_duplicate_membership_rejected(db_session, club_setup):
    await insert_twice(db_session, lambda: ClubMembership(club_id=club_setup.club.id, user_id=club_setup.outsider.id))


async def test_duplicate_club_block_rejected(db_session, club_setup):
    await insert_twice(db_session, lambda: ClubBlocked(club_id=club_setup.club.id, user_id=club_setup.outsider.id))


async def test_duplicate_follow_and_follow_request_rejected(db_session, user, other_user):
    await insert_twice(db_session, lambda: Follow(follower_id=user.id, followed_id=other_user.id))
    await insert_twice(db_session, lambda: FollowRequest(requester_id=user.id, target_id=other_user.id))


async def test_duplicate_user_block_rejected(db_session, user, other_user):
    await insert_twice(db_session, lambda: BlockedUser(blocker_id=user.id, blocked_id=other_user.id))


async def test_duplicate_oauth_identity_rejected(db_session, user, other_user):
    db_session.add(OAuthAccount(user_id=user.id, provider="google", provider_user_id="sub-1"))
    await db_session.flush()
    with pytest.raises(IntegrityError):
        async with db_session.begin_nested():
            db_session.add(OAuthAccount(user_id=other_user.id, provider="google", provider_user_id="sub-1"))
            await db_session.flush()


async def test_duplicate_shelf_item_and_shelf_name_rejected(db_session, user):
    work = await factories.make_work(db_session)
    shelf = await db_session.scalar(select(Shelf).where(Shelf.user_id == user.id, Shelf.name == "read"))
    await insert_twice(db_session, lambda: ShelfItem(shelf_id=shelf.id, work_id=work.id))
    with pytest.raises(IntegrityError):
        async with db_session.begin_nested():
            db_session.add(Shelf(user_id=user.id, name="read", is_default=False, visibility="public"))
            await db_session.flush()


async def test_duplicate_review_like_rejected(db_session, user):
    review = await factories.make_review(db_session, user, await factories.make_work(db_session))
    await insert_twice(db_session, lambda: ReviewLike(user_id=user.id, review_id=review.id))


async def test_duplicate_reading_goal_for_same_year_rejected(db_session, user):
    await insert_twice(db_session, lambda: ReadingGoal(user_id=user.id, year=2026, target_count=12))


async def test_duplicate_progress_log_for_same_day_rejected(db_session, user):
    work = await factories.make_work(db_session)
    shelf = await db_session.scalar(select(Shelf).where(Shelf.user_id == user.id, Shelf.name == "currently_reading"))
    item = ShelfItem(shelf_id=shelf.id, work_id=work.id)
    db_session.add(item)
    await db_session.flush()
    period = ReadingPeriod(shelf_item_id=item.id)
    db_session.add(period)
    await db_session.flush()
    await insert_twice(db_session, lambda: ProgressLog(user_id=user.id, period_id=period.id, pages_read=10,
                                                       log_date=date(2026, 11, 17)))


async def test_duplicate_vote_in_poll_rejected(db_session, club_setup):
    poll = VotingPoll(club_id=club_setup.club.id, created_by_id=club_setup.owner.id,
                      closes_at=datetime.now() + timedelta(days=1))
    db_session.add(poll)
    await db_session.flush()
    first = PollCandidate(poll_id=poll.id, work_id=(await factories.make_work(db_session)).id)
    second = PollCandidate(poll_id=poll.id, work_id=(await factories.make_work(db_session)).id)
    db_session.add_all([first, second])
    await db_session.flush()
    db_session.add(PollVote(poll_id=poll.id, user_id=club_setup.member.id, candidate_id=first.id))
    await db_session.flush()

    with pytest.raises(IntegrityError):  # one vote per poll, even for another candidate
        async with db_session.begin_nested():
            db_session.add(PollVote(poll_id=poll.id, user_id=club_setup.member.id, candidate_id=second.id))
            await db_session.flush()


async def test_duplicate_milestone_progress_rejected(db_session, club_setup):
    reading = await factories.make_reading_session(
        db_session, club_setup.club, await factories.make_work(db_session), club_setup.owner
    )
    milestone = await factories.make_milestone(db_session, reading)
    await insert_twice(db_session, lambda: MilestoneProgress(
        session_id=reading.id, milestone_id=milestone.id, user_id=club_setup.member.id
    ))


async def test_duplicate_reaction_with_same_emoji_rejected_other_emoji_allowed(db_session, club_setup):
    thread = await factories.make_thread(db_session, club_setup.club, club_setup.owner)
    post = await factories.make_post(db_session, thread, club_setup.owner)
    await insert_twice(db_session, lambda: PostReaction(post_id=post.id, user_id=club_setup.member.id, emoji="👍"))

    db_session.add(PostReaction(post_id=post.id, user_id=club_setup.member.id, emoji="❤️"))
    await db_session.flush()


async def test_username_unique_is_enforced(db_session, user):
    with pytest.raises(IntegrityError):
        async with db_session.begin_nested():
            db_session.add(User(username=user.username, email="x@example.com", hashed_password="h"))
            await db_session.flush()


async def test_email_unique_ignores_case(db_session, user):
    # The code now lowercases emails, but the unique index itself is case-sensitive.
    with pytest.raises(IntegrityError):
        async with db_session.begin_nested():
            db_session.add(User(username="someone_else", email=user.email.upper(), hashed_password="h"))
            await db_session.flush()


# --------------------------------------------------------------------------- #
# Nullable column inside a unique constraint
# --------------------------------------------------------------------------- #

async def test_duplicate_general_notification_preference_rejected(db_session, user):
    # uq_user_club_category_preference = (user_id, club_id, category); club_id is NULL for
    # general preferences, and in Postgres NULLs never collide, so duplicates slip through.
    await insert_twice(db_session, lambda: NotificationPreference(user_id=user.id, club_id=None, category="general"))

