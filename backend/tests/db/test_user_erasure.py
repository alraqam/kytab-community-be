"""Hard deletion of a user (the 30-day erasure in tasks/delete_account.py runs `DELETE FROM users`).

FK ondelete rules decide what happens to everyone else's data. SRS FR-CLB-20 / NVR-PRV-02:
the user's own club posts stay, anonymized ("former member"); other members' content must not vanish.
"""

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import delete, func, select

from src.backend.administration.announcements.models.announcement import Announcement
from src.backend.catalog.librarian.models.librarian import LibrarianSubmission
from src.backend.clubs.club_membership.models.membership import ClubMembership
from src.backend.clubs.clubs.models.club import Club
from src.backend.clubs.events.models.event import ClubEvent, EventRSVP
from src.backend.clubs.thread.models.thread import Post
from src.backend.clubs.voting.models.voting import PollCandidate, PollVote, VotingPoll
from src.backend.identity.auth.models.auth import User
from src.backend.identity.follow.models.follow import Follow
from src.backend.identity.profile.models.profile import Profile
from src.backend.library.reviews.models.review import Review
from src.backend.library.shelf.models.shelf import Shelf
from src.backend.trust_safety.complaint.models.complaint import Complaint
from src.backend.trust_safety.consent.models.consent import ConsentRecords, LegalDocument
from src.backend.tasks.delete_account import _delete_user_account
from tests import factories

pytestmark = pytest.mark.integration


async def erase(db_session, user) -> None:
    """Same statement as the deletion task, in a savepoint so a failure leaves the session usable.

    Callers read every id they need BEFORE calling this; afterwards only fresh SELECTs are used.
    """
    user_id = user.id
    async with db_session.begin_nested():
        await db_session.execute(delete(User).where(User.id == user_id))


async def fresh(db_session, model, pk):
    return await db_session.scalar(
        select(model).where(model.id == pk).execution_options(populate_existing=True)
    )


async def count(db_session, model, *where) -> int:
    return await db_session.scalar(select(func.count()).select_from(model).where(*where))


# --------------------------------------------------------------------------- #
# Erasure must not fail
# --------------------------------------------------------------------------- #

async def test_erase_user_with_consent_record_succeeds(db_session, user):
    document = LegalDocument(document_type="terms", document_version="1", is_current=True, content="...")
    db_session.add(document)
    await db_session.flush()
    db_session.add(ConsentRecords(user_id=user.id, document_id=document.id))
    await db_session.flush()

    user_id = user.id

    await erase(db_session, user)

    assert await count(db_session, User, User.id == user_id) == 0


async def test_erase_user_with_librarian_submission_succeeds_and_keeps_submission(db_session, user):
    db_session.add(LibrarianSubmission(submitted_by_id=user.id, title="Book", language="uz", author_name="A"))
    await db_session.flush()

    user_id = user.id

    await erase(db_session, user)

    assert await count(db_session, User, User.id == user_id) == 0
    assert await count(db_session, LibrarianSubmission) == 1


# --------------------------------------------------------------------------- #
# The user's own data goes; their club posts stay anonymized
# --------------------------------------------------------------------------- #

async def test_erase_user_removes_personal_data(db_session, user, other_user):
    work = await factories.make_work(db_session)
    await factories.make_review(db_session, user, work)
    db_session.add(Follow(follower_id=user.id, followed_id=other_user.id))
    await db_session.flush()

    user_id = user.id

    await erase(db_session, user)

    for model, column in [(Profile, Profile.user_id), (Shelf, Shelf.user_id), (Review, Review.user_id),
                          (Follow, Follow.follower_id)]:
        assert await count(db_session, model, column == user_id) == 0, model.__name__


async def test_erase_member_keeps_their_club_posts_anonymized(db_session, club_setup):
    thread = await factories.make_thread(db_session, club_setup.club, club_setup.owner)
    post = await factories.make_post(db_session, thread, club_setup.member, body="my thoughts")
    post_id, member_id = post.id, club_setup.member.id

    await erase(db_session, club_setup.member)

    kept = await fresh(db_session, Post, post_id)
    assert kept is not None and kept.author_id is None and kept.body == "my thoughts"
    assert await count(db_session, ClubMembership, ClubMembership.user_id == member_id) == 0


# --------------------------------------------------------------------------- #
# Other people's content must survive
# --------------------------------------------------------------------------- #

async def test_erase_member_who_started_reading_session_keeps_other_members_posts(db_session, club_setup):
    work = await factories.make_work(db_session)
    reading = await factories.make_reading_session(db_session, club_setup.club, work, creator=club_setup.moderator)
    milestone = await factories.make_milestone(db_session, reading)
    thread = await factories.make_thread(db_session, club_setup.club, club_setup.owner, milestone=milestone)
    others_post_id = (await factories.make_post(db_session, thread, club_setup.member)).id

    await erase(db_session, club_setup.moderator)

    assert await fresh(db_session, Post, others_post_id) is not None


async def test_erase_member_who_created_poll_keeps_poll_and_others_votes(db_session, club_setup):
    work = await factories.make_work(db_session)
    poll = VotingPoll(club_id=club_setup.club.id, created_by_id=club_setup.moderator.id,
                      closes_at=datetime.now() + timedelta(days=3))
    db_session.add(poll)
    await db_session.flush()
    candidate = PollCandidate(poll_id=poll.id, work_id=work.id)
    db_session.add(candidate)
    await db_session.flush()
    db_session.add(PollVote(poll_id=poll.id, user_id=club_setup.member.id, candidate_id=candidate.id))
    await db_session.flush()

    poll_id, member_id = poll.id, club_setup.member.id

    await erase(db_session, club_setup.moderator)

    assert await count(db_session, VotingPoll, VotingPoll.id == poll_id) == 1
    assert await count(db_session, PollVote, PollVote.user_id == member_id) == 1


