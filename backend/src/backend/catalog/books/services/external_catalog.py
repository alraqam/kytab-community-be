import asyncio
import logging
import re
from collections import defaultdict

import httpx
from redis.exceptions import RedisError
from sqlalchemy import update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.catalog.books.models.book import Work
from src.backend.catalog.books.repository.author import AuthorRepository
from src.backend.catalog.books.repository.edition import EditionRepository
from src.backend.catalog.books.repository.genre import GenreRepository
from src.backend.catalog.books.repository.work import WorkRepository
from src.backend.catalog.books.services.description import clean_description
from src.backend.catalog.books.services.languages import normalize_language, normalize_languages
from src.backend.core.exceptions import ServiceUnavailable
from src.backend.core.redis import redis_client
from src.backend.core.settings import settings

logger = logging.getLogger(__name__)

GOOGLE_BOOKS_URL = "https://www.googleapis.com/books/v1/volumes/"
OPEN_LIBRARY_URL = "https://openlibrary.org/search.json?"
DEFAULT_LANGUAGE = "eng"

OPEN_LIBRARY_FIELDS = (
    "key,title,author_name,description,first_publish_year,number_of_pages_median,id_google,isbn,cover_i,"
    "readinglog_count,language"
)
# Open Library answers a query it has not seen in 3-6 s (sometimes much longer); past this the search
# returns the catalog's own results, and the next search for the same text tries again.
OPEN_LIBRARY_TIMEOUT = httpx.Timeout(6.0, connect=3.0)
# "Search more" is an explicit click with a spinner: it may wait longer.
OPEN_LIBRARY_MORE_TIMEOUT = httpx.Timeout(15.0, connect=3.0)
# Google Books only adds details (cover, description, categories) to a result: never wait long for it.
GOOGLE_TIMEOUT = httpx.Timeout(3.0, connect=2.0)

# Open Library is asked only for queries at least this long (shorter ones are half-typed words)...
MIN_QUERY_LENGTH = 2
# ...and only when the catalog has fewer title/author matches than this.
ENOUGH_LOCAL_MATCHES = 5
# Open Library's general search (q=) needs this many characters; shorter queries search titles.
OPEN_LIBRARY_MIN_GENERAL_QUERY = 3
# Results per Open Library page (the first search and each "search more" bring this many).
OPEN_LIBRARY_PAGE_SIZE = 15
# Google Books lookups running at the same time.
GOOGLE_CONCURRENCY = 10
# "Search more" goes at most this many Open Library pages deep for a query (100 books).
MAX_OPEN_LIBRARY_PAGES = 5
# One "search more" request reads at most this many pages, skipping pages with only known books.
PAGES_PER_MORE_REQUEST = 2
# What was looked up for a query on Open Library is remembered for this long.
SEARCHED_TTL_SECONDS = 7 * 24 * 3600
# While one request imports a query, others with the same query use the catalog as it is.
IMPORT_LOCK_SECONDS = 60


def _user_agent() -> str:
    """User-Agent for Open Library, with the contact address from settings when one is set."""
    contact = settings.OPEN_LIBRARY_CONTACT_EMAIL
    return f"BookClub/1.0 ({contact})" if contact else "BookClub/1.0"


async def fetch_open_library_page(
        query: str,
        language: str = DEFAULT_LANGUAGE,
        page: int = 1,
        timeout: httpx.Timeout = OPEN_LIBRARY_TIMEOUT,
) -> tuple[list[dict], int]:
    """Fetches one page (OPEN_LIBRARY_PAGE_SIZE results) of an Open Library search.

    Args:
        query: Search string (title, author, or keyword).
        language: ISO 639-2 language code to restrict results to (e.g. "eng", "rus", "uzb").
        page: 1-based page number.
        timeout: How long to wait for Open Library.

    Returns:
        The page's raw book documents, in Open Library's relevance order, and the total number of
        results Open Library has for the query.

    Raises:
        ServiceUnavailable: When Open Library cannot be reached, fails or times out.
    """
    # Open Library rejects shorter general queries (422) but takes them as a title ("It").
    search_field = "q" if len(query) >= OPEN_LIBRARY_MIN_GENERAL_QUERY else "title"
    try:
        async with httpx.AsyncClient() as client:
            response = await client.get(
                OPEN_LIBRARY_URL,
                params={
                    search_field: query,
                    "lang": language,
                    "limit": OPEN_LIBRARY_PAGE_SIZE,
                    "page": page,
                    "fields": OPEN_LIBRARY_FIELDS,
                },
                headers={"User-Agent": _user_agent()},
                timeout=timeout,
            )
            response.raise_for_status()
            data = response.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise ServiceUnavailable("Open Library is not reachable right now, please try again later.") from exc

    docs = data.get("docs", [])
    num_found = data.get("numFound")
    return docs, num_found if isinstance(num_found, int) else len(docs)


