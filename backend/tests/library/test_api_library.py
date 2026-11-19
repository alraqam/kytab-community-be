"""Shelves (FR-SHF), reading progress, reviews (FR-REV), and reading goals (FR-PRO-04).

Every object access is authorized per request (NFR-SEC-03): other users' private shelves,
periods and logs must not be readable or writable by changing ids in the URL.
"""

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import func, select

from src.backend.identity.profile.models.profile import Profile
from src.backend.library.progress.models.progress import ProgressLog, ReadingPeriod
from src.backend.library.reading_goals.models.reading_goal import ReadingGoal
from src.backend.library.reviews.models.review import Review, ReviewComment, ReviewLike
from src.backend.library.shelf.models.shelf import Shelf, ShelfItem
from tests import factories

pytestmark = pytest.mark.integration

API = "/api/v1"


def headers(user):
    return factories.auth_headers(user)


async def count(db_session, model, *where) -> int:
    return await db_session.scalar(select(func.count()).select_from(model).where(*where))


async def shelf_of(db_session, user, name="read") -> Shelf:
    return await db_session.scalar(select(Shelf).where(Shelf.user_id == user.id, Shelf.name == name))


async def add_item(db_session, shelf, work=None) -> ShelfItem:
    work = work or await factories.make_work(db_session)
    item = ShelfItem(shelf_id=shelf.id, work_id=work.id)
    db_session.add(item)
    await db_session.flush()
    return item


async def make_period(db_session, item, *, finished=False) -> ReadingPeriod:
    period = ReadingPeriod(shelf_item_id=item.id, started_at=datetime.now() - timedelta(days=3),
                           finished_at=datetime.now() if finished else None)
    db_session.add(period)
    await db_session.flush()
    return period


async def set_shelf_visibility(db_session, shelf, visibility):
    shelf.visibility = visibility
    await db_session.flush()


async def set_profile_visibility(db_session, user, visibility):
    profile = await db_session.scalar(select(Profile).where(Profile.user_id == user.id))
    profile.visibility = visibility
    await db_session.flush()


def item_url(shelf, path=""):
    return f"{API}/shelf/{shelf.id}/item{path}"


def period_url(shelf, item, path=""):
    return f"{API}/shelf/{shelf.id}/item/{item.id}/period{path}"


# --------------------------------------------------------------------------- #
# Shelves
# --------------------------------------------------------------------------- #

async def test_new_user_has_four_status_shelves(client, user):
    response = await client.get(f"{API}/shelf/my", headers=headers(user))

    assert sorted(s["name"] for s in response.json()) == ["currently_reading", "did_not_finish", "read", "want_to_read"]


async def test_create_rename_delete_custom_shelf(client, db_session, user):
    created = await client.post(f"{API}/shelf/", json={"name": "Sevimlilar"}, headers=headers(user))
    shelf_id = created.json()["id"]
    renamed = await client.put(f"{API}/shelf/{shelf_id}", json={"name": "Eng sevimli"}, headers=headers(user))
    deleted = await client.delete(f"{API}/shelf/{shelf_id}", headers=headers(user))

    assert created.status_code == 201, created.text
    assert renamed.status_code in (200, 204) and deleted.status_code in (200, 204)
    assert await count(db_session, Shelf, Shelf.id == shelf_id) == 0


async def test_default_shelf_cannot_be_renamed_or_deleted(client, db_session, user):
    read = await shelf_of(db_session, user)

    renamed = await client.put(f"{API}/shelf/{read.id}", json={"name": "x"}, headers=headers(user))
    deleted = await client.delete(f"{API}/shelf/{read.id}", headers=headers(user))

    assert renamed.status_code in (400, 409) and deleted.status_code in (400, 409)


async def test_duplicate_shelf_name_returns_409(client, user):
    response = await client.post(f"{API}/shelf/", json={"name": "read"}, headers=headers(user))

    assert response.status_code == 409


@pytest.mark.parametrize("name", ["", "   ", "x" * 101])
async def test_invalid_shelf_name_returns_422(client, user, name):
    response = await client.post(f"{API}/shelf/", json={"name": name}, headers=headers(user))

    assert response.status_code == 422


async def test_cannot_change_someone_elses_shelf(client, db_session, user, other_user):
    created = (await client.post(f"{API}/shelf/", json={"name": "Mine"}, headers=headers(other_user))).json()

    renamed = await client.put(f"{API}/shelf/{created['id']}", json={"name": "Hijacked"}, headers=headers(user))
    hidden = await client.put(f"{API}/shelf/{created['id']}/visibility", json={"visibility": "public"},
                              headers=headers(user))

    assert renamed.status_code == 403 and hidden.status_code == 403


