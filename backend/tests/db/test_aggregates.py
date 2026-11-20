"""column_property aggregates and lookups, loaded from the real database."""

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from src.backend.catalog.books.managers.edition import EditionManager
from src.backend.catalog.books.models.book import Edition, Work
from src.backend.catalog.books.schemas.edition import CreateEdition, UpdateEdition
from src.backend.clubs.clubs.models.club import Club
from src.backend.clubs.club_membership.models.membership import ClubMembership
from src.backend.identity.auth.models.auth import User
from src.backend.library.progress.models.progress import ReadingPeriod
from src.backend.library.reviews.exceptions.review import ReviewAlreadyExistsError
from src.backend.library.reviews.managers.review import ReviewManager
from src.backend.library.reviews.models.review import Review, ReviewComment, ReviewLike
from src.backend.library.reviews.schemas.review import CreateReview
from src.backend.library.shelf.models.shelf import Shelf, ShelfItem
from tests import factories

pytestmark = pytest.mark.integration


async def reload(db_session, model, pk):
    return await db_session.scalar(select(model).where(model.id == pk).execution_options(populate_existing=True))


# --------------------------------------------------------------------------- #
# Review counters
# --------------------------------------------------------------------------- #

async def test_review_likes_and_comments_counts_are_per_review(db_session, user, other_user):
    work = await factories.make_work(db_session)
    liked = await factories.make_review(db_session, user, work)
    quiet = await factories.make_review(db_session, other_user, work)
    db_session.add_all([
        ReviewLike(user_id=user.id, review_id=liked.id),
        ReviewLike(user_id=other_user.id, review_id=liked.id),
        ReviewComment(user_id=other_user.id, review_id=liked.id, text="agree"),
    ])
    await db_session.flush()

    liked, quiet = await reload(db_session, Review, liked.id), await reload(db_session, Review, quiet.id)

    assert (liked.likes_count, liked.comments_count) == (2, 1)
    assert (quiet.likes_count, quiet.comments_count) == (0, 0)


# --------------------------------------------------------------------------- #
# Work rating
# --------------------------------------------------------------------------- #

async def test_work_without_reviews_has_no_average_and_zero_count(db_session):
    work = await reload(db_session, Work, (await factories.make_work(db_session)).id)

    assert work.average_rating is None
    assert work.ratings_count == 0


async def test_work_average_ignores_text_only_reviews(db_session, user, other_user, librarian):
    work = await factories.make_work(db_session)
    await factories.make_review(db_session, user, work, rating=5.0)
    await factories.make_review(db_session, other_user, work, rating=3.0)
    await factories.make_review(db_session, librarian, work, rating=None, text="no stars")

    work = await reload(db_session, Work, work.id)

    assert work.average_rating == pytest.approx(4.0)
    assert work.ratings_count == 2


async def test_second_review_of_same_work_by_same_user_rejected_by_db(db_session, user):
    # FR-CAT-01: one rating per reader per work, so one reader cannot skew the average.
    work = await factories.make_work(db_session)
    await factories.make_review(db_session, user, work, rating=5.0)

    with pytest.raises(IntegrityError):
        async with db_session.begin_nested():
            await factories.make_review(db_session, user, work, rating=5.0)


async def test_review_manager_rejects_second_review_with_conflict(db_session, user):
    work = await factories.make_work(db_session)
    manager = ReviewManager(db_session)
    await manager.create_review(user, work, CreateReview(rating=4.0, text="Nice", contains_spoiler=False))

    with pytest.raises(ReviewAlreadyExistsError):
        await manager.create_review(user, work, CreateReview(rating=5.0, text="Again", contains_spoiler=False))


async def test_work_ratings_are_independent_between_works(db_session, user):
    rated = await factories.make_work(db_session)
    other = await factories.make_work(db_session)
    await factories.make_review(db_session, user, rated, rating=2.5)

    other = await reload(db_session, Work, other.id)

    assert other.average_rating is None and other.ratings_count == 0


# --------------------------------------------------------------------------- #
# Work cover (primary edition)
# --------------------------------------------------------------------------- #

async def test_work_cover_comes_from_primary_edition(db_session):
    work = await factories.make_work(db_session)
    await factories.make_edition(db_session, work, cover_url="secondary.jpg")
    await factories.make_edition(db_session, work, is_primary=True, cover_url="primary.jpg")

    assert (await reload(db_session, Work, work.id)).cover_url == "primary.jpg"


async def test_work_without_primary_edition_has_no_cover(db_session):
    work = await factories.make_work(db_session)
    await factories.make_edition(db_session, work, cover_url="x.jpg")

    assert (await reload(db_session, Work, work.id)).cover_url is None