async def test_erase_member_who_created_event_keeps_event_and_rsvps(db_session, club_setup):
    start = datetime.now(timezone.utc) + timedelta(days=2)
    event = ClubEvent(club_id=club_setup.club.id, created_by_id=club_setup.moderator.id, title="Meetup",
                      start_at=start, end_at=start + timedelta(hours=2), timezone="Asia/Tashkent")
    db_session.add(event)
    await db_session.flush()
    db_session.add(EventRSVP(event_id=event.id, user_id=club_setup.member.id, response="going"))
    await db_session.flush()

    event_id = event.id

    await erase(db_session, club_setup.moderator)

    assert await count(db_session, ClubEvent, ClubEvent.id == event_id) == 1
    assert await count(db_session, EventRSVP, EventRSVP.event_id == event_id) == 1


# --------------------------------------------------------------------------- #
# Club ownership is handed over by the 30-day deletion task (tasks/delete_account.py)
# --------------------------------------------------------------------------- #

async def _mark_due(db_session, user, days_ago=31):
    user.is_deleted = True
    user.deleted_at = datetime.now(timezone.utc) - timedelta(days=days_ago)
    await db_session.flush()


async def _membership(db_session, club_id, user_id):
    return await db_session.scalar(
        select(ClubMembership).where(ClubMembership.club_id == club_id, ClubMembership.user_id == user_id)
        .execution_options(populate_existing=True)
    )


async def test_deletion_task_hands_owned_club_to_moderator(db_session, task_db, club_setup):
    thread = await factories.make_thread(db_session, club_setup.club, club_setup.member)
    others_post_id = (await factories.make_post(db_session, thread, club_setup.member)).id
    club_id, owner_id, moderator_id = club_setup.club.id, club_setup.owner.id, club_setup.moderator.id
    await _mark_due(db_session, club_setup.owner)

    await _delete_user_account()

    club = await fresh(db_session, Club, club_id)
    assert club is not None and club.owner_id == moderator_id
    assert (await _membership(db_session, club_id, moderator_id)).role == "club_owner"
    assert await count(db_session, User, User.id == owner_id) == 0
    assert await fresh(db_session, Post, others_post_id) is not None


async def test_deletion_task_without_moderator_hands_club_to_longest_member(db_session, task_db, user):
    owner = await factories.make_user(db_session)
    first, second = await factories.make_user(db_session), await factories.make_user(db_session)
    club = await factories.make_club(db_session, owner)
    await factories.add_member(db_session, club, first)
    await factories.add_member(db_session, club, second)
    club_id, first_id = club.id, first.id
    await _mark_due(db_session, owner)

    await _delete_user_account()

    assert (await fresh(db_session, Club, club_id)).owner_id == first_id
    assert (await _membership(db_session, club_id, first_id)).role == "club_owner"


async def test_deletion_task_removes_club_that_has_no_other_members(db_session, task_db, user):
    club_id = (await factories.make_club(db_session, user)).id
    await _mark_due(db_session, user)

    await _delete_user_account()

    assert await count(db_session, Club, Club.id == club_id) == 0


async def test_deletion_task_does_not_hand_club_to_another_leaving_moderator(db_session, task_db, club_setup):
    club_id, member_id = club_setup.club.id, club_setup.member.id
    await _mark_due(db_session, club_setup.owner)
    await _mark_due(db_session, club_setup.moderator)

    await _delete_user_account()

    assert (await fresh(db_session, Club, club_id)).owner_id == member_id


async def test_deletion_task_keeps_owner_still_in_grace_period(db_session, task_db, club_setup):
    club_id, owner_id = club_setup.club.id, club_setup.owner.id
    await _mark_due(db_session, club_setup.owner, days_ago=29)

    await _delete_user_account()

    assert await count(db_session, User, User.id == owner_id) == 1
    assert (await fresh(db_session, Club, club_id)).owner_id == owner_id


async def test_deletion_task_erases_users_with_consent_records(db_session, task_db, user):
    document = LegalDocument(document_type="terms", document_version="1", is_current=True, content="...")
    db_session.add(document)
    await db_session.flush()
    db_session.add(ConsentRecords(user_id=user.id, document_id=document.id))
    user_id = user.id
    await _mark_due(db_session, user)

    await _delete_user_account()

    assert await count(db_session, User, User.id == user_id) == 0
    assert await count(db_session, ConsentRecords, ConsentRecords.document_id == document.id) == 1


async def test_erase_platform_moderator_keeps_complaints_they_resolved(db_session, platform_moderator, user):
    db_session.add(Complaint(reporter_id=user.id, object_type="post", object_id=1, category="spam",
                             status="resolved", resolved_by_id=platform_moderator.id))
    await db_session.flush()

    reporter_id = user.id

    await erase(db_session, platform_moderator)

    assert await count(db_session, Complaint, Complaint.reporter_id == reporter_id) == 1


async def test_erase_admin_keeps_announcements(db_session, admin):
    db_session.add(Announcement(created_by_id=admin.id, title="Hello", body="World", is_published=True))
    await db_session.flush()

    await erase(db_session, admin)

    assert await count(db_session, Announcement) == 1
