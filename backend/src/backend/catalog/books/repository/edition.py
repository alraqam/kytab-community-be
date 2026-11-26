from dataclasses import dataclass

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.catalog.books.filters.book import EditionFilter
from src.backend.catalog.books.schemas import PageRequest
from src.backend.core.pagination import paginate
from src.backend.catalog.books.models.book import Edition


@dataclass
class EditionRepository:
    """Data access layer for Edition model operations."""

    session: AsyncSession

    async def create_edition(
            self,
            work_id: int,
            title: str,
            language: str,
            google_books_id: str,
            open_library_id: str,
            publisher: str | None = None,
            published_year: int | None = None,
            pages_count: int | None = None,
            isbn: int | None = None,
            cover_url: str | None = None,
            is_primary: bool = False,
    ) -> Edition:
        """Creates and persists a new edition record.

        Args:
            work_id: ID of the parent Work.
            title: Edition-specific title.
            language: Language of this edition.
            google_books_id: Google Books volume ID.
            open_library_id: Open Library ID.
            publisher: Optional publisher name.
            published_year: Optional year of publication.
            pages_count: Optional page count.
            isbn: Optional ISBN.
            cover_url: Optional cover image URL.
            is_primary: Whether this is the primary edition for the work.

        Returns:
            Newly created Edition instance.
        """
        edition = Edition(
            work_id=work_id,
            title=title,
            language=language,
            google_books_id=google_books_id,
            open_library_id=open_library_id,
            publisher=publisher,
            published_year=published_year,
            pages_count=pages_count,
            isbn=isbn,
            cover_url=cover_url,
            is_primary=is_primary,
        )
        self.session.add(edition)
        await self.session.flush()
        return edition

    async def update_edition(
            self,
            edition: Edition,
            title: str | None = None,
            language: str | None = None,
            publisher: str | None = None,
            published_year: int | None = None,
            pages_count: int | None = None,
            isbn: int | None = None,
            cover_url: str | None = None,
            is_primary: bool | None = None,
    ) -> None:
        """Updates non-None fields on the edition and flushes the session.

        Args:
            edition: Edition instance to update.
            title: New title, or None to leave unchanged.
            language: New language, or None to leave unchanged.
            publisher: New publisher, or None to leave unchanged.
            published_year: New publication year, or None to leave unchanged.
            pages_count: New page count, or None to leave unchanged.
            isbn: New ISBN, or None to leave unchanged.
            cover_url: New cover URL, or None to leave unchanged.
            is_primary: New primary flag, or None to leave unchanged.
        """
        updates = {
            "title": title,
            "language": language,
            "publisher": publisher,
            "published_year": published_year,
            "pages_count": pages_count,
            "isbn": isbn,
            "cover_url": cover_url,
            "is_primary": is_primary,
        }
        for field, value in updates.items():
            if value is not None:
                setattr(edition, field, value)
        await self.session.flush()

    async def clear_primary(
            self,
            work_id: int,
            except_edition_id: int | None = None,
    ) -> None:
        """Unsets is_primary on the work's editions (except one), so a new primary can be set.

        Args:
            work_id: ID of the work whose primary edition is being replaced.
            except_edition_id: Edition to leave untouched, or None to clear all.
        """
        stmt = update(Edition).where(Edition.work_id == work_id, Edition.is_primary.is_(True))
        if except_edition_id is not None:
            stmt = stmt.where(Edition.id != except_edition_id)
        await self.session.execute(stmt.values(is_primary=False))
        await self.session.flush()

    async def delete_edition(
            self,
            edition: Edition,
    ) -> None:
        """Deletes the edition record and flushes the session.

        Args:
            edition: Edition instance to delete.
        """
        await self.session.delete(edition)
        await self.session.flush()

    async def get_edition_by_id(
            self,
            edition_id: int,
    ) -> Edition | None:
        """Fetches an edition by its internal ID.

        Args:
            edition_id: Internal database ID.

        Returns:
            Edition instance if found, None otherwise.
        """
        stmt = select(Edition).where(Edition.id == edition_id)
        result = await self.session.execute(stmt)
        edition =  result.scalar_one_or_none()
        return edition

    async def get_edition_by_google_id(
            self,
            google_books_id: str,
    ) -> Edition | None:
        """Fetches an edition by its Google Books ID.

        Args:
            google_books_id: Google Books volume ID string.

        Returns:
            Edition instance if found, None otherwise.
        """
        stmt = select(Edition).where(Edition.google_books_id == google_books_id)
        result = await self.session.execute(stmt)
        edition =  result.scalar_one_or_none()
        return edition

    async def get_edition_by_open_library_id(
            self,
            open_library_id: str,
    ) -> Edition | None:
        """Fetches an edition by its Open Library ID.

        Args:
            open_library_id: Open Library ID string.

        Returns:
            Edition instance if found, None otherwise.
        """
        stmt = select(Edition).where(Edition.open_library_id == open_library_id)
        result = await self.session.execute(stmt)
        edition = result.scalar_one_or_none()
        return edition

    async def get_edition_by_isbn(
            self,
            isbn: str,
    ) -> Edition | None:
        """Fetches an edition by its ISBN.

        Args:
            isbn: ISBN string to search for.

        Returns:
            Edition instance if found, None otherwise.
        """
        # ISBNs are not unique across editions (data from different sources): take the oldest match.
        stmt = select(Edition).where(Edition.isbn == isbn).order_by(Edition.id).limit(1)
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_editions_by_work(
            self,
            work_id: int,
    ) -> list[Edition]:
        """Returns all editions belonging to a work.

        Args:
            work_id: ID of the parent Work.

        Returns:
            List of Edition instances.
        """
        stmt = select(Edition).where(Edition.work_id == work_id)
        result = await self.session.execute(stmt)
        editions =  list(result.scalars().all())
        return editions

    async def get_editions_page(
            self,
            filters: EditionFilter | None,
            page_request: PageRequest,
    ) -> tuple[list[Edition], int]:
        """Returns one page of editions, optionally filtered and sorted.

        Args:
            filters: Optional EditionFilter for filtering (work_id/language/title/isbn) and sorting.
            page_request: Page number and size.

        Returns:
            Tuple of (editions on the page, total number of matching editions).
        """
        stmt = select(Edition)
        if filters:
            stmt = filters.filter(stmt)
            stmt = filters.sort(stmt)
        return await paginate(self.session, stmt, page_request)

    async def get_editions_by_open_library_ids(
            self,
            open_library_ids: list[str],
    ) -> list[Edition]:
        """Fetches the editions with any of the given Open Library IDs, in one query.

        Args:
            open_library_ids: Open Library ID strings.

        Returns:
            List of matching Edition instances.
        """
        if not open_library_ids:
            return []
        stmt = select(Edition).where(Edition.open_library_id.in_(open_library_ids))
        return list((await self.session.execute(stmt)).scalars().all())

    async def get_editions_by_isbns(
            self,
            isbns: list[str],
    ) -> list[Edition]:
        """Fetches the editions with any of the given ISBNs, oldest first, in one query.

        Args:
            isbns: ISBN strings.

        Returns:
            List of matching Edition instances ordered by ID (the first per ISBN is the oldest match).
        """
        if not isbns:
            return []
        stmt = select(Edition).where(Edition.isbn.in_(isbns)).order_by(Edition.id)
        return list((await self.session.execute(stmt)).scalars().all())

    async def get_existing_google_ids(
            self,
            google_books_ids: list[str],
    ) -> set[str]:
        """Returns which of the given Google Books IDs already belong to an edition, in one query.

        Args:
            google_books_ids: Google Books volume IDs.

        Returns:
            The subset of IDs already stored.
        """
        if not google_books_ids:
            return set()
        stmt = select(Edition.google_books_id).where(Edition.google_books_id.in_(google_books_ids))
        return set((await self.session.execute(stmt)).scalars().all())
