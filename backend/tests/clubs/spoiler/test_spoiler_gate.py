"""FR-CLB-13 spoiler gate, the "Yakuniy" thread, reveal, and FR-CLB-16 prompts.

Rule: post bodies of a stage beyond the viewer's progress are withheld (titles stay visible).
"""

import pytest

from tests import factories
from tests.clubs.spoiler.conftest import add_prompt, bodies, make_room, set_progress

pytestmark = pytest.mark.integration


def headers(user):
    return factories.auth_headers(user)


# --------------------------------------------------------------------------- #
# Gate by progress
# --------------------------------------------------------------------------- #

async def test_reached_stage_shows_bodies(client, db_session, room):
    member = room.setup.member
    await set_progress(db_session, room, member, room.m1)

    response = await client.get(room.thread_posts_url(room.t1), headers=headers(member))

    assert response.status_code == 200
    assert bodies(response) == ["stage one secret"]


async def test_unreached_stage_withholds_bodies_but_keeps_titles(client, db_session, room):
    member = room.setup.member
    await set_progress(db_session, room, member, room.m1)
    room.p2.title = "My theory"
    await db_session.flush()

    response = await client.get(room.thread_posts_url(room.t2), headers=headers(member))

    assert response.status_code == 200
    post, = response.json()
    assert "body" not in post or post["body"] is None
    assert post["title"] == "My theory"


async def test_later_progress_unlocks_earlier_stages(client, db_session, room):
    member = room.setup.member
    await set_progress(db_session, room, member, room.m2)

    stage1 = await client.get(room.thread_posts_url(room.t1), headers=headers(member))
    stage2 = await client.get(room.thread_posts_url(room.t2), headers=headers(member))

    assert bodies(stage1) == ["stage one secret"]
    assert bodies(stage2) == ["stage two secret"]


async def test_member_without_progress_sees_gated_list_not_error(client, room):
    # A member who has not started yet must still see the stage's posts, all gated.
    response = await client.get(room.thread_posts_url(room.t1), headers=headers(room.setup.member))

    assert response.status_code == 200
    assert bodies(response) == [None]


async def test_gate_is_per_reader(client, db_session, room):
    await set_progress(db_session, room, room.setup.member, room.m2)
    await set_progress(db_session, room, room.setup.moderator, room.m1)

    ahead = await client.get(room.thread_posts_url(room.t2), headers=headers(room.setup.member))
    behind = await client.get(room.thread_posts_url(room.t2), headers=headers(room.setup.moderator))

    assert bodies(ahead) == ["stage two secret"]
    assert bodies(behind) == [None]


# --------------------------------------------------------------------------- #
# "Yakuniy" (final) thread: finished readers only
# --------------------------------------------------------------------------- #

async def test_final_thread_gated_until_book_finished(client, db_session, room):
    member = room.setup.member
    await set_progress(db_session, room, member, room.m3)  # at the last stage, not finished

    response = await client.get(room.thread_posts_url(room.final), headers=headers(member))

    assert bodies(response) == [None]


async def test_final_thread_open_after_finishing(client, db_session, room):
    member = room.setup.member
    await set_progress(db_session, room, member, room.m3, finished=True)

    response = await client.get(room.thread_posts_url(room.final), headers=headers(member))

    assert bodies(response) == ["the ending"]


async def test_finished_reader_sees_every_stage(client, db_session, room):
    member = room.setup.member
    await set_progress(db_session, room, member, room.m1, finished=True)

    for thread, body in [(room.t1, "stage one secret"), (room.t2, "stage two secret"), (room.final, "the ending")]:
        response = await client.get(room.thread_posts_url(thread), headers=headers(member))
        assert bodies(response) == [body]


# --------------------------------------------------------------------------- #
# Gate cannot be bypassed through other URLs
# --------------------------------------------------------------------------- #

