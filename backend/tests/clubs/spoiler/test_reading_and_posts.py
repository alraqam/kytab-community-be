"""Reading sessions, milestones, progress (FR-CLB-08/09/11), threads and posts (FR-CLB-12/15)."""

from datetime import date, datetime, timedelta, timezone

import pytest
from sqlalchemy import func, select

from src.backend.clubs.reading_session.models.reading_session import Milestone, MilestoneProgress, ReadingSession
from src.backend.clubs.thread.models.thread import Post, Thread
from src.backend.notifications.models.notification import Notification
from tests import factories
from tests.clubs.spoiler.conftest import API, add_prompt, make_room, set_progress

pytestmark = pytest.mark.integration


def headers(user):
    return factories.auth_headers(user)


async def count(db_session, model, *where) -> int:
    return await db_session.scalar(select(func.count()).select_from(model).where(*where))


# --------------------------------------------------------------------------- #
# Reading sessions (one active read per club)
# --------------------------------------------------------------------------- #

def _session_payload(work, days=30):
    return {"work_id": work.id, "deadline": (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()}


async def test_moderator_starts_reading_session(client, db_session, club_setup):
    work = await factories.make_work(db_session)

    response = await client.post(f"{API}/clubs/{club_setup.club.id}/sessions/", json=_session_payload(work),
                                 headers=headers(club_setup.moderator))

    assert response.status_code == 201, response.text
    assert response.json()["work_id"] == work.id and response.json()["status"] == "active"


async def test_member_cannot_start_reading_session(client, db_session, club_setup):
    work = await factories.make_work(db_session)

    response = await client.post(f"{API}/clubs/{club_setup.club.id}/sessions/", json=_session_payload(work),
                                 headers=headers(club_setup.member))

    assert response.status_code == 403


async def test_second_active_session_returns_409(client, db_session, room):
    work = await factories.make_work(db_session)

    response = await client.post(f"{API}/clubs/{room.club.id}/sessions/", json=_session_payload(work),
                                 headers=headers(room.setup.owner))

    assert response.status_code == 409


async def test_two_clubs_can_read_the_same_book_at_once(client, db_session, room):
    other = await factories.make_club_setup(db_session)

    response = await client.post(f"{API}/clubs/{other.club.id}/sessions/", json={
        "work_id": room.reading.work_id,
        "deadline": (datetime.now(timezone.utc) + timedelta(days=30)).isoformat(),
    }, headers=headers(other.owner))

    assert response.status_code == 201, response.text


async def test_session_with_past_deadline_returns_409(client, db_session, club_setup):
    work = await factories.make_work(db_session)

    response = await client.post(f"{API}/clubs/{club_setup.club.id}/sessions/", json=_session_payload(work, days=-1),
                                 headers=headers(club_setup.owner))

    assert response.status_code == 409


async def test_active_session_cannot_be_deleted(client, room):
    response = await client.delete(room.session_url(), headers=headers(room.setup.owner))

    assert response.status_code == 409


# --------------------------------------------------------------------------- #
# Milestones (schedule)
# --------------------------------------------------------------------------- #

def _milestone_payload(**overrides):
    payload = {"label": "Part 4", "boundary_type": "chapter", "boundary_value": 40,
               "target_date": (date.today() + timedelta(days=10)).isoformat(), "order_index": 3}
    payload.update(overrides)
    return payload


async def test_moderator_adds_milestone_and_members_are_notified(client, db_session, room):
    response = await client.post(room.session_url("/milestone/"), json=_milestone_payload(),
                                 headers=headers(room.setup.moderator))

    assert response.status_code == 201, response.text
    notified = await count(db_session, Notification, Notification.user_id == room.setup.member.id)
    assert notified == 1


async def test_member_cannot_add_milestone(client, room):
    response = await client.post(room.session_url("/milestone/"), json=_milestone_payload(),
                                 headers=headers(room.setup.member))

    assert response.status_code == 403


@pytest.mark.parametrize("overrides", [
    {"target_date": (date.today() + timedelta(days=60)).isoformat()},   # after the deadline
    {"boundary_type": "percent", "boundary_value": 120},
    {"boundary_value": 1},                                              # same as stage 1
])
async def test_invalid_milestone_returns_409(client, room, overrides):
    response = await client.post(room.session_url("/milestone/"), json=_milestone_payload(**overrides),
                                 headers=headers(room.setup.owner))

    assert response.status_code == 409


async def test_update_milestone_label_only(client, db_session, room):
    response = await client.put(room.milestone_url(room.m1), json={"label": "Opening"},
                                headers=headers(room.setup.owner))

    assert response.status_code == 204, response.text
    await db_session.refresh(room.m1)
    assert room.m1.label == "Opening"


async def test_update_milestone_with_its_own_unchanged_boundary(client, db_session, room):
    # Editing forms send all fields back; the milestone must not collide with itself.
    response = await client.put(room.milestone_url(room.m1), json={
        "label": "Opening", "boundary_type": room.m1.boundary_type, "boundary_value": room.m1.boundary_value,
        "target_date": room.m1.target_date.isoformat(), "order_index": room.m1.order_index,
    }, headers=headers(room.setup.owner))

    assert response.status_code == 204, response.text


async def test_delete_milestone_with_member_progress_returns_409(client, db_session, room):
    await set_progress(db_session, room, room.setup.member, room.m2)

    response = await client.delete(room.milestone_url(room.m2), headers=headers(room.setup.owner))

    assert response.status_code == 409
    assert await count(db_session, MilestoneProgress, MilestoneProgress.user_id == room.setup.member.id) == 1


async def test_delete_milestone_without_progress(client, db_session, room):
    response = await client.delete(room.milestone_url(room.m2), headers=headers(room.setup.owner))

    assert response.status_code == 204
    assert await count(db_session, Milestone, Milestone.id == room.m2.id) == 0


# --------------------------------------------------------------------------- #
# Progress marker (FR-CLB-11: per member, set manually)
# --------------------------------------------------------------------------- #

async def test_member_sets_first_progress(client, db_session, room):
    response = await client.post(room.milestone_url(room.m1, "/progress/"), headers=headers(room.setup.member))

    assert response.status_code == 201, response.text
    assert response.json()["milestone_id"] == room.m1.id


async def test_member_moves_progress_to_next_stage(client, db_session, room):
    # The frontend calls PUT /milestone/{new}/progress/{id} to move the marker.
    progress = await set_progress(db_session, room, room.setup.member, room.m1)

    response = await client.put(room.milestone_url(room.m2, f"/progress/{progress.id}"),
                                headers=headers(room.setup.member))

    assert response.status_code == 204, response.text
    await db_session.refresh(progress)
    assert progress.milestone_id == room.m2.id


async def test_moving_back_after_finishing_clears_finished(client, db_session, room):
    progress = await set_progress(db_session, room, room.setup.member, room.m3, finished=True)

    response = await client.put(room.milestone_url(room.m2, f"/progress/{progress.id}"),
                                headers=headers(room.setup.member))

    assert response.status_code == 204
    await db_session.refresh(progress)
    assert (progress.milestone_id, progress.is_finished) == (room.m2.id, False)


async def test_progress_of_another_session_through_this_session_url_returns_404(client, db_session, room):
    other = await make_room(db_session)
    await factories.add_member(db_session, other.club, room.setup.member)
    foreign = await set_progress(db_session, other, room.setup.member, other.m1)

    response = await client.put(room.milestone_url(room.m2, f"/progress/{foreign.id}"),
                                headers=headers(room.setup.member))

    assert response.status_code == 404
    await db_session.refresh(foreign)
    assert foreign.milestone_id == other.m1.id


async def test_second_progress_row_in_same_session_returns_409(client, db_session, room):
    await set_progress(db_session, room, room.setup.member, room.m1)

    response = await client.post(room.milestone_url(room.m2, "/progress/"), headers=headers(room.setup.member))

    assert response.status_code == 409


async def test_cannot_change_someone_elses_progress(client, db_session, room):
    progress = await set_progress(db_session, room, room.setup.member, room.m1)

    response = await client.put(room.milestone_url(room.m1, f"/progress/{progress.id}/finish"),
                                headers=headers(room.setup.moderator))

    assert response.status_code == 403
    await db_session.refresh(progress)
    assert progress.is_finished is False


async def test_outsider_cannot_set_progress(client, room):
    response = await client.post(room.milestone_url(room.m1, "/progress/"), headers=headers(room.setup.outsider))

    assert response.status_code == 403


async def test_finishing_marks_finished_and_surfaces_prompts(client, db_session, room):
    progress = await set_progress(db_session, room, room.setup.member, room.m3)
    await add_prompt(db_session, room.m3, room.setup.owner, "How did the ending land?")

    response = await client.put(room.milestone_url(room.m3, f"/progress/{progress.id}/finish"),
                                headers=headers(room.setup.member))

    assert response.status_code == 204
    await db_session.refresh(progress)
    assert progress.is_finished is True
    notes = (await db_session.scalars(select(Notification).where(Notification.user_id == room.setup.member.id))).all()
    assert [n.body for n in notes] == ["How did the ending land?"]


async def test_progress_on_completed_session_returns_409(client, db_session, room):
    room.reading.completed_at = datetime.now()
    room.reading.status = "completed"
    await db_session.flush()

    response = await client.post(room.milestone_url(room.m1, "/progress/"), headers=headers(room.setup.member))

    assert response.status_code == 409


# --------------------------------------------------------------------------- #
# Threads
# --------------------------------------------------------------------------- #

async def test_member_creates_milestone_thread(client, db_session, room):
    response = await client.post(room.milestone_url(room.m1, "/thread/"), json={"title": "Questions"},
                                 headers=headers(room.setup.member))

    assert response.status_code == 201, response.text
    assert response.json()["milestone_id"] == room.m1.id


async def test_outsider_cannot_create_thread(client, room):
    response = await client.post(room.milestone_url(room.m1, "/thread/"), json={"title": "x"},
                                 headers=headers(room.setup.outsider))

    assert response.status_code == 403


async def test_moderator_locks_and_member_cannot(client, db_session, room):
    locked = await client.put(room.milestone_url(room.m1, f"/thread/{room.t1.id}/lock"),
                              headers=headers(room.setup.moderator))
    denied = await client.put(room.milestone_url(room.m1, f"/thread/{room.t1.id}/pin"),
                              headers=headers(room.setup.member))

    assert locked.status_code == 204
    assert denied.status_code == 403


# --------------------------------------------------------------------------- #
# Posts
# --------------------------------------------------------------------------- #

async def _post(client, room, user, thread=None, **payload):
    thread = thread or room.general
    body = {"body": "new post", "is_spoiler": False, **payload}
    return await client.post(room.general_posts_url(thread), json=body, headers=headers(user))


async def test_member_posts_in_general_thread(client, room):
    response = await _post(client, room, room.setup.member)

    assert response.status_code == 201, response.text
    assert response.json()["author_id"] == room.setup.member.id


async def test_post_in_locked_thread_returns_409(client, db_session, room):
    room.general.is_locked = True
    await db_session.flush()

    response = await _post(client, room, room.setup.member)

    assert response.status_code == 409


async def test_reply_notifies_parent_author(client, db_session, room):
    response = await _post(client, room, room.setup.member, parent_post_id=room.p_general.id)

    assert response.status_code == 201
    notes = (await db_session.scalars(select(Notification).where(Notification.user_id == room.setup.owner.id))).all()
    assert [n.category for n in notes] == ["reply"]


async def test_reply_to_post_from_another_thread_rejected(client, db_session, room):
    response = await _post(client, room, room.setup.member, parent_post_id=room.p2.id)

    assert response.status_code == 404
    assert await count(db_session, Post, Post.parent_post_id == room.p2.id) == 0


async def test_reply_to_post_from_another_club_rejected(client, db_session, room):
    other = await make_room(db_session)

    response = await _post(client, room, room.setup.member, parent_post_id=other.p_general.id)

    assert response.status_code in (400, 404, 409)
    notes = await count(db_session, Notification, Notification.user_id == other.setup.owner.id)
    assert notes == 0


async def test_mention_notifies_member(client, db_session, room):
    await _post(client, room, room.setup.member, body=f"@{room.setup.moderator.username} look")

    notes = (await db_session.scalars(select(Notification).where(
        Notification.user_id == room.setup.moderator.id))).all()
    assert [n.category for n in notes] == ["mention"]


async def test_mention_does_not_notify_non_member_of_private_club(client, db_session, user):
    # FR-CLB-21: no notification previews of private club content to non-members.
    room = await make_room(db_session, club_type="private")

    await _post(client, room, room.setup.member, body=f"@{user.username} come read this")

    assert await count(db_session, Notification, Notification.user_id == user.id) == 0


async def test_author_edits_post_others_cannot(client, db_session, room):
    own = await client.put(room.general_posts_url(room.general, f"/post/{room.p_general.id}"),
                           json={"body": "edited"}, headers=headers(room.setup.owner))
    other = await client.put(room.general_posts_url(room.general, f"/post/{room.p_general.id}"),
                             json={"body": "hacked"}, headers=headers(room.setup.member))

    assert own.status_code == 204
    assert other.status_code == 403
    await db_session.refresh(room.p_general)
    assert room.p_general.body == "edited" and room.p_general.edited_at is not None


async def test_moderator_removes_others_post_member_cannot(client, db_session, room):
    victim = (await _post(client, room, room.setup.member)).json()

    denied = await client.delete(room.general_posts_url(room.general, f"/post/{room.p_general.id}"),
                                 headers=headers(room.setup.member))
    removed = await client.delete(room.general_posts_url(room.general, f"/post/{victim['id']}"),
                                  headers=headers(room.setup.moderator))

    assert denied.status_code == 403
    assert removed.status_code == 204
    assert await count(db_session, Post, Post.id == victim["id"]) == 0


async def test_post_body_over_2048_chars_returns_422(client, room):
    response = await _post(client, room, room.setup.member, body="x" * 2049)

    assert response.status_code == 422


# --------------------------------------------------------------------------- #
# Reactions
# --------------------------------------------------------------------------- #

async def test_member_reacts_with_different_emojis(client, db_session, room):
    url = room.general_posts_url(room.general, f"/post/{room.p_general.id}/reaction/")

    first = await client.post(url, json={"emoji": "👍"}, headers=headers(room.setup.member))
    other = await client.post(url, json={"emoji": "❤️"}, headers=headers(room.setup.member))

    assert first.status_code == 201, first.text
    assert other.status_code == 201


async def test_same_emoji_twice_returns_409(client, db_session, room):
    # Last request in the test: a failed flush poisons the shared test session.
    url = room.general_posts_url(room.general, f"/post/{room.p_general.id}/reaction/")
    await client.post(url, json={"emoji": "👍"}, headers=headers(room.setup.member))

    again = await client.post(url, json={"emoji": "👍"}, headers=headers(room.setup.member))

    assert again.status_code == 409


async def test_outsider_cannot_react(client, room):
    url = room.general_posts_url(room.general, f"/post/{room.p_general.id}/reaction/")

    response = await client.post(url, json={"emoji": "👍"}, headers=headers(room.setup.outsider))

    assert response.status_code == 403


async def test_mention_of_member_in_private_club_still_notifies(client, db_session):
    room = await make_room(db_session, club_type="private")

    await _post(client, room, room.setup.member, body=f"@{room.setup.moderator.username} see this")

    assert await count(db_session, Notification, Notification.user_id == room.setup.moderator.id) == 1


async def test_saving_post_unchanged_does_not_mark_edited(client, db_session, room):
    response = await client.put(room.general_posts_url(room.general, f"/post/{room.p_general.id}"),
                                json={"body": room.p_general.body}, headers=headers(room.setup.owner))

    assert response.status_code == 204
    await db_session.refresh(room.p_general)
    assert room.p_general.edited_at is None


async def test_update_milestone_to_another_stages_boundary_returns_409(client, room):
    response = await client.put(room.milestone_url(room.m1), json={"boundary_type": room.m2.boundary_type,
                                                                   "boundary_value": room.m2.boundary_value},
                                headers=headers(room.setup.owner))

    assert response.status_code == 409


async def test_update_milestone_percent_over_100_returns_409(client, room):
    response = await client.put(room.milestone_url(room.m1), json={"boundary_type": "percent", "boundary_value": 150},
                                headers=headers(room.setup.owner))

    assert response.status_code == 409


async def test_same_club_cannot_start_same_book_twice(client, db_session, room):
    room.reading.completed_at = None  # still active
    other_work_session = await client.post(f"{API}/clubs/{room.club.id}/sessions/", json={
        "work_id": room.reading.work_id,
        "deadline": (datetime.now(timezone.utc) + timedelta(days=30)).isoformat(),
    }, headers=headers(room.setup.owner))

    assert other_work_session.status_code == 409


# --------------------------------------------------------------------------- #
# Post order, locked-thread moderation, prompt announcements
# --------------------------------------------------------------------------- #

async def test_posts_are_listed_oldest_first(client, db_session, room):
    from datetime import datetime as dt
    newer = await factories.make_post(db_session, room.general, room.setup.member, body="second")
    room.p_general.created_at = dt(2026, 1, 1, tzinfo=timezone.utc)
    newer.created_at = dt(2026, 1, 2, tzinfo=timezone.utc)
    older = await factories.make_post(db_session, room.general, room.setup.member, body="first ever")
    older.created_at = dt(2025, 12, 31, tzinfo=timezone.utc)
    await db_session.flush()

    response = await client.get(room.general_posts_url(room.general), headers=headers(room.setup.member))

    assert [p["body"] for p in response.json()] == ["first ever", "hello all", "second"]


async def test_moderator_removes_post_in_locked_thread(client, db_session, room):
    victim = await factories.make_post(db_session, room.general, room.setup.member, body="rule-breaking")
    room.general.is_locked = True
    await db_session.flush()

    response = await client.delete(room.general_posts_url(room.general, f"/post/{victim.id}"),
                                   headers=headers(room.setup.moderator))

    assert response.status_code == 204
    assert await count(db_session, Post, Post.id == victim.id) == 0


async def test_author_cannot_delete_own_post_in_locked_thread(client, db_session, room):
    own = await factories.make_post(db_session, room.general, room.setup.member, body="mine")
    room.general.is_locked = True
    await db_session.flush()

    response = await client.delete(room.general_posts_url(room.general, f"/post/{own.id}"),
                                   headers=headers(room.setup.member))

    assert response.status_code == 409


async def _prompt_notes(db_session, user):
    return [n.body for n in (await db_session.scalars(
        select(Notification).where(Notification.user_id == user.id, Notification.category == "discussion_prompt")
        .order_by(Notification.id)
    )).all()]


async def test_first_progress_announces_prompts_of_that_stage(client, db_session, room):
    await add_prompt(db_session, room.m1, room.setup.owner, "p1")
    await add_prompt(db_session, room.m2, room.setup.owner, "p2")

    await client.post(room.milestone_url(room.m1, "/progress/"), headers=headers(room.setup.member))

    assert await _prompt_notes(db_session, room.setup.member) == ["p1"]


async def test_moving_marker_announces_prompts_including_skipped_stages(client, db_session, room):
    await add_prompt(db_session, room.m2, room.setup.owner, "p2")
    await add_prompt(db_session, room.m3, room.setup.owner, "p3")
    progress = await set_progress(db_session, room, room.setup.member, room.m1)

    await client.put(room.milestone_url(room.m3, f"/progress/{progress.id}"), headers=headers(room.setup.member))

    assert await _prompt_notes(db_session, room.setup.member) == ["p2", "p3"]


async def test_prompts_are_never_announced_twice(client, db_session, room):
    await add_prompt(db_session, room.m1, room.setup.owner, "p1")
    await add_prompt(db_session, room.m2, room.setup.owner, "p2")
    created = (await client.post(room.milestone_url(room.m1, "/progress/"), headers=headers(room.setup.member))).json()
    member = headers(room.setup.member)

    await client.put(room.milestone_url(room.m2, f"/progress/{created['id']}"), headers=member)
    await client.put(room.milestone_url(room.m1, f"/progress/{created['id']}"), headers=member)  # back
    await client.put(room.milestone_url(room.m2, f"/progress/{created['id']}"), headers=member)  # forward again
    await client.put(room.milestone_url(room.m2, f"/progress/{created['id']}/finish"), headers=member)

    assert await _prompt_notes(db_session, room.setup.member) == ["p1", "p2"]


async def test_finishing_announces_remaining_prompts_of_the_book(client, db_session, room):
    await add_prompt(db_session, room.m3, room.setup.owner, "ending prompt")
    progress = await set_progress(db_session, room, room.setup.member, room.m1)

    await client.put(room.milestone_url(room.m1, f"/progress/{progress.id}/finish"), headers=headers(room.setup.member))

    assert await _prompt_notes(db_session, room.setup.member) == ["ending prompt"]
