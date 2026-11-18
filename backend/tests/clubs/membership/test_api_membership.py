"""Joining, leaving, member lists and role management (FR-CLB-02/03/06, Appendix A)."""

import pytest

from tests import factories
from tests.clubs.membership.conftest import (
    club_url,
    make_block,
    member_count,
    membership_of,
    notifications_for,
)

pytestmark = pytest.mark.integration


# --------------------------------------------------------------------------- #
# Join / leave
# --------------------------------------------------------------------------- #

async def test_join_public_club_creates_member_role(client, db_session, club_setup):
    outsider = club_setup.outsider

    response = await client.post(club_url(club_setup.club.id, "/membership/"), headers=factories.auth_headers(outsider))

    assert response.status_code == 201, response.text
    assert response.json()["role"] == "member"
    assert (await membership_of(db_session, club_setup.club.id, outsider.id)).role == "member"


@pytest.mark.parametrize("club_type", ["private", "secret"])
async def test_join_directly_non_public_club_rejected(client, db_session, club_type):
    setup = await factories.make_club_setup(db_session, club_type=club_type)

    response = await client.post(club_url(setup.club.id, "/membership/"), headers=factories.auth_headers(setup.outsider))

    assert response.status_code in (404, 409)
    assert await membership_of(db_session, setup.club.id, setup.outsider.id) is None


async def test_join_when_already_member_returns_409(client, club_setup):
    response = await client.post(club_url(club_setup.club.id, "/membership/"),
                                 headers=factories.auth_headers(club_setup.member))

    assert response.status_code == 409


async def test_join_when_banned_returns_409_and_creates_nothing(client, db_session, club_setup):
    await make_block(db_session, club_setup.club, club_setup.outsider)

    response = await client.post(club_url(club_setup.club.id, "/membership/"),
                                 headers=factories.auth_headers(club_setup.outsider))

    assert response.status_code == 409
    assert await membership_of(db_session, club_setup.club.id, club_setup.outsider.id) is None


async def test_join_when_member_cap_reached_returns_409(client, db_session, club_setup):
    club_setup.club.member_cap = 3  # owner + moderator + member already
    await db_session.flush()

    response = await client.post(club_url(club_setup.club.id, "/membership/"),
                                 headers=factories.auth_headers(club_setup.outsider))

    assert response.status_code == 409
    assert await member_count(db_session, club_setup.club.id) == 3


async def test_join_archived_public_club_rejected(client, db_session, club_setup):
    club_setup.club.is_archived = True
    await db_session.flush()

    response = await client.post(club_url(club_setup.club.id, "/membership/"),
                                 headers=factories.auth_headers(club_setup.outsider))

    assert response.status_code in (404, 409)
    assert await membership_of(db_session, club_setup.club.id, club_setup.outsider.id) is None


async def test_join_unknown_club_returns_404(client, auth_headers):
    response = await client.post(club_url(999999, "/membership/"), headers=auth_headers)

    assert response.status_code == 404


async def test_join_without_auth_returns_401(client, club_setup):
    response = await client.post(club_url(club_setup.club.id, "/membership/"))

    assert response.status_code == 401


async def test_member_leaves_club(client, db_session, club_setup):
    response = await client.delete(club_url(club_setup.club.id, "/membership/"),
                                   headers=factories.auth_headers(club_setup.member))

    assert response.status_code == 204
    assert await membership_of(db_session, club_setup.club.id, club_setup.member.id) is None


async def test_owner_cannot_leave_without_transferring(client, db_session, club_setup):
    response = await client.delete(club_url(club_setup.club.id, "/membership/"),
                                   headers=factories.auth_headers(club_setup.owner))

    assert response.status_code == 409
    assert (await membership_of(db_session, club_setup.club.id, club_setup.owner.id)).role == "club_owner"


async def test_leave_when_not_member_returns_403(client, club_setup):
    response = await client.delete(club_url(club_setup.club.id, "/membership/"),
                                   headers=factories.auth_headers(club_setup.outsider))

    assert response.status_code == 403