async def fetch_from_open_library(query: str, language: str = DEFAULT_LANGUAGE) -> list[dict]:
    """The first page of an Open Library search (see fetch_open_library_page)."""
    docs, _ = await fetch_open_library_page(query, language)
    return docs


async def fetch_from_google(ol_item: dict, client: httpx.AsyncClient) -> dict | None:
    """Fetches additional book data from Google Books using a Google ID or ISBN.

    Args:
        ol_item: Open Library book document with optional id_google and isbn fields.
        client: Shared async HTTP client.

    Returns:
        Google Books API response dict for the first match, or None if not found
        or if Google Books cannot be reached (enrichment is best-effort and must
        not block caching the Open Library result).
    """
    try:
        google_ids = ol_item.get("id_google", [])
        if google_ids:
            resp = await client.get(
                f"{GOOGLE_BOOKS_URL}{google_ids[0]}",
                params={"key": settings.GOOGLE_BOOKS_API_KEY},
                timeout=GOOGLE_TIMEOUT,
            )
            if resp.status_code == 200:
                return resp.json()

        isbn = ol_item.get("isbn", [None])[0]
        if isbn:
            resp = await client.get(
                GOOGLE_BOOKS_URL,
                params={"q": f"isbn:{isbn}", "key": settings.GOOGLE_BOOKS_API_KEY},
                timeout=GOOGLE_TIMEOUT,
            )
            if resp.status_code == 200:
                items = resp.json().get("items", [])
                if items:
                    return items[0]
    except (httpx.HTTPError, ValueError):
        return None

    return None


async def _fetch_google_all(ol_items: list[dict]) -> list[dict | None]:
    """Google Books data for each item, fetched in parallel (GOOGLE_CONCURRENCY at a time) over one client."""
    if not ol_items:
        return []
    limit = asyncio.Semaphore(GOOGLE_CONCURRENCY)

    async def one(item: dict, client: httpx.AsyncClient) -> dict | None:
        async with limit:
            return await fetch_from_google(item, client)

    async with httpx.AsyncClient() as client:
        return list(await asyncio.gather(*(one(item, client) for item in ol_items)))


def _slugify(name: str) -> str:
    """Converts a genre/category name into a URL-safe slug."""
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def _popularity(ol_item: dict) -> int:
    """Readers on Open Library (people who shelved the book there)."""
    value = ol_item.get("readinglog_count")
    return value if isinstance(value, int) and value > 0 else 0


def _main_language(languages: list[str]) -> str | None:
    """A guess at the book's own language from its editions' languages: the only one, else English
    (most multi-language books on Open Library are English books and their translations), else the first."""
    if len(languages) == 1:
        return languages[0]
    if "en" in languages:
        return "en"
    return languages[0] if languages else None


def _author_set(names) -> set[str]:
    return {name.strip().lower() for name in names if name and name.strip()}


async def _link_authors(ol_item: dict, work_id: int, author_repo: AuthorRepository) -> None:
    """Gets-or-creates each Open Library author name and links it to the work."""
    for name in dict.fromkeys(ol_item.get("author_name", [])):  # Open Library sometimes repeats a name
        author = await author_repo.get_author_by_name(name) or await author_repo.create_author(name=name)
        await author_repo.add_author_to_work(work_id, author.id)