@pytest.mark.parametrize("shelf_visibility, follows, visible", [
    ("public", False, True),
    ("followers_only", False, False),
    ("followers_only", True, True),
    ("private", True, False),
])
async def test_user_shelves_list_respects_shelf_visibility(client, db_session, user, other_user,
                                                           shelf_visibility, follows, visible):
    from src.backend.identity.follow.models.follow import Follow
    read = await shelf_of(db_session, other_user)
    await set_shelf_visibility(db_session, read, shelf_visibility)
    if follows:
        db_session.add(Follow(follower_id=user.id, followed_id=other_user.id))
        await db_session.flush()

    response = await client.get(f"{API}/shelf/user/{other_user.id}", headers=headers(user))

    assert (read.id in [s["id"] for s in response.json()]) is visible


async def test_shelves_of_private_profile_are_hidden(client, db_session, user, other_user):
    # FR-PRO-03: shelves are shown subject to profile visibility AND per-shelf privacy.
    await set_profile_visibility(db_session, other_user, "private")

    response = await client.get(f"{API}/shelf/user/{other_user.id}", headers=headers(user))

    assert response.status_code == 403


async def test_private_shelf_by_id_is_not_readable_by_others(client, db_session, user, other_user):
    read = await shelf_of(db_session, other_user)
    await set_shelf_visibility(db_session, read, "private")

    response = await client.get(f"{API}/shelf/{read.id}", headers=headers(user))

    assert response.status_code in (403, 404)


# --------------------------------------------------------------------------- #
# Shelf items (exclusive status)
# --------------------------------------------------------------------------- #

async def test_add_work_to_status_shelf(client, db_session, user):
    shelf = await shelf_of(db_session, user, "want_to_read")
    work = await factories.make_work(db_session)

    response = await client.post(item_url(shelf, "/"), json={"work_id": work.id}, headers=headers(user))

    assert response.status_code == 201, response.text


async def test_work_has_one_status_at_a_time(client, db_session, user):
    work = await factories.make_work(db_session)
    await add_item(db_session, await shelf_of(db_session, user, "want_to_read"), work)
    read = await shelf_of(db_session, user, "read")

    response = await client.post(item_url(read, "/"), json={"work_id": work.id}, headers=headers(user))

    assert response.status_code == 409


async def test_move_between_status_shelves(client, db_session, user):
    want = await shelf_of(db_session, user, "want_to_read")
    read = await shelf_of(db_session, user, "read")
    item = await add_item(db_session, want)

    response = await client.put(item_url(want, f"/{item.id}/move"), json={"shelf_id": read.id}, headers=headers(user))

    assert response.status_code == 200, response.text
    assert response.json()["shelf_id"] == read.id


async def test_cannot_add_to_someone_elses_shelf(client, db_session, user, other_user):
    their_shelf = await shelf_of(db_session, other_user, "want_to_read")
    work = await factories.make_work(db_session)

    response = await client.post(item_url(their_shelf, "/"), json={"work_id": work.id}, headers=headers(user))

    assert response.status_code == 403
    assert await count(db_session, ShelfItem, ShelfItem.shelf_id == their_shelf.id) == 0


async def test_cannot_move_into_someone_elses_shelf(client, db_session, user, other_user):
    mine = await shelf_of(db_session, user, "want_to_read")
    item = await add_item(db_session, mine)
    theirs = await shelf_of(db_session, other_user, "read")

    response = await client.put(item_url(mine, f"/{item.id}/move"), json={"shelf_id": theirs.id}, headers=headers(user))

    assert response.status_code == 403


async def test_private_shelf_items_not_readable_through_my_user_id(client, db_session, user, other_user):
    # The shelf in the URL belongs to someone else; passing my own id as user_id must not unlock it.
    theirs = await shelf_of(db_session, other_user)
    await add_item(db_session, theirs)
    await set_shelf_visibility(db_session, theirs, "private")

    response = await client.get(item_url(theirs, f"/user/{user.id}"), headers=headers(user))

    assert response.status_code in (403, 404)


