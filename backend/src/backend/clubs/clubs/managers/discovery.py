import math
from datetime import datetime, timedelta, date

from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.catalog.books.managers.work import WorkManager
from src.backend.clubs.clubs.filters.club import ClubDiscoveryFilter, ClubPublicFilter
from src.backend.clubs.clubs.models.club import Club
from src.backend.clubs.clubs.repository.club import ClubRepository
from src.backend.clubs.clubs.repository.discovery import ClubDiscoveryRepository, ACTIVITY_WINDOW_DAYS
from src.backend.clubs.clubs.schemas.club import ClubSort, ClubSizeFilter, GetClubCard, ClubCardBook, \
    FacetCount, ClubFacets, GetClubDiscovery, GetBookReadingInClubs, GetClubReadingWork, GetClub, to_get_club
from src.backend.catalog.books.schemas.work import GetWork
from src.backend.core.storage import StorageService
from src.backend.library.shelf.schemas.shelf import GetWorkShelvedCount
from src.backend.identity.auth.models.auth import User


# Words of the free-text club language that stand for each language code (as the front writes them).
LANGUAGE_KEYWORDS = {
    "uz": "o'zbek",
    "ru": "rus",
    "en": "ingliz",
}


def language_codes(language: str | None) -> list[str]:
    """Finds the language codes mentioned in a club's free-text language.

    Args:
        language: The club's language text, e.g. "O'zbek, Rus".

    Returns:
        Matching codes, e.g. ["uz", "ru"].
    """
    if not language:
        return []
    text = language.lower()
    return [code for code, keyword in LANGUAGE_KEYWORDS.items() if keyword in text]


def fits_size(member_count: int, size: ClubSizeFilter) -> bool:
    """Checks a member count against the directory's size filter.

    Args:
        member_count: Number of members.
        size: Selected size range.

    Returns:
        True if the count is in the range.
    """
    if size == ClubSizeFilter.lt20:
        return member_count < 20
    if size == ClubSizeFilter.from20to100:
        return 20 <= member_count <= 100
    if size == ClubSizeFilter.gt100:
        return member_count > 100
    return True


def tally(values: list[str]) -> list[FacetCount]:
    """Counts how often each value occurs.

    Args:
        values: Values to count.

    Returns:
        One FacetCount per distinct value.
    """
    counts: dict[str, int] = {}
    for value in values:
        counts[value] = counts.get(value, 0) + 1
    return [FacetCount(value=value, count=count) for value, count in counts.items()]


