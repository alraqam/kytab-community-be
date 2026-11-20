"""Profiles (FR-PRO-01/02/05), follows (FR-SOC-01), blocks, and the home feed (FR-SOC-02/06)."""

from datetime import datetime, timezone

import pytest
from sqlalchemy import func, select

from src.backend.clubs.club_membership.models.membership import ClubInvitation
from src.backend.identity.blocked_users.models.blocked_user import BlockedUser
from src.backend.identity.follow.models.follow import Follow, FollowRequest
from src.backend.identity.profile.models.profile import Profile
from src.backend.notifications.models.notification import Notification
from tests import factories

pytestmark = pytest.mark.integration

API = "/api/v1"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


def headers(user):
    return factories.auth_headers(user)


async def count(db_session, model, *where) -> int:
    return await db_session.scalar(select(func.count()).select_from(model).where(*where))


async def follow(db_session, follower, followed):
    db_session.add(Follow(follower_id=follower.id, followed_id=followed.id))
    await db_session.flush()


async def block(db_session, blocker, blocked):
    db_session.add(BlockedUser(blocker_id=blocker.id, blocked_id=blocked.id))
    await db_session.flush()


async def set_visibility(db_session, user, visibility):
    profile = await db_session.scalar(select(Profile).where(Profile.user_id == user.id))
    profile.visibility = visibility
    await db_session.flush()


# --------------------------------------------------------------------------- #
# Profile visibility (FR-PRO-02)
# --------------------------------------------------------------------------- #

@pytest.mark.parametrize("visibility", ["public", "followers_only", "private"])
async def test_owner_always_sees_own_profile_by_id(client, db_session, user, visibility):
    await set_visibility(db_session, user, visibility)

    response = await client.get(f"{API}/profile/{user.id}", headers=headers(user))

    assert response.status_code == 200
    assert response.json()["user_id"] == user.id


@pytest.mark.parametrize("visibility, follows, expected", [
    ("public", False, 200),
    ("followers_only", False, 403),
    ("followers_only", True, 200),
    ("private", True, 403),
])
async def test_profile_visibility_matrix(client, db_session, user, other_user, visibility, follows, expected):
    await set_visibility(db_session, other_user, visibility)
    if follows:
        await follow(db_session, user, other_user)

    response = await client.get(f"{API}/profile/{other_user.id}", headers=headers(user))

    assert response.status_code == expected


async def test_soft_deleted_account_profile_is_hidden(client, db_session, user, other_user):
    # FR-ACC-07: during the 30-day grace period the account is hidden.
    other_user.is_deleted = True
    other_user.deleted_at = datetime.now(timezone.utc)
    await db_session.flush()

    by_id = await client.get(f"{API}/profile/{other_user.id}", headers=headers(user))
    by_name = await client.get(f"{API}/profile/username/{other_user.username}", headers=headers(user))

    assert by_id.status_code == 404
    assert by_name.status_code == 404


@pytest.mark.parametrize("visibility", ["public", "followers_only", "private"])
async def test_names_are_visible_whatever_the_profile_visibility(client, db_session, user, other_user, visibility):
    await set_visibility(db_session, other_user, visibility)

    response = await client.get(f"{API}/profile/names", params={"ids": [other_user.id, user.id]})

    assert response.status_code == 200
    by_id = {row["user_id"]: row for row in response.json()}
    assert set(by_id) == {user.id, other_user.id}
    assert by_id[other_user.id]["username"] == other_user.username
    assert by_id[other_user.id]["fullname"]
    assert set(by_id[other_user.id]) == {"user_id", "username", "fullname", "avatar"}


async def test_names_skip_unknown_and_deleted_accounts(client, db_session, user, other_user):
    other_user.is_deleted = True
    other_user.deleted_at = datetime.now(timezone.utc)
    await db_session.flush()

    response = await client.get(f"{API}/profile/names", params={"ids": [user.id, other_user.id, 999999]}, headers=headers(user))

    assert [row["user_id"] for row in response.json()] == [user.id]