async def test_private_shelf_item_by_id_not_readable(client, db_session, user, other_user):
    theirs = await shelf_of(db_session, other_user)
    item = await add_item(db_session, theirs)
    await set_shelf_visibility(db_session, theirs, "private")

    response = await client.get(item_url(theirs, f"/{item.id}"), headers=headers(user))

    assert response.status_code in (403, 404)


async def test_shelf_item_through_another_shelf_url_returns_404(client, db_session, user):
    read = await shelf_of(db_session, user, "read")
    want = await shelf_of(db_session, user, "want_to_read")
    item = await add_item(db_session, read)

    response = await client.delete(item_url(want, f"/{item.id}"), headers=headers(user))

    assert response.status_code == 404


# --------------------------------------------------------------------------- #
# Reading periods and progress logs
# --------------------------------------------------------------------------- #

async def test_starting_a_period_moves_book_to_currently_reading(client, db_session, user):
    want = await shelf_of(db_session, user, "want_to_read")
    item = await add_item(db_session, want)
    item_id = item.id

    response = await client.post(period_url(want, item, "/"), headers=headers(user))

    assert response.status_code == 201, response.text
    moved = await db_session.scalar(select(ShelfItem).where(ShelfItem.id == item_id).execution_options(populate_existing=True))
    assert moved.shelf_id == (await shelf_of(db_session, user, "currently_reading")).id


async def test_second_active_period_for_same_book_returns_409(client, db_session, user):
    shelf = await shelf_of(db_session, user, "currently_reading")
    item = await add_item(db_session, shelf)
    await make_period(db_session, item)

    response = await client.post(period_url(shelf, item, "/"), headers=headers(user))

    assert response.status_code == 409


async def test_finishing_moves_book_to_read(client, db_session, user):
    shelf = await shelf_of(db_session, user, "currently_reading")
    item = await add_item(db_session, shelf)
    period = await make_period(db_session, item)

    response = await client.put(period_url(shelf, item, f"/{period.id}"), headers=headers(user))

    assert response.status_code in (200, 204)
    await db_session.refresh(period)
    assert period.finished_at is not None


async def test_cannot_start_period_on_someone_elses_book(client, db_session, user, other_user):
    theirs = await shelf_of(db_session, other_user, "want_to_read")
    item = await add_item(db_session, theirs)

    response = await client.post(period_url(theirs, item, "/"), headers=headers(user))

    assert response.status_code == 403
    assert await count(db_session, ReadingPeriod) == 0


async def test_log_progress_in_own_period(client, db_session, user):
    shelf = await shelf_of(db_session, user, "currently_reading")
    item = await add_item(db_session, shelf)
    period = await make_period(db_session, item)

    response = await client.post(period_url(shelf, item, f"/{period.id}/progress/"), json={"pages": 25, "note": "zo'r"},
                                 headers=headers(user))

    assert response.status_code == 201, response.text
    assert response.json()["pages_read"] == 25


async def test_logging_twice_a_day_updates_todays_log(client, db_session, user):
    shelf = await shelf_of(db_session, user, "currently_reading")
    item = await add_item(db_session, shelf)
    period = await make_period(db_session, item)
    url = period_url(shelf, item, f"/{period.id}/progress/")

    await client.post(url, json={"pages": 10, "note": None}, headers=headers(user))
    await client.post(url, json={"pages": 30, "note": None}, headers=headers(user))

    assert await count(db_session, ProgressLog, ProgressLog.period_id == period.id) == 1


async def test_cannot_log_progress_in_someone_elses_period(client, db_session, user, other_user):
    theirs = await shelf_of(db_session, other_user, "currently_reading")
    item = await add_item(db_session, theirs)
    period = await make_period(db_session, item)

    response = await client.post(period_url(theirs, item, f"/{period.id}/progress/"), json={"pages": 5, "note": "x"},
                                 headers=headers(user))

    assert response.status_code == 403
    assert await count(db_session, ProgressLog) == 0


async def test_periods_of_private_shelf_item_not_readable(client, db_session, user, other_user):
    theirs = await shelf_of(db_session, other_user)
    item = await add_item(db_session, theirs)
    await make_period(db_session, item, finished=True)
    await set_shelf_visibility(db_session, theirs, "private")

    response = await client.get(period_url(theirs, item, "/"), headers=headers(user))

    assert response.status_code in (403, 404)