async def _link_genres(genre_names: list[str], work_id: int, genre_repo: GenreRepository) -> None:
    """Gets-or-creates each Google Books category and links it to the work."""
    seen_slugs: set[str] = set()
    for name in genre_names:
        slug = _slugify(name)
        if not slug or slug in seen_slugs:
            continue
        seen_slugs.add(slug)
        genre = await genre_repo.get_genre_by_slug(slug) or await genre_repo.create_genre(name=name, slug=slug)
        await genre_repo.add_genre_to_work(work_id, genre.id)


class _DuplicateIndex:
    """Finds which results are already in the catalog, or repeat an earlier result in the same batch (FR-CAT-04).

    A result matches on its Open Library ID, then on any of its ISBNs, then on the same title
    (case-insensitive) with at least one author of the same name. Catalog rows are loaded with
    three queries for the whole batch. A match is ("work", work_id) or ("new", index in the batch).
    """

    def __init__(self) -> None:
        self.by_key: dict[str, tuple] = {}
        self.by_isbn: dict[str, tuple] = {}
        self.by_title: dict[str, list[tuple[tuple, set[str]]]] = defaultdict(list)

    @classmethod
    async def load(cls, ol_items: list[dict], work_repo: WorkRepository, edition_repo: EditionRepository):
        index = cls()
        keys = [item["key"] for item in ol_items if item.get("key")]
        isbns = list(dict.fromkeys(isbn for item in ol_items for isbn in item.get("isbn", [])))
        for edition in await edition_repo.get_editions_by_open_library_ids(keys):
            index.by_key[edition.open_library_id] = ("work", edition.work_id)
        for edition in await edition_repo.get_editions_by_isbns(isbns):  # oldest first: keep the first per ISBN
            index.by_isbn.setdefault(edition.isbn, ("work", edition.work_id))
        for work in await work_repo.get_works_by_titles([item.get("title", "") for item in ol_items]):
            authors = _author_set(author.name for author in work.authors)
            index.by_title[work.canonical_title.strip().lower()].append((("work", work.id), authors))
        return index

    def find(self, ol_item: dict) -> tuple | None:
        if ol_item.get("key") in self.by_key:
            return self.by_key[ol_item["key"]]
        for isbn in ol_item.get("isbn", []):
            if isbn in self.by_isbn:
                return self.by_isbn[isbn]
        authors = _author_set(ol_item.get("author_name", []))
        for match, work_authors in self.by_title.get(ol_item.get("title", "").strip().lower(), []):
            if authors & work_authors:
                return match
        return None

    def add(self, ol_item: dict, match: tuple) -> None:
        if ol_item.get("key"):
            self.by_key.setdefault(ol_item["key"], match)
        for isbn in ol_item.get("isbn", []):
            self.by_isbn.setdefault(isbn, match)
        title = ol_item.get("title", "").strip().lower()
        self.by_title[title].append((match, _author_set(ol_item.get("author_name", []))))


