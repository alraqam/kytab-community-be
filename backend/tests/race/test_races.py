"""Race conditions: the same action sent several times at once, or competing actions at once.

Each test fires RACERS concurrent requests (separate sessions, committed data) and checks the rule
the code enforces sequentially still holds: caps, "only once", "only one active".
"""

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from src.backend.catalog.books.models.book import Work
from src.backend.catalog.librarian.models.librarian import LibrarianSubmission
from src.backend.clubs.club_membership.models.membership import (
    ClubInvitation, ClubInviteLink, ClubJoinRequest, ClubMembership,
)
from src.backend.clubs.reading_session.models.reading_session import ReadingSession
from src.backend.clubs.voting.models.voting import PollCandidate, PollNomination, PollVote, VotingPoll
from src.backend.identity.auth.models.auth import User
from src.backend.identity.follow.models.follow import Follow
from src.backend.library.goodreads_import.models.goodreads_import import GoodreadsImportRow
from src.backend.library.reviews.models.review import Review
from src.backend.library.shelf.models.shelf import Shelf, ShelfItem
from src.backend.notifications.models.notification import Notification
from src.backend.trust_safety.complaint.models.complaint import Complaint
from tests import factories
from tests.race.conftest import RACERS, race, statuses, successes

pytestmark = [pytest.mark.integration, pytest.mark.slow]

API = "/api/v1"


def h(user):
    return factories.auth_headers(user)


def later(days=14):
    return datetime.now() + timedelta(days=days)


async def users(seed, n, **fields):
    return [await factories.make_user(seed, **fields) for _ in range(n)]


# --------------------------------------------------------------------------- #
# Club membership: cap, double join, invitations, join requests, invite links
# --------------------------------------------------------------------------- #

async def test_member_cap_holds_when_many_join_at_once(race_client, seed, fresh):
    owner = await factories.make_user(seed)
    club = await factories.make_club(seed, owner, member_cap=2)  # one spot left
    joiners = await users(seed, RACERS)
    await seed.commit()

    responses = await race(*(race_client.post(f"{API}/join-request/", headers=h(u), json={"club_id": club.id})
                             for u in joiners))

    assert await fresh.count(ClubMembership, ClubMembership.club_id == club.id) == 2
    assert successes(responses) == 1


async def test_member_cap_holds_when_requests_are_accepted_at_once(race_client, seed, fresh):
    owner, moderator = await users(seed, 2)
    club = await factories.make_club(seed, owner, club_type="private", member_cap=3)
    await factories.add_member(seed, club, moderator, role="club_moderator")  # one spot left
    requesters = await users(seed, RACERS)
    requests = []
    for u in requesters:
        request = ClubJoinRequest(club_id=club.id, user_id=u.id, status="pending", expires_at=later())
        seed.add(request)
        requests.append(request)
    await seed.flush()
    await seed.commit()

    await race(*(race_client.put(f"{API}/join-request/{r.id}/accept", headers=h(owner if i % 2 else moderator))
                 for i, r in enumerate(requests)))

    assert await fresh.count(ClubMembership, ClubMembership.club_id == club.id) == 3


async def test_same_user_joining_twice_at_once_gets_one_membership(race_client, seed, fresh):
    owner, joiner = await users(seed, 2)
    club = await factories.make_club(seed, owner)
    await seed.commit()

    responses = await race(*(race_client.post(f"{API}/join-request/", headers=h(joiner), json={"club_id": club.id})
                             for _ in range(RACERS)))

    assert await fresh.count(ClubMembership, ClubMembership.club_id == club.id, ClubMembership.user_id == joiner.id) == 1
    assert successes(responses) == 1
    assert all(r.status_code < 500 for r in responses), statuses(responses)


async def test_invitation_accepted_twice_at_once(race_client, seed, fresh):
    owner, invitee = await users(seed, 2)
    club = await factories.make_club(seed, owner, club_type="private")
    invitation = ClubInvitation(club_id=club.id, invited_by_id=owner.id, invited_user_id=invitee.id,
                                status="pending", expires_at=later())
    seed.add(invitation)
    await seed.flush()
    await seed.commit()

    responses = await race(*(race_client.put(f"{API}/invitation/{invitation.id}/accept", headers=h(invitee))
                             for _ in range(RACERS)))

    assert await fresh.count(ClubMembership, ClubMembership.club_id == club.id, ClubMembership.user_id == invitee.id) == 1
    assert successes(responses) == 1
    assert all(r.status_code < 500 for r in responses), statuses(responses)


async def test_join_request_sent_twice_at_once_leaves_one_pending(race_client, seed, fresh):
    owner, requester = await users(seed, 2)
    club = await factories.make_club(seed, owner, club_type="private")
    await seed.commit()

    responses = await race(*(race_client.post(f"{API}/join-request/", headers=h(requester), json={"club_id": club.id})
                             for _ in range(RACERS)))

    pending = await fresh.count(ClubJoinRequest, ClubJoinRequest.club_id == club.id,
                                ClubJoinRequest.user_id == requester.id, ClubJoinRequest.status == "pending")
    assert pending == 1
    assert successes(responses) == 1