async def test_progress_log_of_private_shelf_not_readable(client, db_session, user, other_user):
    theirs = await shelf_of(db_session, other_user, "currently_reading")
    item = await add_item(db_session, theirs)
    period = await make_period(db_session, item)
    log = ProgressLog(user_id=other_user.id, period_id=period.id, pages_read=40, log_date=datetime.now().date(),
                      note="private thoughts")
    db_session.add(log)
    await db_session.flush()
    await set_shelf_visibility(db_session, theirs, "private")

    response = await client.get(period_url(theirs, item, f"/{period.id}/progress/{log.id}"), headers=headers(user))

    assert response.status_code in (403, 404)


async def test_public_shelf_does_not_expose_periods_of_books_on_private_shelves(client, db_session, user, other_user):
    public = await shelf_of(db_session, other_user, "want_to_read")
    private = await shelf_of(db_session, other_user, "read")
    await set_shelf_visibility(db_session, private, "private")
    hidden_item = await add_item(db_session, private)
    await make_period(db_session, hidden_item, finished=True)
    public_item = await add_item(db_session, public)

    response = await client.get(period_url(public, public_item, f"/user/{other_user.id}"), headers=headers(user))

    assert response.status_code == 200
    assert hidden_item.id not in [p["shelf_item_id"] for p in response.json()]


# --------------------------------------------------------------------------- #
# Reviews, comments, likes
# --------------------------------------------------------------------------- #

def reviews_url(work, path=""):
    return f"{API}/works/{work.id}/reviews{path}"


async def test_book_reviews_are_open_to_guests(client, db_session, user):
    work = await factories.make_work(db_session)
    await factories.make_review(db_session, user, work, rating=4.5, text="Ajoyib")

    response = await client.get(reviews_url(work, "/"))

    assert response.status_code == 200
    assert [r["text"] for r in response.json()] == ["Ajoyib"]


async def test_average_rating_ignores_text_only_reviews(client, db_session, user, other_user):
    work = await factories.make_work(db_session)
    await factories.make_review(db_session, user, work, rating=4.0)
    await factories.make_review(db_session, other_user, work, rating=None, text="faqat matn")

    response = await client.get(reviews_url(work, "/average"))

    assert response.status_code == 200, response.text
    assert response.json() == pytest.approx(4.0)


async def test_review_must_have_rating_or_text(client, db_session, user):
    work = await factories.make_work(db_session)

    response = await client.post(reviews_url(work, "/"), json={"rating": None, "text": None, "contains_spoiler": False},
                                 headers=headers(user))

    assert response.status_code == 400


async def test_review_rating_can_be_removed_keeping_the_text(client, db_session, user):
    # FR-REV-02: review without rating is allowed, so a rating can be taken back.
    work = await factories.make_work(db_session)
    review = await factories.make_review(db_session, user, work, rating=4.0, text="Yaxshi")

    response = await client.put(reviews_url(work, f"/{review.id}"), json={"rating": None, "text": "Yaxshi",
                                                                          "contains_spoiler": False},
                                headers=headers(user))

    assert response.status_code in (200, 204)
    await db_session.refresh(review)
    assert (review.rating, review.text) == (None, "Yaxshi")


async def test_review_cannot_be_edited_down_to_nothing(client, db_session, user):
    work = await factories.make_work(db_session)
    review = await factories.make_review(db_session, user, work, rating=4.0, text="Yaxshi")

    response = await client.put(reviews_url(work, f"/{review.id}"), json={"rating": None, "text": None,
                                                                          "contains_spoiler": False},
                                headers=headers(user))

    assert response.status_code == 400


@pytest.mark.parametrize("rating", [0, 5.5, 3.3])
async def test_invalid_rating_rejected(client, db_session, user, rating):
    work = await factories.make_work(db_session)

    response = await client.post(reviews_url(work, "/"), json={"rating": rating, "text": None, "contains_spoiler": False},
                                 headers=headers(user))

    assert 400 <= response.status_code < 500


async def test_edit_marks_review_edited_and_only_owner_can_edit(client, db_session, user, other_user):
    work = await factories.make_work(db_session)
    review = await factories.make_review(db_session, user, work)

    other = await client.put(reviews_url(work, f"/{review.id}"), json={"rating": 1.0, "text": "x", "contains_spoiler": False},
                             headers=headers(other_user))
    own = await client.put(reviews_url(work, f"/{review.id}"), json={"rating": 3.5, "text": "o'ylab ko'rdim",
                                                                     "contains_spoiler": True}, headers=headers(user))

    assert other.status_code == 403
    assert own.status_code in (200, 204)
    await db_session.refresh(review)
    assert (review.rating, review.is_edited, review.contains_spoiler) == (3.5, True, True)