async def test_names_need_at_least_one_id(client):
    response = await client.get(f"{API}/profile/names")

    assert response.status_code == 422


async def test_profile_by_username_ignores_at_sign_and_case(client, user, other_user):
    response = await client.get(f"{API}/profile/username/@{other_user.username.upper()}", headers=headers(user))

    assert response.status_code == 200
    assert response.json()["user_id"] == other_user.id


async def _genres(db_session, *names):
    from src.backend.catalog.books.models.book import Genre
    for name in names:
        db_session.add(Genre(name=name, slug=name.lower()))
    await db_session.flush()


async def test_update_own_profile(client, db_session, user):
    await _genres(db_session, "Roman")
    response = await client.put(f"{API}/profile/{user.id}/profile", json={
        "fullname": "Yangi Ism", "bio": "Kitobxon", "favorite_genres": ["roman"], "links": ["https://example.com"],
    }, headers=headers(user))

    assert response.status_code in (200, 204), response.text
    profile = await db_session.scalar(select(Profile).where(Profile.user_id == user.id))
    await db_session.refresh(profile)
    assert (profile.fullname, profile.bio, profile.links) == ("Yangi Ism", "Kitobxon", ["https://example.com"])
    assert profile.favorite_genres == ["Roman"]


async def test_update_profile_with_only_changed_field(client, db_session, user):
    response = await client.put(f"{API}/profile/{user.id}/profile", json={"bio": "Faqat bio"}, headers=headers(user))

    assert response.status_code in (200, 204), response.text


async def test_profile_path_id_of_someone_else_never_edits_them(client, db_session, user, other_user):
    await client.put(f"{API}/profile/{other_user.id}/profile", json={
        "fullname": "Hacked", "bio": None, "favorite_genres": None, "links": None}, headers=headers(user))

    profile = await db_session.scalar(select(Profile).where(Profile.user_id == other_user.id))
    await db_session.refresh(profile)
    assert profile.fullname != "Hacked"


@pytest.mark.parametrize("links", [["javascript:alert(1)"], ["not a url"]])
async def test_profile_links_must_be_urls(client, user, links):
    response = await client.put(f"{API}/profile/{user.id}/profile", json={
        "fullname": None, "bio": None, "favorite_genres": None, "links": links}, headers=headers(user))

    assert response.status_code in (400, 422)


async def test_profile_links_and_genres_are_bounded(client, user):
    response = await client.put(f"{API}/profile/{user.id}/profile", json={
        "fullname": None, "bio": None, "favorite_genres": ["x"] * 500, "links": ["https://e.com/" + "a" * 5000],
    }, headers=headers(user))

    assert response.status_code == 422


async def test_avatar_upload(client, db_session, user, storage):
    response = await client.put(f"{API}/profile/{user.id}/avatar", files={"avatar": ("a.png", PNG, "image/png")},
                                headers=headers(user))

    assert response.status_code in (200, 204), response.text
    profile = await db_session.scalar(select(Profile).where(Profile.user_id == user.id))
    await db_session.refresh(profile)
    assert profile.avatar.startswith(f"avatars/{user.id}/")


# --------------------------------------------------------------------------- #
# Follows and follow requests (FR-SOC-01)
# --------------------------------------------------------------------------- #

async def test_follow_public_profile_follows_immediately(client, db_session, user, other_user):
    response = await client.post(f"{API}/follow/", json={"followed_id": other_user.id}, headers=headers(user))

    assert response.status_code in (200, 201), response.text
    assert response.json()["state"] == "following"
    assert await count(db_session, Follow, Follow.follower_id == user.id) == 1


@pytest.mark.parametrize("visibility", ["followers_only", "private"])
async def test_follow_non_public_profile_sends_request_and_notifies(client, db_session, user, other_user, visibility):
    await set_visibility(db_session, other_user, visibility)

    response = await client.post(f"{API}/follow/", json={"followed_id": other_user.id}, headers=headers(user))

    assert response.json()["state"] == "requested"
    assert await count(db_session, Follow) == 0
    assert await count(db_session, FollowRequest, FollowRequest.target_id == other_user.id) == 1
    assert await count(db_session, Notification, Notification.user_id == other_user.id) == 1