async def test_invite_link_max_uses_holds(race_client, seed, fresh):
    owner = await factories.make_user(seed)
    club = await factories.make_club(seed, owner)
    link = ClubInviteLink(club_id=club.id, created_by_id=owner.id, code="race-link", max_uses=1, uses=0)
    seed.add(link)
    joiners = await users(seed, RACERS)
    await seed.flush()
    await seed.commit()

    responses = await race(*(race_client.post(f"{API}/invite-link/race-link/use", headers=h(u), json={})
                             for u in joiners))

    joined = await fresh.count(ClubMembership, ClubMembership.club_id == club.id, ClubMembership.user_id != owner.id)
    [uses] = await fresh.scalars(select(ClubInviteLink.uses).where(ClubInviteLink.id == link.id))
    assert (joined, uses) == (1, 1)
    assert successes(responses) == 1


async def test_invite_link_counts_every_use(race_client, seed, fresh):
    owner = await factories.make_user(seed)
    club = await factories.make_club(seed, owner)
    link = ClubInviteLink(club_id=club.id, created_by_id=owner.id, code="count-link", max_uses=None, uses=0)
    seed.add(link)
    joiners = await users(seed, RACERS)
    await seed.flush()
    await seed.commit()

    await race(*(race_client.post(f"{API}/invite-link/count-link/use", headers=h(u), json={}) for u in joiners))

    [uses] = await fresh.scalars(select(ClubInviteLink.uses).where(ClubInviteLink.id == link.id))
    assert uses == RACERS  # no lost updates


async def test_ownership_transferred_twice_at_once_leaves_one_owner(race_client, seed, fresh):
    owner, first, second = await users(seed, 3)
    club = await factories.make_club(seed, owner)
    await factories.add_member(seed, club, first, role="club_moderator")
    await factories.add_member(seed, club, second, role="club_moderator")
    await seed.commit()

    await race(
        race_client.put(f"{API}/clubs/{club.id}/transfer", headers=h(owner), json={"user_id": first.id}),
        race_client.put(f"{API}/clubs/{club.id}/transfer", headers=h(owner), json={"user_id": second.id}),
    )

    owners = await fresh.scalars(select(ClubMembership.user_id).where(
        ClubMembership.club_id == club.id, ClubMembership.role == "club_owner"))
    assert len(owners) == 1


# --------------------------------------------------------------------------- #
# Club reading and voting
# --------------------------------------------------------------------------- #

async def test_only_one_active_reading_session(race_client, seed, fresh):
    owner = await factories.make_user(seed)
    club = await factories.make_club(seed, owner)
    works = [await factories.make_work(seed) for _ in range(RACERS)]
    await seed.commit()
    deadline = (datetime.now(timezone.utc) + timedelta(days=30)).isoformat()

    responses = await race(*(race_client.post(f"{API}/clubs/{club.id}/sessions/", headers=h(owner),
                                              json={"work_id": w.id, "deadline": deadline}) for w in works))

    assert await fresh.count(ReadingSession, ReadingSession.club_id == club.id) == 1
    assert successes(responses) == 1


async def test_member_votes_once_even_when_clicking_fast(race_client, seed, fresh):
    owner, member = await users(seed, 2)
    club = await factories.make_club(seed, owner)
    await factories.add_member(seed, club, member)
    poll = VotingPoll(club_id=club.id, created_by_id=owner.id, title="Next", status="active", closes_at=later(3))
    seed.add(poll)
    await seed.flush()
    candidates = [PollCandidate(poll_id=poll.id, work_id=(await factories.make_work(seed)).id) for _ in range(2)]
    seed.add_all(candidates)
    await seed.flush()
    await seed.commit()

    responses = await race(*(race_client.post(f"{API}/clubs/{club.id}/poll/{poll.id}/vote/", headers=h(member),
                                              json={"candidate_id": candidates[i % 2].id}) for i in range(RACERS)))

    assert await fresh.count(PollVote, PollVote.poll_id == poll.id, PollVote.user_id == member.id) == 1
    assert successes(responses) == 1
    assert all(r.status_code < 500 for r in responses), statuses(responses)


async def test_nomination_approved_twice_at_once_makes_one_candidate(race_client, seed, fresh):
    owner, moderator, member = await users(seed, 3)
    club = await factories.make_club(seed, owner)
    await factories.add_member(seed, club, moderator, role="club_moderator")
    await factories.add_member(seed, club, member)
    poll = VotingPoll(club_id=club.id, created_by_id=owner.id, title="Next", status="active", closes_at=later(3))
    seed.add(poll)
    await seed.flush()
    nomination = PollNomination(poll_id=poll.id, work_id=(await factories.make_work(seed)).id,
                                nominated_by_id=member.id, status="pending")
    seed.add(nomination)
    await seed.flush()
    await seed.commit()

    responses = await race(*(race_client.put(f"{API}/clubs/{club.id}/poll/{poll.id}/nomination/{nomination.id}/approve",
                                             headers=h(owner if i % 2 else moderator)) for i in range(RACERS)))

    assert await fresh.count(PollCandidate, PollCandidate.poll_id == poll.id) == 1
    assert successes(responses) == 1
    assert all(r.status_code < 500 for r in responses), statuses(responses)