# --------------------------------------------------------------------------- #
# Member lists (FR-CLB-21: secret membership is not discoverable)
# --------------------------------------------------------------------------- #

async def test_members_list_for_member_shows_all_roles(client, club_setup):
    response = await client.get(club_url(club_setup.club.id, "/membership/members"),
                                headers=factories.auth_headers(club_setup.member))

    assert response.status_code == 200
    assert sorted(m["role"] for m in response.json()) == ["club_moderator", "club_owner", "member"]


@pytest.mark.parametrize("club_type, expected", [("public", 403), ("private", 404), ("secret", 404)])
async def test_members_list_for_outsider_is_denied(client, db_session, club_type, expected):
    setup = await factories.make_club_setup(db_session, club_type=club_type)

    response = await client.get(club_url(setup.club.id, "/membership/members"),
                                headers=factories.auth_headers(setup.outsider))

    assert response.status_code == expected


async def test_owner_moderator_list_of_secret_club_hidden_from_outsider(client, secret_setup):
    response = await client.get(club_url(secret_setup.club.id, "/membership/owner-moderator"),
                                headers=factories.auth_headers(secret_setup.outsider))

    assert response.status_code == 404


async def test_own_memberships_include_secret_clubs(client, secret_setup):
    response = await client.get("/api/v1/membership/", headers=factories.auth_headers(secret_setup.member))

    assert response.status_code == 200
    assert [m["club_id"] for m in response.json()] == [secret_setup.club.id]


async def test_other_users_memberships_hide_secret_clubs(client, db_session, secret_setup, user):
    public = await factories.make_club(db_session, user)
    await factories.add_member(db_session, public, secret_setup.member)

    response = await client.get(f"/api/v1/membership/user/{secret_setup.member.id}",
                                headers=factories.auth_headers(user))

    assert response.status_code == 200
    assert [m["club_id"] for m in response.json()] == [public.id]


# --------------------------------------------------------------------------- #
# Remove (kick) members — Appendix A: owner and moderators
# --------------------------------------------------------------------------- #

async def _kick(client, club_id, actor, target):
    return await client.request("DELETE", club_url(club_id, "/membership/kick"),
                                json={"member_id": target.id}, headers=factories.auth_headers(actor))


async def test_owner_kicks_member_and_member_is_notified(client, db_session, club_setup):
    response = await _kick(client, club_setup.club.id, club_setup.owner, club_setup.member)

    assert response.status_code == 204
    assert await membership_of(db_session, club_setup.club.id, club_setup.member.id) is None
    titles = [n.title for n in await notifications_for(db_session, club_setup.member.id)]
    assert any("removed" in t for t in titles)


async def test_owner_kicks_moderator(client, db_session, club_setup):
    response = await _kick(client, club_setup.club.id, club_setup.owner, club_setup.moderator)

    assert response.status_code == 204
    assert await membership_of(db_session, club_setup.club.id, club_setup.moderator.id) is None


async def test_moderator_kicks_plain_member(client, db_session, club_setup):
    # FR-CLB-06 / Appendix A: moderators may remove members.
    response = await _kick(client, club_setup.club.id, club_setup.moderator, club_setup.member)

    assert response.status_code == 204
    assert await membership_of(db_session, club_setup.club.id, club_setup.member.id) is None


async def test_moderator_cannot_kick_another_moderator(client, db_session, club_setup):
    other_mod = await factories.make_user(db_session)
    await factories.add_member(db_session, club_setup.club, other_mod, role="club_moderator")

    response = await _kick(client, club_setup.club.id, club_setup.moderator, other_mod)

    assert response.status_code in (403, 409)
    assert await membership_of(db_session, club_setup.club.id, other_mod.id) is not None


async def test_nobody_can_kick_owner(client, db_session, club_setup):
    response = await _kick(client, club_setup.club.id, club_setup.owner, club_setup.owner)

    assert response.status_code == 409
    assert await membership_of(db_session, club_setup.club.id, club_setup.owner.id) is not None