async def test_milestone_thread_posts_via_general_endpoint_stay_gated(client, db_session, room):
    member = room.setup.member
    await set_progress(db_session, room, member, room.m1)

    response = await client.get(room.general_posts_url(room.t2), headers=headers(member))

    assert response.status_code == 404


async def test_milestone_thread_post_reveal_via_general_endpoint_not_allowed_for_final(client, db_session, room):
    member = room.setup.member
    await set_progress(db_session, room, member, room.m1)

    response = await client.get(room.general_posts_url(room.final, f"/post/{room.p_final.id}"), headers=headers(member))

    assert response.status_code in (403, 404, 405)


async def test_thread_through_other_milestone_url_returns_404(client, db_session, room):
    member = room.setup.member
    await set_progress(db_session, room, member, room.m1)

    response = await client.get(room.milestone_url(room.m1, f"/thread/{room.t2.id}/post/"), headers=headers(member))

    assert response.status_code == 404


async def test_session_of_other_club_through_my_club_url_returns_404(client, db_session, room):
    other = await make_room(db_session)
    member = room.setup.member

    url = f"/api/v1/clubs/{room.club.id}/sessions/{other.reading.id}/milestone/{other.m1.id}/thread/{other.t1.id}/post/"
    response = await client.get(url, headers=headers(member))

    assert response.status_code == 404


@pytest.mark.parametrize("club_type, expected", [("public", 403), ("private", 404), ("secret", 404)])
async def test_outsider_cannot_read_stage_posts(client, db_session, club_type, expected):
    room = await make_room(db_session, club_type=club_type)

    response = await client.get(room.thread_posts_url(room.t1), headers=headers(room.setup.outsider))

    assert response.status_code == expected


# --------------------------------------------------------------------------- #
# Platform staff
# --------------------------------------------------------------------------- #

async def test_admin_who_is_not_member_sees_bodies_for_moderation(client, admin, room):
    response = await client.get(room.thread_posts_url(room.t2), headers=headers(admin))

    assert response.status_code == 200
    assert bodies(response) == ["stage two secret"]


async def test_admin_who_is_member_keeps_spoiler_protection(client, db_session, admin, room):
    await factories.add_member(db_session, room.club, admin)
    await set_progress(db_session, room, admin, room.m1)

    response = await client.get(room.thread_posts_url(room.t2), headers=headers(admin))

    assert bodies(response) == [None]


async def test_unassigned_platform_moderator_cannot_read_private_club(client, db_session, platform_moderator):
    room = await make_room(db_session, club_type="private")

    response = await client.get(room.thread_posts_url(room.t1), headers=headers(platform_moderator))

    assert response.status_code == 404


# --------------------------------------------------------------------------- #
# Reveal (explicit per-item action; does not move progress)
# --------------------------------------------------------------------------- #

async def test_reveal_returns_gated_body_without_changing_progress(client, db_session, room):
    member = room.setup.member
    progress = await set_progress(db_session, room, member, room.m1)

    response = await client.get(room.thread_posts_url(room.t2, f"/post/{room.p2.id}/reveal"), headers=headers(member))

    assert response.status_code == 200
    assert response.json()["body"] == "stage two secret"
    await db_session.refresh(progress)
    assert progress.milestone_id == room.m1.id and progress.is_finished is False


async def test_reveal_of_final_thread_post_denied_until_finished(client, db_session, room):
    # CLAUDE.md: a "Yakuniy" thread opens only to members who finished the book.
    member = room.setup.member
    await set_progress(db_session, room, member, room.m3)

    response = await client.get(room.thread_posts_url(room.final, f"/post/{room.p_final.id}/reveal"),
                                headers=headers(member))

    assert response.status_code == 403


async def test_reveal_post_of_another_thread_returns_404(client, db_session, room):
    member = room.setup.member

    response = await client.get(room.thread_posts_url(room.t1, f"/post/{room.p2.id}/reveal"), headers=headers(member))

    assert response.status_code == 404