# --------------------------------------------------------------------------- #
# Library and social
# --------------------------------------------------------------------------- #

async def test_book_lands_on_one_status_shelf_when_two_are_clicked_at_once(race_client, seed, fresh):
    user = await factories.make_user(seed)
    work = await factories.make_work(seed)
    shelves = list(await seed.scalars(select(Shelf).where(Shelf.user_id == user.id, Shelf.is_default.is_(True))))
    await seed.commit()

    await race(*(race_client.post(f"{API}/shelf/{s.id}/item/", headers=h(user), json={"work_id": work.id})
                 for s in shelves))

    on_status_shelves = await fresh.count(ShelfItem, ShelfItem.work_id == work.id,
                                          ShelfItem.shelf_id.in_([s.id for s in shelves]))
    assert on_status_shelves == 1


async def test_review_posted_twice_at_once(race_client, seed, fresh):
    user = await factories.make_user(seed)
    work = await factories.make_work(seed)
    await seed.commit()

    responses = await race(*(race_client.post(f"{API}/works/{work.id}/reviews/", headers=h(user),
                                              json={"rating": 4, "text": "Yaxshi", "contains_spoiler": False}) for _ in range(RACERS)))

    assert await fresh.count(Review, Review.work_id == work.id, Review.user_id == user.id) == 1, [r.text for r in responses]
    assert successes(responses) == 1
    assert all(r.status_code < 500 for r in responses), statuses(responses)


async def test_follow_clicked_twice_at_once(race_client, seed, fresh):
    follower, followed = await users(seed, 2)
    await seed.commit()

    responses = await race(*(race_client.post(f"{API}/follow/", headers=h(follower), json={"followed_id": followed.id})
                             for _ in range(RACERS)))

    assert await fresh.count(Follow, Follow.follower_id == follower.id, Follow.followed_id == followed.id) == 1
    assert all(r.status_code < 500 for r in responses), statuses(responses)


async def test_same_username_registered_twice_at_once(race_client, fresh):
    payload = dict(username="race_reader", password="Good-Pass-1", fullname="Race Reader")

    responses = await race(*(race_client.post(f"{API}/auth/register", json={**payload, "email": f"race{i}@example.com"})
                             for i in range(RACERS)))

    assert await fresh.count(User, User.username == "race_reader") == 1
    assert successes(responses) == 1
    assert all(r.status_code < 500 for r in responses), statuses(responses)


async def test_goodreads_row_submitted_twice_at_once(race_client, seed, fresh):
    user = await factories.make_user(seed)
    row = GoodreadsImportRow(user_id=user.id, title="Rare", author_name="Someone", status="unmatched")
    seed.add(row)
    await seed.flush()
    await seed.commit()

    responses = await race(*(race_client.post(f"{API}/library/goodreads-import/rows/{row.id}/submit", headers=h(user))
                             for _ in range(RACERS)))

    assert await fresh.count(LibrarianSubmission, LibrarianSubmission.submitted_by_id == user.id) == 1
    assert successes(responses) == 1


# --------------------------------------------------------------------------- #
# Staff decisions made twice at once
# --------------------------------------------------------------------------- #

async def test_submission_approved_twice_at_once_creates_one_book(race_client, seed, fresh):
    user = await factories.make_user(seed)
    librarians = await users(seed, 2, role="librarian")
    submission = LibrarianSubmission(submitted_by_id=user.id, title="Race book", language="uz",
                                     author_name="Race Author", status="pending")
    seed.add(submission)
    await seed.flush()
    await seed.commit()

    responses = await race(*(race_client.put(f"{API}/librarian/submission/{submission.id}/approve",
                                             headers=h(librarians[i % 2])) for i in range(RACERS)))

    assert await fresh.count(Work, Work.canonical_title == "Race book") == 1
    assert await fresh.count(Notification, Notification.user_id == user.id) == 1
    assert successes(responses) == 1


async def test_complaint_handled_by_two_moderators_at_once(race_client, seed, fresh):
    reporter, target = await users(seed, 2)
    admins = await users(seed, 2, role="admin")
    complaint = Complaint(reporter_id=reporter.id, object_type="user", object_id=target.id,
                          category="spam", comment="bad", status="pending")
    seed.add(complaint)
    await seed.flush()
    await seed.commit()

    responses = await race(
        race_client.put(f"{API}/admin/complaint/{complaint.id}/dismiss", headers=h(admins[0])),
        race_client.put(f"{API}/admin/complaint/{complaint.id}/suspend", headers=h(admins[1])),
    )

    [status] = await fresh.scalars(select(Complaint.status).where(Complaint.id == complaint.id))
    [is_active] = await fresh.scalars(select(User.is_active).where(User.id == target.id))
    assert successes(responses) == 1, statuses(responses)
    # The outcome matches the one decision that won: dismissed and active, or suspended and inactive.
    assert (status == "dismissed") == is_active