@pytest.mark.parametrize("actor_name", ["member", "outsider"])
async def test_member_or_outsider_cannot_kick(client, db_session, club_setup, actor_name):
    victim = await factories.make_user(db_session)
    await factories.add_member(db_session, club_setup.club, victim)

    response = await _kick(client, club_setup.club.id, getattr(club_setup, actor_name), victim)

    assert response.status_code == 403
    assert await membership_of(db_session, club_setup.club.id, victim.id) is not None


async def test_kick_non_member_returns_403(client, club_setup):
    response = await _kick(client, club_setup.club.id, club_setup.owner, club_setup.outsider)

    assert response.status_code == 403


# --------------------------------------------------------------------------- #
# Moderator role — owner only
# --------------------------------------------------------------------------- #

async def test_owner_promotes_member_to_moderator(client, db_session, club_setup):
    response = await client.put(club_url(club_setup.club.id, "/membership/assign-moderator"),
                                json={"user_id": club_setup.member.id}, headers=factories.auth_headers(club_setup.owner))

    assert response.status_code in (200, 204)
    assert (await membership_of(db_session, club_setup.club.id, club_setup.member.id)).role == "club_moderator"


async def test_moderator_cannot_promote(client, db_session, club_setup):
    response = await client.put(club_url(club_setup.club.id, "/membership/assign-moderator"),
                                json={"user_id": club_setup.member.id},
                                headers=factories.auth_headers(club_setup.moderator))

    assert response.status_code == 403
    assert (await membership_of(db_session, club_setup.club.id, club_setup.member.id)).role == "member"


async def test_promote_non_member_returns_403(client, club_setup):
    response = await client.put(club_url(club_setup.club.id, "/membership/assign-moderator"),
                                json={"user_id": club_setup.outsider.id}, headers=factories.auth_headers(club_setup.owner))

    assert response.status_code == 403


async def test_owner_demotes_moderator(client, db_session, club_setup):
    response = await client.put(club_url(club_setup.club.id, "/membership/remove-moderator"),
                                json={"user_id": club_setup.moderator.id},
                                headers=factories.auth_headers(club_setup.owner))

    assert response.status_code in (200, 204)
    assert (await membership_of(db_session, club_setup.club.id, club_setup.moderator.id)).role == "member"


async def test_demote_plain_member_returns_409(client, club_setup):
    response = await client.put(club_url(club_setup.club.id, "/membership/remove-moderator"),
                                json={"user_id": club_setup.member.id}, headers=factories.auth_headers(club_setup.owner))

    assert response.status_code == 409


@pytest.mark.parametrize("club_type", ["public", "private"])
async def test_owner_moderator_list_of_listed_club_visible_to_signed_in_user(client, db_session, club_type):
    setup = await factories.make_club_setup(db_session, club_type=club_type)

    response = await client.get(club_url(setup.club.id, "/membership/owner-moderator"),
                                headers=factories.auth_headers(setup.outsider))

    assert response.status_code == 200
    assert sorted(m["role"] for m in response.json()) == ["club_moderator", "club_owner"]


async def test_owner_moderator_list_of_secret_club_visible_to_member(client, secret_setup):
    response = await client.get(club_url(secret_setup.club.id, "/membership/owner-moderator"),
                                headers=factories.auth_headers(secret_setup.member))

    assert response.status_code == 200


async def test_moderator_kick_of_moderator_is_409_and_kick_of_owner_is_409(client, db_session, club_setup):
    other_mod = await factories.make_user(db_session)
    await factories.add_member(db_session, club_setup.club, other_mod, role="club_moderator")

    mod_vs_mod = await _kick(client, club_setup.club.id, club_setup.moderator, other_mod)
    mod_vs_owner = await _kick(client, club_setup.club.id, club_setup.moderator, club_setup.owner)

    assert mod_vs_mod.status_code == 409
    assert mod_vs_owner.status_code == 409