async def test_follow_twice_returns_409(client, db_session, user, other_user):
    await follow(db_session, user, other_user)

    response = await client.post(f"{API}/follow/", json={"followed_id": other_user.id}, headers=headers(user))

    assert response.status_code == 409


async def test_follow_yourself_rejected(client, db_session, user):
    response = await client.post(f"{API}/follow/", json={"followed_id": user.id}, headers=headers(user))

    assert 400 <= response.status_code < 500
    assert await count(db_session, Follow) == 0


async def test_follow_unknown_user_returns_404(client, user):
    response = await client.post(f"{API}/follow/", json={"followed_id": 999999}, headers=headers(user))

    assert response.status_code == 404


async def test_target_approves_request_and_follow_is_created(client, db_session, user, other_user):
    db_session.add(FollowRequest(requester_id=user.id, target_id=other_user.id))
    await db_session.flush()
    request_id = await db_session.scalar(select(FollowRequest.id))

    response = await client.put(f"{API}/follow/requests/{request_id}/approve", headers=headers(other_user))

    assert response.status_code in (200, 204)
    assert await count(db_session, Follow, Follow.follower_id == user.id, Follow.followed_id == other_user.id) == 1
    assert await count(db_session, FollowRequest) == 0


async def test_someone_else_cannot_approve_request(client, db_session, user, other_user, admin):
    db_session.add(FollowRequest(requester_id=user.id, target_id=other_user.id))
    await db_session.flush()
    request_id = await db_session.scalar(select(FollowRequest.id))

    response = await client.put(f"{API}/follow/requests/{request_id}/approve", headers=headers(admin))

    assert response.status_code == 404
    assert await count(db_session, Follow) == 0


async def test_requester_cancels_request(client, db_session, user, other_user):
    db_session.add(FollowRequest(requester_id=user.id, target_id=other_user.id))
    await db_session.flush()

    response = await client.delete(f"{API}/follow/request/{other_user.id}", headers=headers(user))

    assert response.status_code in (200, 204)
    assert await count(db_session, FollowRequest) == 0


async def test_unfollow_by_follower_or_followed_only(client, db_session, user, other_user, admin):
    await follow(db_session, user, other_user)
    follow_id = await db_session.scalar(select(Follow.id))

    stranger = await client.delete(f"{API}/follow/", params={"follow_id": follow_id}, headers=headers(admin))
    removed = await client.delete(f"{API}/follow/", params={"follow_id": follow_id}, headers=headers(other_user))

    assert stranger.status_code == 403
    assert removed.status_code in (200, 204)
    assert await count(db_session, Follow) == 0


async def test_followers_list_respects_profile_privacy(client, db_session, user, other_user, admin):
    await follow(db_session, admin, other_user)
    await set_visibility(db_session, other_user, "private")

    stranger = await client.get(f"{API}/follow/user/{other_user.id}/followers", headers=headers(user))
    own = await client.get(f"{API}/follow/followers", headers=headers(other_user))

    assert stranger.status_code == 403
    assert [f["follower_id"] for f in own.json()] == [admin.id]


# --------------------------------------------------------------------------- #
# Blocks (FR-PRO-05)
# --------------------------------------------------------------------------- #

async def test_blocked_user_cannot_follow_blocker(client, db_session, user, other_user):
    await block(db_session, other_user, user)

    response = await client.post(f"{API}/follow/", json={"followed_id": other_user.id}, headers=headers(user))

    assert response.status_code == 403
    assert await count(db_session, Follow) == 0


async def test_blocking_removes_follows_in_both_directions(client, db_session, user, other_user):
    await follow(db_session, user, other_user)
    await follow(db_session, other_user, user)

    response = await client.post(f"{API}/block/", json={"blocked_id": other_user.id}, headers=headers(user))

    assert response.status_code in (200, 201), response.text
    assert await count(db_session, Follow) == 0