async def test_review_through_another_work_url_returns_404(client, db_session, user):
    work = await factories.make_work(db_session)
    other_work = await factories.make_work(db_session)
    review = await factories.make_review(db_session, user, work)

    response = await client.delete(reviews_url(other_work, f"/{review.id}"), headers=headers(user))

    assert response.status_code == 404


async def test_reviews_of_soft_deleted_accounts_are_hidden(client, db_session, user, other_user):
    # FR-ACC-07: the account is hidden during the grace period.
    work = await factories.make_work(db_session)
    await factories.make_review(db_session, other_user, work, text="hidden author")
    other_user.is_deleted = True
    other_user.deleted_at = datetime.now(timezone.utc)
    await db_session.flush()

    response = await client.get(reviews_url(work, "/"), headers=headers(user))

    assert response.json() == []


async def test_comment_notifies_review_author_and_only_author_edits(client, db_session, user, other_user):
    work = await factories.make_work(db_session)
    review = await factories.make_review(db_session, user, work)

    created = await client.post(reviews_url(work, f"/{review.id}/comments/"), json={"text": "Qo'shilaman"},
                                headers=headers(other_user))
    edit_by_review_owner = await client.put(reviews_url(work, f"/{review.id}/comments/{created.json()['id']}"),
                                            json={"text": "edited"}, headers=headers(user))

    assert created.status_code == 201, created.text
    assert edit_by_review_owner.status_code == 403
    from src.backend.notifications.models.notification import Notification
    assert await count(db_session, Notification, Notification.user_id == user.id) == 1


async def test_empty_comment_rejected(client, db_session, user):
    work = await factories.make_work(db_session)
    review = await factories.make_review(db_session, user, work)

    response = await client.post(reviews_url(work, f"/{review.id}/comments/"), json={"text": ""}, headers=headers(user))

    assert response.status_code == 422


async def test_like_once_and_unlike(client, db_session, user, other_user):
    work = await factories.make_work(db_session)
    review = await factories.make_review(db_session, user, work)
    url = reviews_url(work, f"/{review.id}/likes/")

    liked = await client.post(url, headers=headers(other_user))
    count_after = await client.get(f"{url}count", headers=headers(other_user))
    removed = await client.delete(f"{url}{liked.json()['id']}", headers=headers(other_user))

    assert liked.status_code == 201, liked.text
    assert count_after.json() == 1
    assert removed.status_code in (200, 204)


async def test_liking_twice_returns_409(client, db_session, user, other_user):
    work = await factories.make_work(db_session)
    review = await factories.make_review(db_session, user, work)
    url = reviews_url(work, f"/{review.id}/likes/")
    await client.post(url, headers=headers(other_user))

    again = await client.post(url, headers=headers(other_user))

    assert again.status_code == 409


async def test_reviews_sorted_by_most_liked(client, db_session, user, other_user, admin):
    work = await factories.make_work(db_session)
    quiet = await factories.make_review(db_session, user, work, text="quiet")
    popular = await factories.make_review(db_session, other_user, work, text="popular")
    db_session.add_all([ReviewLike(user_id=admin.id, review_id=popular.id),
                        ReviewLike(user_id=user.id, review_id=popular.id)])
    await db_session.flush()

    response = await client.get(reviews_url(work, "/"), params={"order_by": "-likes_count"})

    assert [r["id"] for r in response.json()] == [popular.id, quiet.id]


async def test_user_reviews_list_respects_profile_privacy(client, db_session, user, other_user):
    await factories.make_review(db_session, other_user, await factories.make_work(db_session))
    await set_profile_visibility(db_session, other_user, "private")

    response = await client.get(f"{API}/reviews/user/{other_user.id}", headers=headers(user))

    assert response.status_code == 403


# --------------------------------------------------------------------------- #
# Reading goals
# --------------------------------------------------------------------------- #

async def test_one_goal_per_year(client, db_session, user):
    first = await client.post(f"{API}/reading_goal/", json={"year": 2026, "target_count": 24}, headers=headers(user))
    again = await client.post(f"{API}/reading_goal/", json={"year": 2026, "target_count": 30}, headers=headers(user))

    assert first.status_code == 201, first.text
    assert again.status_code == 409


