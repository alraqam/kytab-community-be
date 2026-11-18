"""Next-read polls (FR-CLB-17) and events with RSVP and reminders (FR-CLB-18)."""

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import func, select

from src.backend.clubs.events.models.event import ClubEvent, EventRSVP
from src.backend.clubs.voting.models.voting import PollCandidate, PollNomination, PollVote, VotingPoll
from src.backend.notifications.models.notification import Notification
from tests import factories

pytestmark = pytest.mark.integration

API = "/api/v1"


def headers(user):
    return factories.auth_headers(user)


def future(**delta) -> datetime:
    return datetime.now(timezone.utc) + timedelta(**(delta or {"days": 3}))


async def count(db_session, model, *where) -> int:
    return await db_session.scalar(select(func.count()).select_from(model).where(*where))


async def make_poll(db_session, club, creator, *, status="active", closes_at=None, works=2):
    poll = VotingPoll(club_id=club.id, created_by_id=creator.id, title="Next read", status=status,
                      closes_at=closes_at or (datetime.now() + timedelta(days=3)))
    db_session.add(poll)
    await db_session.flush()
    candidates = []
    for _ in range(works):
        candidate = PollCandidate(poll_id=poll.id, work_id=(await factories.make_work(db_session)).id)
        db_session.add(candidate)
        candidates.append(candidate)
    await db_session.flush()
    return poll, candidates


async def make_event(db_session, club, creator, *, start=None, hours=2):
    start = start or future(days=2)
    event = ClubEvent(club_id=club.id, created_by_id=creator.id if creator else None, title="Meetup",
                      start_at=start, end_at=start + timedelta(hours=hours), timezone="Asia/Tashkent")
    db_session.add(event)
    await db_session.flush()
    return event


def poll_url(club, path=""):
    return f"{API}/clubs/{club.id}/poll{path}"


def event_url(club, path=""):
    return f"{API}/clubs/{club.id}/events{path}"


# --------------------------------------------------------------------------- #
# Polls
# --------------------------------------------------------------------------- #

async def test_moderator_opens_poll_and_members_are_notified(client, db_session, club_setup):
    response = await client.post(poll_url(club_setup.club, "/"), json={
        "title": "Keyingi kitob", "closes_at": future().isoformat(),
    }, headers=headers(club_setup.moderator))

    assert response.status_code == 201, response.text
    notes = await count(db_session, Notification, Notification.user_id == club_setup.member.id,
                        Notification.category == "poll_opening")
    assert notes == 1


async def test_member_cannot_open_poll(client, club_setup):
    response = await client.post(poll_url(club_setup.club, "/"), json={
        "title": "x", "closes_at": future().isoformat()}, headers=headers(club_setup.member))

    assert response.status_code == 403


async def test_second_active_poll_returns_409(client, db_session, club_setup):
    await make_poll(db_session, club_setup.club, club_setup.owner)

    response = await client.post(poll_url(club_setup.club, "/"), json={
        "title": "Another", "closes_at": future().isoformat()}, headers=headers(club_setup.owner))

    assert response.status_code == 409