async def test_second_primary_edition_of_a_work_rejected_by_db(db_session):
    work = await factories.make_work(db_session)
    await factories.make_edition(db_session, work, is_primary=True)

    with pytest.raises(IntegrityError):
        async with db_session.begin_nested():
            await factories.make_edition(db_session, work, is_primary=True)


async def test_primary_editions_of_different_works_are_independent(db_session):
    for _ in range(2):
        await factories.make_edition(db_session, await factories.make_work(db_session), is_primary=True)


async def test_creating_new_primary_edition_replaces_old_one(db_session):
    work = await factories.make_work(db_session)
    old = await factories.make_edition(db_session, work, is_primary=True, cover_url="old.jpg")

    await EditionManager(db_session).create_edition(CreateEdition(
        work_id=work.id, title="New", language="uz", google_books_id="g-new", open_library_id="ol-new",
        cover_url="new.jpg", is_primary=True,
    ))

    assert (await reload(db_session, Edition, old.id)).is_primary is False
    assert (await reload(db_session, Work, work.id)).cover_url == "new.jpg"


async def test_updating_edition_to_primary_replaces_old_one(db_session):
    work = await factories.make_work(db_session)
    old = await factories.make_edition(db_session, work, is_primary=True, cover_url="old.jpg")
    other = await factories.make_edition(db_session, work, cover_url="other.jpg")

    await EditionManager(db_session).update_edition(other.id, UpdateEdition(is_primary=True))

    assert (await reload(db_session, Edition, old.id)).is_primary is False
    assert (await reload(db_session, Work, work.id)).cover_url == "other.jpg"


# --------------------------------------------------------------------------- #
# Lookups by id
# --------------------------------------------------------------------------- #

async def test_user_fullname_comes_from_profile(db_session):
    user = await factories.make_user(db_session, fullname="Aziza Karimova")

    assert (await reload(db_session, User, user.id)).fullname == "Aziza Karimova"


async def test_club_and_membership_names_follow_renames(db_session, club_setup):
    club_setup.owner.username = "renamed_owner"
    club_setup.club.name = "Renamed Club"
    await db_session.flush()

    club = await reload(db_session, Club, club_setup.club.id)
    membership = await db_session.scalar(
        select(ClubMembership).where(ClubMembership.user_id == club_setup.owner.id)
    )

    assert club.owner_username == "renamed_owner"
    assert (membership.username, membership.club_name) == ("renamed_owner", "Renamed Club")


async def test_club_platform_manager_username_is_none_when_unassigned(db_session, club_setup):
    assert (await reload(db_session, Club, club_setup.club.id)).platform_manager_username is None


async def test_reading_period_work_title_resolves_through_shelf_item(db_session, user):
    work = await factories.make_work(db_session, title="O'tkan kunlar")
    shelf = await db_session.scalar(select(Shelf).where(Shelf.user_id == user.id, Shelf.name == "read"))
    item = ShelfItem(shelf_id=shelf.id, work_id=work.id)
    db_session.add(item)
    await db_session.flush()
    period = ReadingPeriod(shelf_item_id=item.id, started_at=datetime(2026, 1, 1))
    db_session.add(period)
    await db_session.flush()

    assert (await reload(db_session, ReadingPeriod, period.id)).work_title == "O'tkan kunlar"


async def test_reading_period_work_title_is_per_period_when_several_exist(db_session, user, other_user):
    """Regression: the subquery once ignored the row, so a second period anywhere broke every load."""
    periods = {}
    for owner, title in [(user, "O'tkan kunlar"), (other_user, "Solaris"), (user, "Sarob")]:
        work = await factories.make_work(db_session, title=title)
        shelf = await db_session.scalar(select(Shelf).where(Shelf.user_id == owner.id, Shelf.name == "read"))
        item = ShelfItem(shelf_id=shelf.id, work_id=work.id)
        db_session.add(item)
        await db_session.flush()
        period = ReadingPeriod(shelf_item_id=item.id, started_at=datetime(2026, 1, 1))
        db_session.add(period)
        await db_session.flush()
        periods[title] = period.id

    for title, pk in periods.items():
        assert (await reload(db_session, ReadingPeriod, pk)).work_title == title
    listed = (await db_session.scalars(select(ReadingPeriod).execution_options(populate_existing=True))).all()
    assert {p.work_title for p in listed} >= set(periods)


# --------------------------------------------------------------------------- #
# Timestamps are timezone-aware
# --------------------------------------------------------------------------- #

async def test_created_and_updated_at_are_timezone_aware_utc(db_session, user):
    loaded = await reload(db_session, User, user.id)

    assert loaded.created_at.utcoffset() == timedelta(0)
    assert loaded.updated_at.utcoffset() == timedelta(0)
    assert abs(datetime.now(timezone.utc) - loaded.created_at) < timedelta(minutes=1)