async def cache_works(
        ol_items: list[dict],
        session: AsyncSession,
        language: str = DEFAULT_LANGUAGE,
) -> int:
    """Persists Open Library search results as Works with a primary Edition each,
    enriched with Google Books data (cover, description, categories) where available.

    Results already in the catalog (or repeated within the batch) are not created again; their
    Open Library popularity is refreshed instead. Google Books is asked only for new results, all
    at once. One commit covers everything.

    Args:
        ol_items: Open Library book documents.
        session: Async SQLAlchemy session.
        language: Language code stored as the work's primary language and the edition's language
            (e.g. "eng", "rus", "uzb" per the catalog's multi-language requirement).

    Returns:
        How many new works were added.
    """
    work_repo = WorkRepository(session)
    edition_repo = EditionRepository(session)
    author_repo = AuthorRepository(session)
    genre_repo = GenreRepository(session)

    duplicates = await _DuplicateIndex.load(ol_items, work_repo, edition_repo)
    new_items: list[dict] = []
    popularity: dict[tuple, int] = {}
    known_languages: dict[int, list[str]] = {}
    for item in ol_items:
        match = duplicates.find(item)
        if match is None:
            match = ("new", len(new_items))
            new_items.append(item)
            duplicates.add(item, match)
        elif duplicates.by_key.get(item.get("key")) == match and item.get("language"):
            # The same Open Library work we imported before: its language list can be refreshed too.
            known_languages[match[1]] = normalize_languages(item["language"])
        popularity[match] = max(popularity.get(match, 0), _popularity(item))

    for (kind, work_id), value in popularity.items():
        if kind != "work":
            continue
        values = {"external_popularity": value} if value else {}
        if work_id in known_languages:
            values["languages"] = known_languages[work_id]
        if values:
            await session.execute(update(Work).where(Work.id == work_id).values(**values))

    google_results = await _fetch_google_all(new_items)
    found_google_ids = [data["id"] for data in google_results if data and data.get("id")]
    used_google_ids = await edition_repo.get_existing_google_ids(found_google_ids)

    for index, (item, google_data) in enumerate(zip(new_items, google_results)):
        cover_url = None
        description = None
        genre_names: list[str] = []
        google_id = None
        edition_language = None

        if google_data:
            google_id = google_data.get("id")
            info = google_data.get("volumeInfo", {})
            cover_url = info.get("imageLinks", {}).get("thumbnail")
            genre_names = info.get("categories", [])
            description = clean_description(info.get("description"))
            edition_language = normalize_language(info.get("language"))  # the language of this very volume

        if not description:
            description = clean_description(item.get("description"))

        languages = normalize_languages(item.get("language", []))
        if edition_language and edition_language not in languages:
            languages = normalize_languages([*languages, edition_language])
        primary_language = edition_language or _main_language(languages) or normalize_language(language)

        if not cover_url and item.get("cover_i"):
            cover_url = f"https://covers.openlibrary.org/b/id/{item['cover_i']}-L.jpg"

        isbn_list = item.get("isbn", [])
        isbn = next((i for i in isbn_list if len(i) == 13), None) or (isbn_list[0] if isbn_list else None)
        title = item.get("title", "")
        open_library_id = item.get("key", "")

        if google_id in used_google_ids:
            # Several Open Library works can resolve to one Google volume; the id is unique per edition.
            google_id = None
        if google_id:
            used_google_ids.add(google_id)

        work = await work_repo.create_work(canonical_title=title, description=description, primary_language=primary_language)
        work.external_popularity = popularity[("new", index)]
        work.languages = languages or None
        await edition_repo.create_edition(
            work_id=work.id,
            title=title,
            language=primary_language,
            google_books_id=google_id or f"ol:{open_library_id}",
            open_library_id=open_library_id,
            published_year=item.get("first_publish_year"),
            pages_count=item.get("number_of_pages_median"),
            isbn=isbn,
            cover_url=cover_url,
            is_primary=True,
        )
        await _link_authors(item, work.id, author_repo)
        await _link_genres(genre_names, work.id, genre_repo)

    await session.commit()
    return len(new_items)


class _SearchState:
    """What was looked up on Open Library for one query and language, kept in Redis.

    The value is "<pages read>:<1 if Open Library has no more results else 0>". A separate lock key
    stops two requests from importing the same query at the same moment. Redis being down never
    breaks a search: the lookup just is not remembered.
    """

    def __init__(self, query: str, language: str) -> None:
        self.key = f"catalog:open-library-search:{language}:{' '.join(query.lower().split())}"
        self.lock_key = f"{self.key}:lock"

    async def read(self) -> tuple[int, bool] | None:
        """(pages read, no more results), or None when the query was not looked up (or Redis is down)."""
        try:
            value = await redis_client.get(self.key)
        except RedisError:
            logger.warning("Redis unavailable: Open Library lookups are not remembered", exc_info=True)
            return None
        if not value:
            return None
        pages, _, exhausted = value.partition(":")
        return (int(pages), exhausted == "1") if pages.isdigit() else None

    async def save(self, pages: int, exhausted: bool) -> None:
        try:
            await redis_client.set(self.key, f"{pages}:{int(exhausted)}", ex=SEARCHED_TTL_SECONDS)
        except RedisError:
            pass

    async def lock(self) -> bool:
        """True when this request may import (it holds the lock, or Redis is down)."""
        try:
            return bool(await redis_client.set(self.lock_key, "1", nx=True, ex=IMPORT_LOCK_SECONDS))
        except RedisError:
            return True

    async def unlock(self) -> None:
        try:
            await redis_client.delete(self.lock_key)
        except RedisError:
            pass