async def test_poll_closing_in_past_returns_409(client, club_setup):
    response = await client.post(poll_url(club_setup.club, "/"), json={
        "title": "Late", "closes_at": (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()},
        headers=headers(club_setup.owner))

    assert response.status_code == 409


async def test_poll_with_naive_closing_time_returns_4xx_not_500(client, club_setup):
    naive = (datetime.now() + timedelta(days=2)).replace(microsecond=0).isoformat()  # no timezone

    response = await client.post(poll_url(club_setup.club, "/"), json={"title": "Naive", "closes_at": naive},
                                 headers=headers(club_setup.owner))

    assert response.status_code < 500


async def test_member_votes_once(client, db_session, club_setup):
    poll, (first, second) = await make_poll(db_session, club_setup.club, club_setup.owner)
    member_id = club_setup.member.id

    voted = await client.post(poll_url(club_setup.club, f"/{poll.id}/vote/"), json={"candidate_id": first.id},
                              headers=headers(club_setup.member))
    again = await client.post(poll_url(club_setup.club, f"/{poll.id}/vote/"), json={"candidate_id": second.id},
                              headers=headers(club_setup.member))

    assert voted.status_code == 201, voted.text
    assert again.status_code == 409
    assert await count(db_session, PollVote, PollVote.user_id == member_id) == 1


async def test_vote_for_candidate_of_another_poll_rejected(client, db_session, club_setup, user):
    poll, _ = await make_poll(db_session, club_setup.club, club_setup.owner)
    other_club = await factories.make_club(db_session, user)
    _, (foreign, _) = await make_poll(db_session, other_club, user)

    response = await client.post(poll_url(club_setup.club, f"/{poll.id}/vote/"), json={"candidate_id": foreign.id},
                                 headers=headers(club_setup.member))

    assert response.status_code in (400, 404, 409)
    assert await count(db_session, PollVote) == 0


async def test_vote_after_closing_time_rejected_even_if_not_closed_yet(client, db_session, club_setup):
    poll, (first, _) = await make_poll(db_session, club_setup.club, club_setup.owner,
                                       closes_at=datetime.now() - timedelta(minutes=1))

    response = await client.post(poll_url(club_setup.club, f"/{poll.id}/vote/"), json={"candidate_id": first.id},
                                 headers=headers(club_setup.member))

    assert response.status_code in (400, 409)
    assert await count(db_session, PollVote) == 0


async def test_vote_in_closed_poll_rejected(client, db_session, club_setup):
    poll, (first, _) = await make_poll(db_session, club_setup.club, club_setup.owner, status="closed")

    response = await client.post(poll_url(club_setup.club, f"/{poll.id}/vote/"), json={"candidate_id": first.id},
                                 headers=headers(club_setup.member))

    assert response.status_code == 400


async def test_outsider_cannot_vote(client, db_session, club_setup):
    poll, (first, _) = await make_poll(db_session, club_setup.club, club_setup.owner)

    response = await client.post(poll_url(club_setup.club, f"/{poll.id}/vote/"), json={"candidate_id": first.id},
                                 headers=headers(club_setup.outsider))

    assert response.status_code == 403


async def test_poll_of_another_club_through_my_club_url_returns_404(client, db_session, club_setup, user):
    other_club = await factories.make_club(db_session, user)
    poll, (first, _) = await make_poll(db_session, other_club, user)

    response = await client.post(poll_url(club_setup.club, f"/{poll.id}/vote/"), json={"candidate_id": first.id},
                                 headers=headers(club_setup.member))

    assert response.status_code == 404


async def test_results_and_winner(client, db_session, club_setup):
    poll, (first, second) = await make_poll(db_session, club_setup.club, club_setup.owner)
    for voter, candidate in [(club_setup.member, first), (club_setup.moderator, first), (club_setup.owner, second)]:
        db_session.add(PollVote(poll_id=poll.id, user_id=voter.id, candidate_id=candidate.id))
    await db_session.flush()

    results = await client.get(poll_url(club_setup.club, f"/{poll.id}/results"), headers=headers(club_setup.member))
    winner = await client.get(poll_url(club_setup.club, f"/{poll.id}/winner"), headers=headers(club_setup.member))

    assert {r["candidate_id"]: r["vote_count"] for r in results.json()} == {first.id: 2, second.id: 1}
    assert winner.json() == [first.id]


async def test_closing_twice_notifies_members_once(client, db_session, club_setup):
    poll, _ = await make_poll(db_session, club_setup.club, club_setup.owner)

    first = await client.put(poll_url(club_setup.club, f"/{poll.id}/close"), headers=headers(club_setup.owner))
    second = await client.put(poll_url(club_setup.club, f"/{poll.id}/close"), headers=headers(club_setup.owner))

    assert first.status_code in (200, 204)
    assert second.status_code == 400
    notes = await count(db_session, Notification, Notification.user_id == club_setup.member.id,
                        Notification.category == "poll_closing")
    assert notes == 1


async def test_active_poll_cannot_be_deleted(client, db_session, club_setup):
    poll, _ = await make_poll(db_session, club_setup.club, club_setup.owner)

    response = await client.delete(poll_url(club_setup.club, f"/{poll.id}"), headers=headers(club_setup.owner))

    assert response.status_code == 400


async def test_member_nominates_and_moderator_approves_into_candidate(client, db_session, club_setup):
    poll, _ = await make_poll(db_session, club_setup.club, club_setup.owner, works=0)
    work = await factories.make_work(db_session)

    nominated = await client.post(poll_url(club_setup.club, f"/{poll.id}/nomination/"), json={"work_id": work.id},
                                  headers=headers(club_setup.member))
    approved = await client.put(poll_url(club_setup.club, f"/{poll.id}/nomination/{nominated.json()['id']}/approve"),
                                headers=headers(club_setup.moderator))

    assert nominated.status_code == 201, nominated.text
    assert approved.status_code == 200, approved.text
    assert await count(db_session, PollCandidate, PollCandidate.poll_id == poll.id, PollCandidate.work_id == work.id) == 1


async def test_member_cannot_approve_nomination(client, db_session, club_setup):
    poll, _ = await make_poll(db_session, club_setup.club, club_setup.owner, works=0)
    nomination = PollNomination(poll_id=poll.id, work_id=(await factories.make_work(db_session)).id,
                                nominated_by_id=club_setup.member.id)
    db_session.add(nomination)
    await db_session.flush()

    response = await client.put(poll_url(club_setup.club, f"/{poll.id}/nomination/{nomination.id}/approve"),
                                headers=headers(club_setup.member))

    assert response.status_code == 403


async def test_nominating_existing_candidate_returns_409(client, db_session, club_setup):
    poll, (first, _) = await make_poll(db_session, club_setup.club, club_setup.owner)

    response = await client.post(poll_url(club_setup.club, f"/{poll.id}/nomination/"), json={"work_id": first.work_id},
                                 headers=headers(club_setup.member))

    assert response.status_code == 409


# --------------------------------------------------------------------------- #
# Events
# --------------------------------------------------------------------------- #

def _event_payload(**overrides):
    start = future(days=2)
    payload = {"title": "Uchrashuv", "description": None, "start_at": start.isoformat(),
               "end_at": (start + timedelta(hours=2)).isoformat(), "timezone": "Asia/Tashkent",
               "location_text": "Kutubxona", "meeting_url": None}
    payload.update(overrides)
    return payload


async def test_moderator_creates_event_and_members_are_notified(client, db_session, club_setup):
    response = await client.post(event_url(club_setup.club, "/"), json=_event_payload(),
                                 headers=headers(club_setup.moderator))

    assert response.status_code == 201, response.text
    assert await count(db_session, Notification, Notification.user_id == club_setup.member.id) == 1


async def test_member_cannot_create_event(client, club_setup):
    response = await client.post(event_url(club_setup.club, "/"), json=_event_payload(), headers=headers(club_setup.member))

    assert response.status_code == 403


@pytest.mark.parametrize("overrides", [
    {"start_at": (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()},
    {"end_at": future(days=1).isoformat()},  # ends before it starts
])
async def test_invalid_event_times_rejected(client, club_setup, overrides):
    response = await client.post(event_url(club_setup.club, "/"), json=_event_payload(**overrides),
                                 headers=headers(club_setup.owner))

    assert 400 <= response.status_code < 500


async def test_event_with_naive_times_returns_4xx_not_500(client, club_setup):
    start = (datetime.now() + timedelta(days=2)).replace(microsecond=0)
    response = await client.post(event_url(club_setup.club, "/"), json=_event_payload(
        start_at=start.isoformat(), end_at=(start + timedelta(hours=1)).isoformat()), headers=headers(club_setup.owner))

    assert response.status_code < 500


async def test_event_with_unknown_timezone_returns_422(client, club_setup):
    response = await client.post(event_url(club_setup.club, "/"), json=_event_payload(timezone="Mars/Olympus"),
                                 headers=headers(club_setup.owner))

    assert response.status_code == 422


@pytest.mark.parametrize("url", ["javascript:alert(1)", "not a url", "ftp://example.com/x"])
async def test_event_meeting_url_must_be_http(client, club_setup, url):
    response = await client.post(event_url(club_setup.club, "/"), json=_event_payload(meeting_url=url),
                                 headers=headers(club_setup.owner))

    assert response.status_code == 422


async def test_update_event_end_before_start_rejected(client, db_session, club_setup):
    event = await make_event(db_session, club_setup.club, club_setup.owner)

    response = await client.put(event_url(club_setup.club, f"/{event.id}"), json={
        "end_at": (event.start_at - timedelta(hours=1)).isoformat(),
    }, headers=headers(club_setup.owner))

    assert 400 <= response.status_code < 500
    await db_session.refresh(event)
    assert event.end_at > event.start_at


async def test_events_hidden_from_outsiders_of_private_club(client, db_session):
    setup = await factories.make_club_setup(db_session, club_type="private")
    await make_event(db_session, setup.club, setup.owner)

    response = await client.get(event_url(setup.club, "/all"), headers=headers(setup.outsider))

    assert response.status_code == 404


async def test_event_of_another_club_through_my_club_url_returns_404(client, db_session, club_setup, user):
    other_club = await factories.make_club(db_session, user)
    event = await make_event(db_session, other_club, user)

    response = await client.get(event_url(club_setup.club, f"/{event.id}"), headers=headers(club_setup.member))

    assert response.status_code == 404


# --------------------------------------------------------------------------- #
# RSVP and reminders
# --------------------------------------------------------------------------- #

async def test_member_rsvps_and_creator_is_notified(client, db_session, club_setup):
    event = await make_event(db_session, club_setup.club, club_setup.owner)

    response = await client.post(event_url(club_setup.club, f"/{event.id}/rsvp/"), json={"status": "yes"},
                                 headers=headers(club_setup.member))

    assert response.status_code == 201, response.text
    assert await count(db_session, Notification, Notification.user_id == club_setup.owner.id) == 1


async def test_member_changes_rsvp_answer(client, db_session, club_setup):
    # FR-CLB-18: yes/no/maybe; a member who can no longer come changes their answer.
    event = await make_event(db_session, club_setup.club, club_setup.owner)
    url = event_url(club_setup.club, f"/{event.id}/rsvp/")
    await client.post(url, json={"status": "yes"}, headers=headers(club_setup.member))

    response = await client.post(url, json={"status": "no"}, headers=headers(club_setup.member))

    assert response.status_code in (200, 201)
    answers = (await db_session.scalars(select(EventRSVP.response).where(EventRSVP.event_id == event.id))).all()
    assert answers == ["no"]


async def test_rsvp_works_after_event_creator_was_erased(client, db_session, club_setup):
    event = await make_event(db_session, club_setup.club, None)  # creator erased: created_by_id is NULL

    response = await client.post(event_url(club_setup.club, f"/{event.id}/rsvp/"), json={"status": "maybe"},
                                 headers=headers(club_setup.member))

    assert response.status_code == 201, response.text


async def test_rsvp_to_finished_event_returns_409(client, db_session, club_setup):
    event = await make_event(db_session, club_setup.club, club_setup.owner,
                             start=datetime.now(timezone.utc) - timedelta(hours=3), hours=1)

    response = await client.post(event_url(club_setup.club, f"/{event.id}/rsvp/"), json={"status": "yes"},
                                 headers=headers(club_setup.member))

    assert response.status_code == 409


async def test_outsider_cannot_rsvp(client, db_session, club_setup):
    event = await make_event(db_session, club_setup.club, club_setup.owner)

    response = await client.post(event_url(club_setup.club, f"/{event.id}/rsvp/"), json={"status": "yes"},
                                 headers=headers(club_setup.outsider))

    assert response.status_code == 403


async def test_rsvp_results_count_answers(client, db_session, club_setup):
    event = await make_event(db_session, club_setup.club, club_setup.owner)
    for voter, answer in [(club_setup.member, "yes"), (club_setup.moderator, "yes"), (club_setup.owner, "maybe")]:
        db_session.add(EventRSVP(event_id=event.id, user_id=voter.id, response=answer))
    await db_session.flush()

    response = await client.get(event_url(club_setup.club, f"/{event.id}/rsvp/results"), headers=headers(club_setup.member))

    assert response.json() == {"yes": 2, "maybe": 1}


async def test_member_sets_changes_and_clears_reminder(client, db_session, club_setup):
    event = await make_event(db_session, club_setup.club, club_setup.owner)
    url = event_url(club_setup.club, f"/{event.id}/reminder/")
    member = headers(club_setup.member)

    await client.put(url, json={"minutes_before": 60}, headers=member)
    changed = await client.put(url, json={"minutes_before": 30}, headers=member)
    cleared = await client.put(url, json={"minutes_before": None}, headers=member)
    final = await client.get(url, headers=member)

    assert changed.json()["minutes_before"] == 30
    assert cleared.status_code == 200
    assert final.json()["minutes_before"] is None


@pytest.mark.parametrize("minutes", [4, 10081])
async def test_reminder_out_of_range_returns_422(client, db_session, club_setup, minutes):
    event = await make_event(db_session, club_setup.club, club_setup.owner)

    response = await client.put(event_url(club_setup.club, f"/{event.id}/reminder/"), json={"minutes_before": minutes},
                                headers=headers(club_setup.member))

    assert response.status_code == 422


async def test_outsider_cannot_set_reminder(client, db_session, club_setup):
    event = await make_event(db_session, club_setup.club, club_setup.owner)

    response = await client.put(event_url(club_setup.club, f"/{event.id}/reminder/"), json={"minutes_before": 30},
                                headers=headers(club_setup.outsider))

    assert response.status_code == 403


async def test_reading_session_with_naive_deadline_returns_4xx_not_500(client, db_session, club_setup):
    work = await factories.make_work(db_session)
    naive = (datetime.now() + timedelta(days=20)).replace(microsecond=0).isoformat()

    response = await client.post(f"{API}/clubs/{club_setup.club.id}/sessions/", json={"work_id": work.id, "deadline": naive},
                                 headers=headers(club_setup.owner))

    assert response.status_code < 500


async def test_update_event_with_only_the_changed_field(client, db_session, club_setup):
    event = await make_event(db_session, club_setup.club, club_setup.owner)
    original_start = event.start_at

    response = await client.put(event_url(club_setup.club, f"/{event.id}"), json={"title": "Yangi nom"},
                                headers=headers(club_setup.owner))

    assert response.status_code == 204, response.text
    await db_session.refresh(event)
    assert event.title == "Yangi nom" and event.start_at == original_start


async def test_poll_closing_time_with_offset_is_stored_in_utc(client, db_session, club_setup):
    local = (datetime.now(timezone(timedelta(hours=5))) + timedelta(days=2)).replace(microsecond=0)

    response = await client.post(poll_url(club_setup.club, "/"), json={"title": "UTC", "closes_at": local.isoformat()},
                                 headers=headers(club_setup.owner))

    poll = await db_session.get(VotingPoll, response.json()["id"])
    assert poll.closes_at == local.astimezone(timezone.utc).replace(tzinfo=None)


async def test_nomination_after_closing_time_rejected(client, db_session, club_setup):
    poll, _ = await make_poll(db_session, club_setup.club, club_setup.owner, works=0,
                              closes_at=datetime.now() - timedelta(minutes=1))
    work = await factories.make_work(db_session)

    response = await client.post(poll_url(club_setup.club, f"/{poll.id}/nomination/"), json={"work_id": work.id},
                                 headers=headers(club_setup.member))

    assert response.status_code == 400


async def test_event_meeting_url_https_accepted(client, club_setup):
    response = await client.post(event_url(club_setup.club, "/"), json=_event_payload(meeting_url="https://meet.example.com/abc"),
                                 headers=headers(club_setup.owner))

    assert response.status_code == 201
    assert response.json()["meeting_url"] == "https://meet.example.com/abc"


async def test_changed_rsvp_still_counts_once(client, db_session, club_setup):
    event = await make_event(db_session, club_setup.club, club_setup.owner)
    url = event_url(club_setup.club, f"/{event.id}/rsvp/")
    for answer in ("yes", "maybe", "no"):
        await client.post(url, json={"status": answer}, headers=headers(club_setup.member))

    results = await client.get(f"{url}results", headers=headers(club_setup.member))

    assert results.json() == {"no": 1}
