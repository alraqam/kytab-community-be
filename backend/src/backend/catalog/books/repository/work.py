from dataclasses import dataclass

from sqlalchemy import select, update, delete, func, or_, false, case
from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.catalog.books.models.book import Work, Edition, WorkAuthor, WorkGenre, WorkSeries, Author, Genre, Series
from src.backend.catalog.books.schemas import PageRequest
from src.backend.catalog.books.schemas.work import BookSort
from src.backend.catalog.books.services.languages import PREFERRED_LANGUAGES
from src.backend.core.pagination import paginate
from src.backend.catalog.librarian.models.librarian import LibrarianSubmission
from src.backend.clubs.reading_session.models.reading_session import ReadingSession
from src.backend.clubs.voting.models.voting import PollCandidate, PollNomination, PollVote
from src.backend.library.progress.models.progress import ReadingPeriod
from src.backend.library.reviews.models.review import Review, ReviewComment, ReviewLike
from src.backend.library.shelf.models.shelf import Shelf, ShelfItem


@dataclass
class WorkRepository:
    """Data access layer for Work model operations."""

    session: AsyncSession

    async def create_work(
            self,
            canonical_title: str,
            description: str | None = None,
            primary_language: str | None = None,
    ) -> Work:
        """Creates and persists a new work record.

        Args:
            canonical_title: Title of the abstract work.
            description: Optional description text.
            primary_language: Optional primary language of the work.

        Returns:
            Newly created Work instance.
        """
        work = Work(
            canonical_title=canonical_title,
            description=description,
            primary_language=primary_language,
        )
        self.session.add(work)
        await self.session.flush()
        return work

    async def update_work(
            self,
            work: Work,
            canonical_title: str | None = None,
            description: str | None = None,
            primary_language: str | None = None,
    ) -> None:
        """Updates non-None fields on the work and flushes the session.

        Args:
            work: Work instance to update.
            canonical_title: New title, or None to leave unchanged.
            description: New description, or None to leave unchanged.
            primary_language: New primary language, or None to leave unchanged.
        """
        updates = {
            "canonical_title": canonical_title,
            "description": description,
            "primary_language": primary_language,
        }
        for field, value in updates.items():
            if value is not None:
                setattr(work, field, value)
        await self.session.flush()

    async def delete_work(
            self,
            work: Work,
    ) -> None:
        """Deletes the work record and flushes the session.

        Args:
            work: Work instance to delete.
        """
        await self.session.delete(work)
        await self.session.flush()

    async def get_work_by_id(
            self,
            work_id: int,
    ) -> Work | None:
        """Fetches a work by its internal ID.

        Args:
            work_id: Internal database ID.

        Returns:
            Work instance if found, None otherwise.
        """
        stmt = select(Work).where(Work.id == work_id)
        result = await self.session.execute(stmt)
        work = result.scalar_one_or_none()
        return work

    async def get_works_page(
            self,
            page_request: PageRequest,
            q: str | None = None,
            genre: str | None = None,
            sort: BookSort = BookSort.popular,
    ) -> tuple[list[Work], int]:
        """Returns one page of catalog works, searched, filtered by genre and sorted.

        The search matches title, description, author name, edition ISBN or title, and series name
        (FR-CAT-03), case-insensitively.

        Args:
            page_request: Page number and size.
            q: Optional search text.
            genre: Optional genre slug.
            sort: Ordering of the list.

        Returns:
            Tuple of (works on the page, total number of matching works).
        """
        stmt = select(Work)
        term = q.strip() if q else ""
        if term:
            stmt = stmt.where(self._search_condition(term))
        if genre:
            stmt = stmt.where(Work.id.in_(
                select(WorkGenre.work_id).join(Genre, Genre.id == WorkGenre.genre_id).where(Genre.slug == genre)
            ))
        if sort == BookSort.title:
            stmt = stmt.order_by(func.lower(Work.canonical_title))
        elif sort == BookSort.newest:
            stmt = stmt.order_by(Work.created_at.desc(), Work.id.desc())
        elif sort == BookSort.rating:
            stmt = stmt.order_by(Work.average_rating.desc().nulls_last(), Work.ratings_count.desc())
        else:
            shelved = select(func.count(ShelfItem.id)).where(ShelfItem.work_id == Work.id).correlate(Work).scalar_subquery()
            if term:
                # Where the query matched decides first (title, then author, ...), then the language
                # (Uzbek, Russian, English, others), then popularity.
                stmt = stmt.order_by(self._match_tier(term))
            stmt = stmt.order_by(self._language_rank(), self._popularity(shelved).desc())
            if term:
                # Equally popular (e.g. both new): the title closest to the whole query wins.
                stmt = stmt.order_by(
                    func.similarity(func.kd_search_norm(term), func.kd_search_norm(Work.canonical_title)).desc(),
                )
            stmt = stmt.order_by(Work.id)
        return await paginate(self.session, stmt, page_request)

    async def count_title_or_author_matches(
            self,
            q: str,
    ) -> int:
        """Counts works whose title or author contains the query.

        Typo-tolerant matches ("king" for "kingdom") and description, series or ISBN hits do not count:
        they say little about whether the catalog has the books the person is looking for.

        Args:
            q: Search text.

        Returns:
            Number of matching works.
        """
        conditions = self._conditions(q.strip())
        strong = or_(conditions["title"], conditions["author"])
        return await self.session.scalar(select(func.count()).select_from(Work).where(strong))

    # Smallest pg_trgm word similarity that still counts as a match (catches one or two typos in a word).
    FUZZY_THRESHOLD = 0.5
    # Shorter queries match only at the start of a word, without typos: on 1-3 letters fuzzy and
    # mid-word matches return noise ("it" in "Hobbit").
    FUZZY_MIN_LENGTH = 4
    # One rating or shelving on our platform counts as much as this many Open Library readers.
    LOCAL_SIGNAL_WEIGHT = 10

    @classmethod
    def _conditions(cls, q: str) -> dict:
        """The ways a work can match the query (FR-CAT-03), by name.

        Text is compared through kd_search_norm (case, Cyrillic/Latin, accents and apostrophes
        normalized): substring matches (word-start matches for short queries), typo-tolerant pg_trgm
        matches on title, author and series, and ISBNs with or without hyphens. Conditions that do not
        apply are false().
        """
        norm = func.kd_search_norm
        needle = norm(q)
        fuzzy = len(q) >= cls.FUZZY_MIN_LENGTH

        def like(column):
            if fuzzy:
                return norm(column).like(func.concat("%", needle, "%"))
            # Normalized text is words separated by single spaces: a leading space marks a word start.
            return func.concat(" ", norm(column)).like(func.concat("% ", needle, "%"))

        def similar(column):
            return func.word_similarity(needle, norm(column)) >= cls.FUZZY_THRESHOLD if fuzzy else false()

        def by_author(condition):
            return Work.id.in_(
                select(WorkAuthor.work_id).join(Author, Author.id == WorkAuthor.author_id).where(condition(Author.name))
            )

        digits = "".join(ch for ch in q if ch.isdigit() or ch in "xX")
        isbn_match = func.replace(Edition.isbn, "-", "").ilike(f"%{digits}%") if len(digits) >= 4 else false()
        return {
            "exact_title": norm(Work.canonical_title) == needle,
            "title": like(Work.canonical_title),
            "author": by_author(like),
            "title_fuzzy": similar(Work.canonical_title),
            "author_fuzzy": by_author(similar),
            "other": or_(
                Work.id.in_(select(Edition.work_id).where(or_(like(Edition.title), isbn_match))),
                Work.id.in_(
                    select(WorkSeries.work_id).join(Series, Series.id == WorkSeries.series_id)
                    .where(or_(like(Series.name), similar(Series.name)))
                ),
            ),
            "description": like(Work.description),
        }

    @classmethod
    def _search_condition(cls, q: str):
        """Builds the catalog search condition (FR-CAT-03): any of the match conditions."""
        conditions = cls._conditions(q)
        return or_(*(condition for name, condition in conditions.items() if name != "exact_title"))

    @classmethod
    def _match_tier(cls, q: str):
        """Where the query matched, best first: 0 exact title, 1 title, 2 author, 3 title with a typo,
        4 author with a typo, 5 series / edition title / ISBN, 6 description only."""
        conditions = cls._conditions(q)
        return case(
            (conditions["exact_title"], 0),
            (conditions["title"], 1),
            (conditions["author"], 2),
            (conditions["title_fuzzy"], 3),
            (conditions["author_fuzzy"], 4),
            (conditions["other"], 5),
            else_=6,
        )

    @staticmethod
    def _language_rank():
        """0 for books available in Uzbek, 1 Russian, 2 English, 3 any other or unknown."""
        def available_in(code: str):
            return or_(Work.primary_language == code, Work.languages.contains([code]))

        return case(*((available_in(code), rank) for rank, code in enumerate(PREFERRED_LANGUAGES)),
                    else_=len(PREFERRED_LANGUAGES))

    @classmethod
    def _popularity(cls, shelved):
        """Open Library readers plus our own ratings and shelvings (weighted, as they are fewer)."""
        return Work.external_popularity + cls.LOCAL_SIGNAL_WEIGHT * (func.coalesce(Work.ratings_count, 0) + shelved)

    async def get_works_by_titles(
            self,
            titles: list[str],
    ) -> list[Work]:
        """Fetches works whose canonical title equals any of the titles (case-insensitive), in one query.

        Args:
            titles: Titles to match.

        Returns:
            List of matching Work instances (authors loaded).
        """
        lowered = list({title.strip().lower() for title in titles if title and title.strip()})
        if not lowered:
            return []
        stmt = select(Work).where(func.lower(Work.canonical_title).in_(lowered))
        return list((await self.session.execute(stmt)).scalars().all())

    async def get_works_by_title(
            self,
            title: str,
    ) -> list[Work]:
        """Fetches works whose canonical title matches exactly, case-insensitively.

        Args:
            title: Title to match.

        Returns:
            List of matching Work instances.
        """
        stmt = select(Work).where(func.lower(Work.canonical_title) == title.strip().lower())
        result = await self.session.execute(stmt)
        works = list(result.scalars().all())
        return works

    async def merge_works(
            self,
            source_id: int,
            target_id: int,
    ) -> list[int]:
        """Reassigns everything referencing the source work to the target work.

        Rows that would collide with a rule already satisfied on the target are folded into the
        target's row instead of failing: reading progress moves with the shelf item that is kept,
        a reader keeps one review (the one written later) and one status shelf, a poll keeps one
        candidate (with all its votes), and the work keeps a single primary edition.

        Args:
            source_id: ID of the duplicate work being merged away.
            target_id: ID of the canonical work absorbing the source.

        Returns:
            IDs of the users who had reviewed both works and lost their older review.
        """
        await self._merge_shelf_items(source_id, target_id)
        await self._merge_editions(source_id, target_id)
        users_with_two_reviews = await self._merge_reviews(source_id, target_id)
        await self._merge_poll_rows(source_id, target_id)
        await self.session.execute(
            update(ReadingSession).where(ReadingSession.work_id == source_id).values(work_id=target_id)
        )
        await self.session.execute(
            update(LibrarianSubmission).where(LibrarianSubmission.resulting_work_id == source_id)
            .values(resulting_work_id=target_id)
        )
        for link, key in ((WorkAuthor, WorkAuthor.author_id), (WorkGenre, WorkGenre.genre_id),
                          (WorkSeries, WorkSeries.series_id)):
            on_target = select(key).where(link.work_id == target_id)
            await self.session.execute(delete(link).where(link.work_id == source_id, key.in_(on_target)))
            await self.session.execute(update(link).where(link.work_id == source_id).values(work_id=target_id))
        await self.session.flush()
        return users_with_two_reviews

    async def _fold_shelf_item(self, dropped_id: int, kept_id: int) -> None:
        """Moves a shelf item's reading periods to another item, then deletes it."""
        await self.session.execute(
            update(ReadingPeriod).where(ReadingPeriod.shelf_item_id == dropped_id).values(shelf_item_id=kept_id)
        )
        await self.session.execute(delete(ShelfItem).where(ShelfItem.id == dropped_id))

    async def _merge_shelf_items(self, source_id: int, target_id: int) -> None:
        """Moves shelf items to the target; one item per shelf and one status shelf per reader survive."""
        same_shelf = await self.session.execute(
            select(ShelfItem.id, ShelfItem.shelf_id).where(
                ShelfItem.work_id == source_id,
                ShelfItem.shelf_id.in_(select(ShelfItem.shelf_id).where(ShelfItem.work_id == target_id)),
            )
        )
        for dropped_id, shelf_id in same_shelf.all():
            kept_id = await self.session.scalar(
                select(ShelfItem.id).where(ShelfItem.shelf_id == shelf_id, ShelfItem.work_id == target_id)
            )
            await self._fold_shelf_item(dropped_id, kept_id)
        await self.session.execute(update(ShelfItem).where(ShelfItem.work_id == source_id).values(work_id=target_id))

        # A book sits on one status shelf at a time: keep the most recently updated one.
        status_items = await self.session.execute(
            select(ShelfItem.id, Shelf.user_id)
            .join(Shelf, Shelf.id == ShelfItem.shelf_id)
            .where(ShelfItem.work_id == target_id, Shelf.is_default.is_(True))
            .order_by(Shelf.user_id, ShelfItem.updated_at.desc(), ShelfItem.id.desc())
        )
        kept_by_user: dict[int, int] = {}
        for item_id, user_id in status_items.all():
            if user_id not in kept_by_user:
                kept_by_user[user_id] = item_id
            else:
                await self._fold_shelf_item(item_id, kept_by_user[user_id])

    async def _merge_editions(self, source_id: int, target_id: int) -> None:
        """Moves editions to the target, keeping the target's primary edition if it has one."""
        target_has_primary = await self.session.scalar(
            select(func.count()).select_from(Edition).where(Edition.work_id == target_id, Edition.is_primary.is_(True))
        )
        if target_has_primary:
            await self.session.execute(update(Edition).where(Edition.work_id == source_id).values(is_primary=False))
        await self.session.execute(update(Edition).where(Edition.work_id == source_id).values(work_id=target_id))

    async def _merge_reviews(self, source_id: int, target_id: int) -> list[int]:
        """Moves reviews to the target; a reader who reviewed both keeps the review written later.

        Comments and likes of the dropped review move to the kept one (a like by the same user is kept once).
        """
        rows = await self.session.execute(
            select(Review.id, Review.user_id)
            .where(Review.work_id.in_([source_id, target_id]))
            .where(Review.user_id.in_(select(Review.user_id).where(Review.work_id == source_id)))
            .where(Review.user_id.in_(select(Review.user_id).where(Review.work_id == target_id)))
            .order_by(Review.user_id, Review.created_at.desc(), Review.id.desc())
        )
        kept_by_user: dict[int, int] = {}
        for review_id, user_id in rows.all():
            if user_id not in kept_by_user:
                kept_by_user[user_id] = review_id
                continue
            kept_id = kept_by_user[user_id]
            await self.session.execute(
                update(ReviewComment).where(ReviewComment.review_id == review_id).values(review_id=kept_id)
            )
            liked_kept = select(ReviewLike.user_id).where(ReviewLike.review_id == kept_id)
            await self.session.execute(
                delete(ReviewLike).where(ReviewLike.review_id == review_id, ReviewLike.user_id.in_(liked_kept))
            )
            await self.session.execute(update(ReviewLike).where(ReviewLike.review_id == review_id).values(review_id=kept_id))
            await self.session.execute(delete(Review).where(Review.id == review_id))
        await self.session.execute(update(Review).where(Review.work_id == source_id).values(work_id=target_id))
        return list(kept_by_user)

    async def _merge_poll_rows(self, source_id: int, target_id: int) -> None:
        """Moves poll candidates and nominations; a poll that lists both books keeps one candidate with all votes."""
        both = await self.session.execute(
            select(PollCandidate.id, PollCandidate.poll_id).where(
                PollCandidate.work_id == source_id,
                PollCandidate.poll_id.in_(select(PollCandidate.poll_id).where(PollCandidate.work_id == target_id)),
            )
        )
        for dropped_id, poll_id in both.all():
            kept_id = await self.session.scalar(
                select(PollCandidate.id).where(PollCandidate.poll_id == poll_id, PollCandidate.work_id == target_id)
            )
            # One vote per member per poll, so moving votes cannot collide.
            await self.session.execute(update(PollVote).where(PollVote.candidate_id == dropped_id).values(candidate_id=kept_id))
            await self.session.execute(
                update(PollNomination).where(PollNomination.candidate_id == dropped_id).values(candidate_id=kept_id)
            )
            await self.session.execute(delete(PollCandidate).where(PollCandidate.id == dropped_id))
        await self.session.execute(update(PollCandidate).where(PollCandidate.work_id == source_id).values(work_id=target_id))

        nominated_target = select(PollNomination.poll_id).where(PollNomination.work_id == target_id)
        await self.session.execute(
            delete(PollNomination).where(PollNomination.work_id == source_id, PollNomination.poll_id.in_(nominated_target))
        )
        await self.session.execute(update(PollNomination).where(PollNomination.work_id == source_id).values(work_id=target_id))