async def test_only_owner_changes_goal(client, db_session, user, other_user):
    goal = ReadingGoal(user_id=user.id, year=2026, target_count=10)
    db_session.add(goal)
    await db_session.flush()

    other = await client.put(f"{API}/reading_goal/{goal.id}", json={"target_count": 1}, headers=headers(other_user))
    own = await client.put(f"{API}/reading_goal/{goal.id}", json={"target_count": 12}, headers=headers(user))

    assert other.status_code == 403
    assert own.status_code in (200, 204)


async def test_goal_of_private_profile_not_readable_by_id(client, db_session, user, other_user):
    goal = ReadingGoal(user_id=other_user.id, year=2026, target_count=10)
    db_session.add(goal)
    await db_session.flush()
    await set_profile_visibility(db_session, other_user, "private")

    response = await client.get(f"{API}/reading_goal/{goal.id}", headers=headers(user))

    assert response.status_code in (403, 404)


@pytest.mark.parametrize("payload", [{"year": 2026, "target_count": 0}, {"year": 99, "target_count": 5}])
async def test_invalid_goal_returns_422(client, user, payload):
    response = await client.post(f"{API}/reading_goal/", json=payload, headers=headers(user))

    assert response.status_code == 422


# --------------------------------------------------------------------------- #
# The visibility checks still let the right people in
# --------------------------------------------------------------------------- #

async def test_owner_reads_own_private_shelf_items_periods_and_logs(client, db_session, user):
    shelf = await shelf_of(db_session, user, "currently_reading")
    await set_shelf_visibility(db_session, shelf, "private")
    item = await add_item(db_session, shelf)
    period = await make_period(db_session, item)
    log = ProgressLog(user_id=user.id, period_id=period.id, pages_read=12, log_date=datetime.now().date(), note="mine")
    db_session.add(log)
    await db_session.flush()

    for url in (f"{API}/shelf/{shelf.id}", item_url(shelf, f"/{item.id}"), period_url(shelf, item, "/"),
                period_url(shelf, item, f"/{period.id}"), period_url(shelf, item, f"/{period.id}/progress/{log.id}")):
        response = await client.get(url, headers=headers(user))
        assert response.status_code == 200, (url, response.text)


async def test_follower_reads_followers_only_shelf_items(client, db_session, user, other_user):
    from src.backend.identity.follow.models.follow import Follow
    shelf = await shelf_of(db_session, other_user)
    await set_shelf_visibility(db_session, shelf, "followers_only")
    item = await add_item(db_session, shelf)
    db_session.add(Follow(follower_id=user.id, followed_id=other_user.id))
    await db_session.flush()

    listed = await client.get(item_url(shelf, f"/user/{other_user.id}"), headers=headers(user))
    single = await client.get(item_url(shelf, f"/{item.id}"), headers=headers(user))

    assert listed.status_code == 200 and [i["id"] for i in listed.json()] == [item.id]
    assert single.status_code == 200


async def test_user_periods_include_books_on_visible_shelves(client, db_session, user, other_user):
    public = await shelf_of(db_session, other_user, "read")
    item = await add_item(db_session, public)
    period = await make_period(db_session, item, finished=True)

    response = await client.get(period_url(public, item, f"/user/{other_user.id}"), headers=headers(user))

    assert [p["id"] for p in response.json()] == [period.id]


async def test_saving_review_unchanged_does_not_mark_it_edited(client, db_session, user):
    work = await factories.make_work(db_session)
    review = await factories.make_review(db_session, user, work, rating=4.0, text="Yaxshi")

    await client.put(reviews_url(work, f"/{review.id}"), json={"rating": 4.0, "text": "Yaxshi", "contains_spoiler": False},
                     headers=headers(user))

    await db_session.refresh(review)
    assert review.is_edited is False


async def test_blank_comment_rejected(client, db_session, user):
    work = await factories.make_work(db_session)
    review = await factories.make_review(db_session, user, work)

    response = await client.post(reviews_url(work, f"/{review.id}/comments/"), json={"text": "   "}, headers=headers(user))

    assert response.status_code == 422


async def test_owner_and_viewers_of_public_profile_read_goal_by_id(client, db_session, user, other_user):
    goal = ReadingGoal(user_id=other_user.id, year=2026, target_count=10)
    db_session.add(goal)
    await db_session.flush()

    own = await client.get(f"{API}/reading_goal/{goal.id}", headers=headers(other_user))
    viewer = await client.get(f"{API}/reading_goal/{goal.id}", headers=headers(user))

    assert own.status_code == 200 and viewer.status_code == 200