async def test_outsider_cannot_reveal(client, room):
    response = await client.get(room.thread_posts_url(room.t1, f"/post/{room.p1.id}/reveal"),
                                headers=headers(room.setup.outsider))

    assert response.status_code == 403


# --------------------------------------------------------------------------- #
# General threads (FR-CLB-14: never gated)
# --------------------------------------------------------------------------- #

async def test_general_thread_bodies_visible_without_progress(client, room):
    response = await client.get(room.general_posts_url(room.general), headers=headers(room.setup.member))

    assert response.status_code == 200
    assert bodies(response) == ["hello all"]


# --------------------------------------------------------------------------- #
# Discussion prompts (FR-CLB-16: surfaced upon reaching the stage)
# --------------------------------------------------------------------------- #

async def test_prompts_of_reached_stage_are_listed(client, db_session, room):
    member = room.setup.member
    await set_progress(db_session, room, member, room.m1)
    await add_prompt(db_session, room.m1, room.setup.owner, "What do you think of chapter 1?")

    response = await client.get(room.milestone_url(room.m1, "/prompt/"), headers=headers(member))

    assert [p["text"] for p in response.json()] == ["What do you think of chapter 1?"]


async def test_prompts_of_unreached_stage_are_not_revealed(client, db_session, room):
    member = room.setup.member
    await set_progress(db_session, room, member, room.m1)
    await add_prompt(db_session, room.m2, room.setup.owner, "Why did the hero die?")

    response = await client.get(room.milestone_url(room.m2, "/prompt/"), headers=headers(member))

    assert response.status_code == 200
    assert response.json() == []


async def test_moderator_manages_prompts_member_cannot(client, db_session, room):
    created = await client.post(room.milestone_url(room.m1, "/prompt/"), json={"text": "Discuss!"},
                                headers=headers(room.setup.moderator))
    denied = await client.post(room.milestone_url(room.m1, "/prompt/"), json={"text": "Nope"},
                               headers=headers(room.setup.member))

    assert created.status_code == 201
    assert denied.status_code == 403


async def test_milestone_thread_details_readable_by_id_through_club_route(client, room):
    # The thread page opens any thread by id; titles are not gated (only post bodies are).
    response = await client.get(room.general_posts_url(room.t2, ""), headers=headers(room.setup.member))

    assert response.status_code == 200
    assert response.json()["title"] == "Stage 2 talk" and "body" not in response.json()


@pytest.mark.parametrize("path", ["/post/", "/lock"])
async def test_milestone_thread_not_reachable_through_general_routes(client, db_session, room, path):
    method = client.put if path == "/lock" else client.get

    response = await method(room.general_posts_url(room.t1, path), headers=headers(room.setup.owner))

    assert response.status_code == 404


async def test_reveal_of_final_thread_post_after_finishing(client, db_session, room):
    member = room.setup.member
    await set_progress(db_session, room, member, room.m3, finished=True)

    response = await client.get(room.thread_posts_url(room.final, f"/post/{room.p_final.id}/reveal"),
                                headers=headers(member))

    assert response.status_code == 200
    assert response.json()["body"] == "the ending"


async def test_non_member_admin_reveals_final_thread_post(client, admin, room):
    response = await client.get(room.thread_posts_url(room.final, f"/post/{room.p_final.id}/reveal"),
                                headers=headers(admin))

    assert response.status_code == 200


async def test_moderator_sees_prompts_of_unreached_stage(client, db_session, room):
    await add_prompt(db_session, room.m3, room.setup.owner, "Ending prompt")

    response = await client.get(room.milestone_url(room.m3, "/prompt/"), headers=headers(room.setup.moderator))

    assert [p["text"] for p in response.json()] == ["Ending prompt"]


async def test_member_without_progress_sees_no_prompts(client, db_session, room):
    await add_prompt(db_session, room.m1, room.setup.owner, "First prompt")

    response = await client.get(room.milestone_url(room.m1, "/prompt/"), headers=headers(room.setup.member))

    assert response.json() == []