async def _import_pages(session: AsyncSession, query: str, language: str, state: _SearchState,
                        first_page: int, max_pages: int,
                        timeout: httpx.Timeout = OPEN_LIBRARY_TIMEOUT) -> bool:
    """Imports Open Library pages from first_page on, stopping after the first page that adds a book
    (or after max_pages, the last page, or MAX_OPEN_LIBRARY_PAGES). Saves the state; holds no lock.

    Returns:
        True when at least one page was read (the caller should search the catalog again).
    """
    page = first_page - 1
    exhausted = False
    read_any = False
    while page < first_page - 1 + max_pages and page < MAX_OPEN_LIBRARY_PAGES and not exhausted:
        try:
            docs, num_found = await fetch_open_library_page(query, language, page + 1, timeout)
        except ServiceUnavailable:
            logger.warning("Open Library search failed for %r; showing catalog results only", query, exc_info=True)
            break
        page += 1
        read_any = True
        exhausted = not docs or num_found <= page * OPEN_LIBRARY_PAGE_SIZE
        try:
            added = await cache_works(docs, session, language)
        except IntegrityError:
            # Another request saved one of these books at the same moment: its copy is in the catalog.
            await session.rollback()
            logger.warning("Open Library import for %r raced another import", query, exc_info=True)
            added = 0
        if added:
            break
    if read_any:
        await state.save(page, exhausted)
    return read_any


async def search_open_library_once(session: AsyncSession, query: str, language: str = DEFAULT_LANGUAGE) -> bool:
    """Adds Open Library's first results for a query to the catalog, when the catalog needs them.

    Open Library is asked when the query has at least MIN_QUERY_LENGTH characters, the catalog has
    fewer than ENOUGH_LOCAL_MATCHES title/author matches, and the same query (per language) was not
    looked up in the last SEARCHED_TTL_SECONDS. If Open Library fails, nothing is remembered, so the
    next search tries again; the caller keeps the catalog's own results.

    Args:
        session: Async SQLAlchemy session.
        query: Search text.
        language: Open Library language code.

    Returns:
        True when Open Library was read (the caller should search the catalog again).
    """
    query = query.strip()
    if len(query) < MIN_QUERY_LENGTH:
        return False
    state = _SearchState(query, language)
    if await state.read() is not None:
        return False
    if await WorkRepository(session).count_title_or_author_matches(query) >= ENOUGH_LOCAL_MATCHES:
        return False
    if not await state.lock():
        return False  # another request is importing this query right now
    try:
        return await _import_pages(session, query, language, state, first_page=1, max_pages=1)
    finally:
        await state.unlock()


async def search_open_library_more(session: AsyncSession, query: str, language: str = DEFAULT_LANGUAGE) -> bool:
    """"Search more": adds the next Open Library results for a query (whatever the catalog already has).

    Reads up to PAGES_PER_MORE_REQUEST pages after the ones already read, stopping at the first page
    that adds a book, and never past MAX_OPEN_LIBRARY_PAGES.

    Args:
        session: Async SQLAlchemy session.
        query: Search text.
        language: Open Library language code.

    Returns:
        True when Open Library was read (the caller should search the catalog again).
    """
    query = query.strip()
    if len(query) < MIN_QUERY_LENGTH:
        return False
    state = _SearchState(query, language)
    pages, exhausted = await state.read() or (0, False)
    if exhausted or pages >= MAX_OPEN_LIBRARY_PAGES:
        return False
    if not await state.lock():
        return False
    try:
        return await _import_pages(session, query, language, state, first_page=pages + 1,
                                   max_pages=PAGES_PER_MORE_REQUEST, timeout=OPEN_LIBRARY_MORE_TIMEOUT)
    finally:
        await state.unlock()


async def can_search_more(query: str | None, language: str = DEFAULT_LANGUAGE) -> bool:
    """Whether "search more" could still bring new Open Library results for the query."""
    query = (query or "").strip()
    if len(query) < MIN_QUERY_LENGTH:
        return False
    pages, exhausted = await _SearchState(query, language).read() or (0, False)
    return not exhausted and pages < MAX_OPEN_LIBRARY_PAGES