async def test_blocking_removes_pending_follow_requests(client, db_session, user, other_user):
    db_session.add(FollowRequest(requester_id=other_user.id, target_id=user.id))
    await db_session.flush()

    await client.post(f"{API}/block/", json={"blocked_id": other_user.id}, headers=headers(user))

    assert await count(db_session, FollowRequest) == 0


async def test_block_twice_returns_409(client, db_session, user, other_user):
    await block(db_session, user, other_user)

    response = await client.post(f"{API}/block/", json={"blocked_id": other_user.id}, headers=headers(user))

    assert response.status_code == 409


async def test_block_yourself_rejected(client, db_session, user):
    response = await client.post(f"{API}/block/", json={"blocked_id": user.id}, headers=headers(user))

    assert 400 <= response.status_code < 500


async def test_only_blocker_can_unblock(client, db_session, user, other_user):
    await block(db_session, user, other_user)
    block_id = await db_session.scalar(select(BlockedUser.id))

    denied = await client.delete(f"{API}/block/", params={"block_id": block_id}, headers=headers(other_user))
    removed = await client.delete(f"{API}/block/", params={"block_id": block_id}, headers=headers(user))

    assert denied.status_code == 403
    assert removed.status_code in (200, 204)


async def test_blocked_user_mention_does_not_notify_blocker(client, db_session, club_setup):
    await block(db_session, club_setup.owner, club_setup.member)
    general = await factories.make_thread(db_session, club_setup.club, club_setup.owner, title="General")

    await client.post(f"{API}/clubs/{club_setup.club.id}/thread/{general.id}/post/",
                      json={"body": f"@{club_setup.owner.username} hey", "is_spoiler": False},
                      headers=headers(club_setup.member))

    assert await count(db_session, Notification, Notification.user_id == club_setup.owner.id,
                       Notification.category == "mention") == 0


async def test_blocked_user_cannot_invite_blocker_to_club(client, db_session, club_setup, other_user):
    await block(db_session, other_user, club_setup.member)

    response = await client.post(f"{API}/invitation/", json={"club_id": club_setup.club.id, "user_id": other_user.id},
                                 headers=headers(club_setup.member))

    assert response.status_code == 403
    assert await count(db_session, ClubInvitation) == 0


# --------------------------------------------------------------------------- #
# Home feed (FR-SOC-02/06, FR-CLB-21)
# --------------------------------------------------------------------------- #

async def _feed(client, user, **params):
    response = await client.get(f"{API}/feed/home", params=params, headers=headers(user))
    assert response.status_code == 200, response.text
    return response.json()["items"]


async def test_feed_shows_followed_users_reviews_and_club_joins(client, db_session, user, other_user):
    await follow(db_session, user, other_user)
    work = await factories.make_work(db_session)
    await factories.make_review(db_session, other_user, work)
    club = await factories.make_club(db_session, user, club_type="public")
    await factories.add_member(db_session, club, other_user)

    items = await _feed(client, user)

    assert sorted(i["type"] for i in items) == ["club", "review"]


async def test_feed_never_shows_secret_club_joins(client, db_session, user, other_user, admin):
    await follow(db_session, user, other_user)
    secret = await factories.make_club(db_session, admin, club_type="secret")
    await factories.add_member(db_session, secret, other_user)

    items = await _feed(client, user)

    assert [i for i in items if i.get("club_id") == secret.id] == []


async def test_feed_hides_activity_of_private_profiles(client, db_session, user, other_user):
    await follow(db_session, user, other_user)
    await factories.make_review(db_session, other_user, await factories.make_work(db_session))
    await set_visibility(db_session, other_user, "private")

    assert await _feed(client, user) == []


async def test_feed_hides_content_of_someone_i_blocked(client, db_session, user, other_user):
    # FR-PRO-05: each party's content is hidden from the other's feeds.
    await follow(db_session, user, other_user)
    await factories.make_review(db_session, other_user, await factories.make_work(db_session))
    await block(db_session, user, other_user)

    assert await _feed(client, user) == []