class ClubDiscoveryManager:
    """Builds the club directory and answers which clubs are reading a book."""

    def __init__(
            self,
            session: AsyncSession
    ):
        """
        Args:
            session: Async SQLAlchemy session.
        """
        self.session = session
        self.storage = StorageService()
        self.discovery_repo = ClubDiscoveryRepository(session)
        self.club_repo = ClubRepository(session)
        self.work_manager = WorkManager(session)

    async def discover(
            self,
            user: User | None,
            filters: ClubDiscoveryFilter,
            page: int = 1,
            size: int = 6,
    ) -> GetClubDiscovery:
        """Returns one page of the club directory.

        Args:
            user: Signed-in user, or None for a guest.
            filters: ClubDiscoveryFilter with text, types, genres, languages, size range,
                "active this week", "my clubs" (secret ones included; ignored for guests), and sort.
            page: 1-based page number.
            size: Clubs per page.

        Returns:
            GetClubDiscovery page with facet counts for the type and language filters.
        """
        if filters.mine and user is not None:
            clubs = await self.discovery_repo.get_user_clubs(user.id)
        elif filters.mine:
            clubs = []
        else:
            clubs = await self.discovery_repo.get_listed_clubs()

        activity = await self.discovery_repo.count_posts_since(
            datetime.now() - timedelta(days=ACTIVITY_WINDOW_DAYS)
        )

        term = (filters.q or "").strip().lower()
        types = filters.club_type__in or []
        genres = filters.genre__in or []
        languages = filters.language__in or []

        def base_match(club: Club) -> bool:
            if term and term not in club.name.lower() and term not in (club.description or "").lower():
                return False
            if genres and not any(genre.slug in genres for genre in club.genres):
                return False
            if filters.active_this_week and not activity.get(club.id):
                return False
            return fits_size(len(club.members), filters.members)

        def type_match(club: Club) -> bool:
            return not types or club.club_type in types

        def language_match(club: Club) -> bool:
            return not languages or any(code in languages for code in language_codes(club.language))

        base = [club for club in clubs if base_match(club)]
        results = [club for club in base if type_match(club) and language_match(club)]

        if filters.sort_by == ClubSort.newest:
            results.sort(key=lambda club: club.created_at, reverse=True)
        elif filters.sort_by == ClubSort.most_active:
            results.sort(key=lambda club: (activity.get(club.id, 0), len(club.members)), reverse=True)
        else:
            results.sort(key=lambda club: len(club.members), reverse=True)

        total_pages = max(1, math.ceil(len(results) / size))
        current = min(max(1, page), total_pages)
        page_clubs = results[(current - 1) * size:current * size]

        return GetClubDiscovery(
            items=await self._to_cards(page_clubs, activity),
            page=current,
            size=size,
            total_items=len(results),
            total_pages=total_pages,
            facets=ClubFacets(
                types=tally([club.club_type for club in base if language_match(club)]),
                languages=tally([code for club in base if type_match(club) for code in language_codes(club.language)]),
            ),
        )

    async def _to_cards(
            self,
            clubs: list[Club],
            activity: dict[int, int],
    ) -> list[GetClubCard]:
        """Builds directory cards with each club's current book.

        Args:
            clubs: Clubs to show.
            activity: Posts per club in the activity window.

        Returns:
            List of GetClubCard instances in the same order.
        """
        sessions = await self.discovery_repo.get_active_sessions([club.id for club in clubs])
        first_session = {}
        for reading_session in sessions:
            first_session.setdefault(reading_session.club_id, reading_session)
        works = await self.discovery_repo.get_works([s.work_id for s in first_session.values()])

        cards = []
        for club in clubs:
            card = GetClubCard(
                **to_get_club(club, self.storage.presigned_url(club.cover)).model_dump(),
                language_codes=language_codes(club.language),
                active_this_week=bool(activity.get(club.id)),
            )
            reading_session = first_session.get(club.id)
            work = works.get(reading_session.work_id) if reading_session else None
            if work:
                card.current_book = ClubCardBook(
                    work_id=work.id,
                    title=work.canonical_title,
                    author=work.authors[0].name if work.authors else None,
                    cover_url=work.cover_url,
                )
            cards.append(card)
        return cards

    async def get_books_reading_in_clubs(
            self,
            limit: int = 5
    ) -> list[GetBookReadingInClubs]:
        """Returns the books most listed clubs are reading now ("Klublarda hozir o'qilmoqda").

        Args:
            limit: Maximum number of books.

        Returns:
            List of GetBookReadingInClubs, most clubs first.
        """
        rows = await self.discovery_repo.get_works_read_in_clubs(limit)
        works = await self.discovery_repo.get_works([work_id for work_id, _ in rows])
        return [
            GetBookReadingInClubs(work=GetWork.model_validate(works[work_id]), club_count=count)
            for work_id, count in rows
            if work_id in works
        ]

    async def get_clubs_reading_work(
            self,
            work_id: int
    ) -> list[GetClubReadingWork]:
        """Returns the listed clubs reading a book now, with the stage each is on by date.

        Secret clubs are never included.

        Args:
            work_id: ID of the work.

        Returns:
            List of GetClubReadingWork, largest clubs first.

        Raises:
            WorkNotFoundError: When the work does not exist.
        """
        await self.work_manager.get_work_by_id(work_id)

        today = date.today()
        result = []
        for club, reading_session in await self.discovery_repo.get_clubs_reading_work(work_id):
            milestones = await self.discovery_repo.get_session_milestones(reading_session.id)
            current = next((m for m in milestones if m.target_date >= today), milestones[-1] if milestones else None)
            result.append(GetClubReadingWork(
                club_id=club.id,
                name=club.name,
                club_type=club.club_type,
                member_count=len(club.members),
                cover=self.storage.presigned_url(club.cover),
                cover_tone=club.cover_tone,
                stage_label=current.label if current else None,
            ))
        result.sort(key=lambda item: item.member_count, reverse=True)
        return result

    async def get_work_shelved_count(
            self,
            work_id: int
    ) -> GetWorkShelvedCount:
        """Counts the users who have a book on any of their shelves.

        Args:
            work_id: ID of the work.

        Returns:
            GetWorkShelvedCount payload.

        Raises:
            WorkNotFoundError: When the work does not exist.
        """
        await self.work_manager.get_work_by_id(work_id)
        return GetWorkShelvedCount(work_id=work_id, shelved_count=await self.discovery_repo.count_work_readers(work_id))

    async def get_clubs_list(
            self,
            filters: ClubPublicFilter,
    ) -> list[GetClub]:
        """Lists non-secret, non-archived clubs, optionally filtered and sorted.

        Args:
            filters: ClubPublicFilter with search and ordering criteria.

        Returns:
            List of GetClub payloads with presigned cover URLs.
        """
        clubs = await self.club_repo.get_clubs_list(filters)
        return [to_get_club(club, self.storage.presigned_url(club.cover)) for club in clubs]