async def test_feed_hides_content_of_someone_who_blocked_me(client, db_session, user, other_user):
    await follow(db_session, user, other_user)
    await factories.make_review(db_session, other_user, await factories.make_work(db_session))
    await block(db_session, other_user, user)

    assert await _feed(client, user) == []


async def test_feed_page_size_capped(client, user):
    response = await client.get(f"{API}/feed/home", params={"size": 201}, headers=headers(user))

    assert response.status_code == 422


async def test_blocked_user_cannot_email_invite_blocker(client, db_session, club_setup, other_user, celery_calls):
    await block(db_session, other_user, club_setup.member)

    response = await client.post(f"{API}/invitation/email", json={"club_id": club_setup.club.id, "user_id": other_user.id},
                                 headers=headers(club_setup.member))

    assert response.status_code == 403
    assert celery_calls.named("send_club_invite_email") == []


async def test_blocker_can_still_invite_the_person_they_blocked(client, db_session, club_setup, other_user):
    # The rule protects the blocker; it does not stop the blocker from acting.
    await block(db_session, club_setup.member, other_user)

    response = await client.post(f"{API}/invitation/", json={"club_id": club_setup.club.id, "user_id": other_user.id},
                                 headers=headers(club_setup.member))

    assert response.status_code == 201


async def test_feed_still_shows_private_club_joins(client, db_session, user, other_user, admin):
    await follow(db_session, user, other_user)
    private = await factories.make_club(db_session, admin, club_type="private")
    await factories.add_member(db_session, private, other_user)

    items = await _feed(client, user)

    assert [i["club_id"] for i in items if i["type"] == "club"] == [private.id]


async def test_followers_list_of_soft_deleted_account_is_hidden(client, db_session, user, other_user):
    other_user.is_deleted = True
    other_user.deleted_at = datetime.now(timezone.utc)
    await db_session.flush()

    response = await client.get(f"{API}/follow/user/{other_user.id}/followers", headers=headers(user))

    assert response.status_code == 404


async def test_profile_fullname_cannot_be_emptied(client, user):
    response = await client.put(f"{API}/profile/{user.id}/profile", json={"fullname": ""}, headers=headers(user))

    assert response.status_code == 422


async def test_unblocking_does_not_restore_old_follows(client, db_session, user, other_user):
    await follow(db_session, user, other_user)
    await client.post(f"{API}/block/", json={"blocked_id": other_user.id}, headers=headers(user))
    block_id = await db_session.scalar(select(BlockedUser.id))

    await client.delete(f"{API}/block/", params={"block_id": block_id}, headers=headers(user))

    assert await count(db_session, Follow) == 0


# --------------------------------------------------------------------------- #
# Favorite genres come from the catalog
# --------------------------------------------------------------------------- #

async def _favorites(db_session, user):
    profile = await db_session.scalar(select(Profile).where(Profile.user_id == user.id)
                                      .execution_options(populate_existing=True))
    return profile.favorite_genres


async def test_favorite_genre_not_in_catalog_returns_400(client, db_session, user):
    await _genres(db_session, "Roman")

    response = await client.put(f"{API}/profile/{user.id}/profile", json={"favorite_genres": ["Roman", "Made up"]},
                                headers=headers(user))

    assert response.status_code == 400
    assert await _favorites(db_session, user) is None


async def test_favorite_genres_stored_in_catalog_spelling_without_duplicates(client, db_session, user):
    await _genres(db_session, "Roman", "She'riyat")

    response = await client.put(f"{API}/profile/{user.id}/profile",
                                json={"favorite_genres": [" she'riyat ", "ROMAN", "Roman"]}, headers=headers(user))

    assert response.status_code in (200, 204), response.text
    assert await _favorites(db_session, user) == ["She'riyat", "Roman"]


async def test_empty_favorite_genres_list_clears_them(client, db_session, user):
    await _genres(db_session, "Roman")
    await client.put(f"{API}/profile/{user.id}/profile", json={"favorite_genres": ["Roman"]}, headers=headers(user))

    await client.put(f"{API}/profile/{user.id}/profile", json={"favorite_genres": []}, headers=headers(user))

    assert await _favorites(db_session, user) == []
