"""Catalog (FR-CAT): public book pages and search, Open Library caching, librarian curation, submissions, merge.

Librarian endpoints are for the librarian role only (contract-staff.ts).
"""

from datetime import timedelta

import httpx
import pytest
from sqlalchemy import func, select

from src.backend.catalog.books.models.book import Author, Edition, Genre, Work, WorkAuthor
from src.backend.catalog.books.services.external_catalog import OPEN_LIBRARY_PAGE_SIZE
from src.backend.catalog.librarian.models.librarian import LibrarianSubmission
from src.backend.clubs.voting.models.voting import PollCandidate, PollNomination, VotingPoll
from src.backend.core.time import utcnow_naive
from src.backend.library.progress.models.progress import ReadingPeriod
from src.backend.library.reviews.models.review import Review
from src.backend.library.shelf.models.shelf import Shelf, ShelfItem
from tests import factories

pytestmark = pytest.mark.integration

API = "/api/v1"
OPEN_LIBRARY = "https://openlibrary.org/search.json"
OL_PAGE = OPEN_LIBRARY_PAGE_SIZE
GOOGLE = "https://www.googleapis.com/books/v1/volumes/"


def headers(user):
    return factories.auth_headers(user)


async def count(db_session, model, *where) -> int:
    return await db_session.scalar(select(func.count()).select_from(model).where(*where))


async def shelf_of(db_session, user, name):
    return await db_session.scalar(select(Shelf).where(Shelf.user_id == user.id, Shelf.name == name))


async def shelve(db_session, user, work, name="want_to_read", **fields):
    item = ShelfItem(shelf_id=(await shelf_of(db_session, user, name)).id, work_id=work.id, **fields)
    db_session.add(item)
    await db_session.flush()
    return item


def ol_doc(key, title="Kitob", authors=("Muallif",), **fields):
    return {"key": key, "title": title, "author_name": list(authors), **fields}


def mock_open_library(router, docs, *, google_status=404, google_json=None):
    router.get(url__startswith=OPEN_LIBRARY).mock(return_value=httpx.Response(200, json={"docs": docs}))
    router.get(url__startswith=GOOGLE).mock(return_value=httpx.Response(google_status, json=google_json or {}))


# --------------------------------------------------------------------------- #
# Public book pages (open to guests)
# --------------------------------------------------------------------------- #

async def test_guest_reads_book_page_with_authors_genres_series(client, db_session):
    work = await factories.make_work(db_session, title="Mehrobdan chayon")
    author = Author(name="Abdulla Qodiriy")
    genre = Genre(name="Roman", slug="roman")
    db_session.add_all([author, genre])
    await db_session.flush()
    db_session.add(WorkAuthor(work_id=work.id, author_id=author.id))
    from src.backend.catalog.books.models.book import Series, WorkGenre, WorkSeries
    series = Series(name="Tarixiy")
    db_session.add(series)
    await db_session.flush()
    db_session.add_all([WorkGenre(work_id=work.id, genre_id=genre.id), WorkSeries(work_id=work.id, series_id=series.id)])
    await db_session.flush()

    page = await client.get(f"{API}/works/{work.id}")
    series_list = await client.get(f"{API}/works/{work.id}/series")

    assert page.status_code == 200, page.text
    assert [a["name"] for a in page.json()["authors"]] == ["Abdulla Qodiriy"]
    assert [g["slug"] for g in page.json()["genres"]] == ["roman"]
    assert [s["name"] for s in series_list.json()] == ["Tarixiy"]


async def test_work_genres_endpoint_lists_genres(client, db_session):
    work = await factories.make_work(db_session)
    genre = Genre(name="Roman", slug="roman-g")
    db_session.add(genre)
    await db_session.flush()
    from src.backend.catalog.books.models.book import WorkGenre
    db_session.add(WorkGenre(work_id=work.id, genre_id=genre.id))
    await db_session.flush()

    response = await client.get(f"{API}/works/{work.id}/genres")

    assert response.status_code == 200, response.text
    assert [g["slug"] for g in response.json()] == ["roman-g"]


async def test_unknown_work_returns_404(client):
    assert (await client.get(f"{API}/works/999999")).status_code == 404


async def test_book_page_shows_average_rating(client, db_session, user, other_user):
    work = await factories.make_work(db_session)
    await factories.make_review(db_session, user, work, rating=4.0)
    await factories.make_review(db_session, other_user, work, rating=5.0)

    body = (await client.get(f"{API}/works/{work.id}")).json()

    assert (body["average_rating"], body["ratings_count"]) == (4.5, 2)


async def test_primary_edition_cover_is_the_work_cover(client, db_session):
    work = await factories.make_work(db_session)
    await factories.make_edition(db_session, work, cover_url="https://img/other.jpg")
    await factories.make_edition(db_session, work, is_primary=True, cover_url="https://img/primary.jpg")

    assert (await client.get(f"{API}/works/{work.id}")).json()["cover_url"] == "https://img/primary.jpg"


async def test_search_with_enough_local_title_matches_does_not_call_open_library(client, db_session, block_outbound_http):
    for n in range(5):
        await factories.make_work(db_session, title=f"O'tkan kunlar {n}")
    route = block_outbound_http.get(url__startswith=OPEN_LIBRARY)

    response = await client.get(f"{API}/books/", params={"q": "kunlar"})

    assert response.json()["total_items"] == 5
    assert not route.called


async def test_few_local_matches_still_bring_open_library_results(client, db_session, block_outbound_http):
    await factories.make_work(db_session, title="Cruel Beauty")
    mock_open_library(block_outbound_http, [ol_doc("/works/OL50W", title="The Cruel Prince", authors=["Holly Black"])])

    titles = [w["canonical_title"] for w in (await client.get(f"{API}/books/", params={"q": "cruel"})).json()["items"]]

    assert sorted(titles) == ["Cruel Beauty", "The Cruel Prince"]


async def test_description_matches_do_not_stop_the_open_library_search(client, db_session, block_outbound_http):
    await factories.make_work(db_session, title=f"Boshqa kitob", description="A cruel winter")
    for n in range(5):
        await factories.make_work(db_session, title=f"Kitob {n}", description="cruel")
    mock_open_library(block_outbound_http, [ol_doc("/works/OL51W", title="The Cruel Prince", authors=["Holly Black"])])

    items = (await client.get(f"{API}/books/", params={"q": "cruel"})).json()["items"]

    assert items[0]["canonical_title"] == "The Cruel Prince"  # title match before description matches


async def test_typo_tolerant_matches_do_not_stop_the_open_library_search(client, db_session, block_outbound_http):
    for n in range(5):
        await factories.make_work(db_session, title=f"King {n}")  # "king" is close to "kingdom", but not it
    mock_open_library(block_outbound_http, [ol_doc("/works/OL52W", title="Crooked Kingdom", authors=["Leigh Bardugo"])])

    items = (await client.get(f"{API}/books/", params={"q": "kingdom"})).json()["items"]

    assert items[0]["canonical_title"] == "Crooked Kingdom"


async def test_imported_book_keeps_its_languages_and_a_clean_description(client, db_session, block_outbound_http):
    mock_open_library(block_outbound_http, [ol_doc(
        "/works/OL53W", title="Bygone Days", language=["eng", "uzb", "rus", "ger"],
        description="Novel by [Abdulla Qodiriy](https://openlibrary.org/authors/OL1A).\n\n----------\nContains:\n- [x](y)",
    )])

    await client.get(f"{API}/books/", params={"q": "bygone"})

    work = await db_session.scalar(select(Work).where(Work.canonical_title == "Bygone Days"))
    edition = await db_session.scalar(select(Edition).where(Edition.work_id == work.id))
    assert work.languages == ["uz", "ru", "en", "de"]
    assert (work.primary_language, edition.language) == ("en", "en")
    assert work.description == "Novel by Abdulla Qodiriy."


async def test_google_volume_language_is_the_edition_language(client, db_session, block_outbound_http):
    mock_open_library(block_outbound_http, [ol_doc("/works/OL54W", title="O'tkan kunlar", id_google=["G54"], language=["uzb"])],
                      google_status=200, google_json={"id": "G54", "volumeInfo": {"language": "uz", "description": "<p>Roman</p>"}})

    await client.get(f"{API}/books/", params={"q": "kunlar"})

    work = await db_session.scalar(select(Work).where(Work.canonical_title == "O'tkan kunlar"))
    assert (work.primary_language, work.languages, work.description) == ("uz", ["uz"], "Roman")


async def test_known_book_gets_its_languages_refreshed(client, db_session, block_outbound_http):
    work = await factories.make_work(db_session, title="Dune", primary_language="en")
    await factories.make_edition(db_session, work, open_library_id="/works/OL71W")
    mock_open_library(block_outbound_http, [ol_doc("/works/OL71W", title="Dune", language=["eng", "rus"])])

    await client.get(f"{API}/books/", params={"q": "dune"})

    await db_session.refresh(work)
    assert work.languages == ["ru", "en"]


async def test_open_library_is_asked_once_per_query(client, block_outbound_http):
    mock_open_library(block_outbound_http, [])

    for q in ["Nothing here", "nothing  HERE", "nothing here"]:
        assert (await client.get(f"{API}/books/", params={"q": q})).status_code == 200

    assert block_outbound_http.routes[0].call_count == 1


async def test_each_language_is_asked_separately(client, block_outbound_http):
    mock_open_library(block_outbound_http, [])

    await client.get(f"{API}/books/", params={"q": "nothing", "language": "eng"})
    await client.get(f"{API}/books/", params={"q": "nothing", "language": "rus"})

    assert block_outbound_http.routes[0].call_count == 2


async def test_short_queries_do_not_call_open_library(client, block_outbound_http):
    route = block_outbound_http.get(url__startswith=OPEN_LIBRARY)

    assert (await client.get(f"{API}/books/", params={"q": "i"})).status_code == 200
    assert not route.called


async def test_two_letter_titles_are_looked_up_on_open_library(client, block_outbound_http):
    mock_open_library(block_outbound_http, [ol_doc("/works/OL96W", title="It", authors=["Stephen King"])])

    items = (await client.get(f"{API}/books/", params={"q": "it"})).json()["items"]

    assert [w["canonical_title"] for w in items] == ["It"]
    params = block_outbound_http.routes[0].calls.last.request.url.params
    assert (params.get("title"), params.get("q")) == ("it", None)  # Open Library rejects q= under 3 characters


async def test_open_library_result_saves_its_popularity_and_ranks_by_it(client, db_session, block_outbound_http):
    mock_open_library(block_outbound_http, [
        ol_doc("/works/OL60W", title="Cruel King", authors=["Rina Kent"], readinglog_count=391),
        ol_doc("/works/OL61W", title="The Cruel Prince", authors=["Holly Black"], readinglog_count=5913),
        ol_doc("/works/OL62W", title="Cruel Crown", authors=["Victoria Aveyard"], readinglog_count=88),
    ])

    titles = [w["canonical_title"] for w in (await client.get(f"{API}/books/", params={"q": "cruel"})).json()["items"]]

    assert titles == ["The Cruel Prince", "Cruel King", "Cruel Crown"]
    saved = await db_session.scalar(select(Work.external_popularity).where(Work.canonical_title == "The Cruel Prince"))
    assert saved == 5913


async def test_known_book_gets_its_popularity_refreshed(client, db_session, block_outbound_http):
    work = await factories.make_work(db_session, title="Dune")
    await factories.make_edition(db_session, work, open_library_id="/works/OL70W")
    mock_open_library(block_outbound_http, [ol_doc("/works/OL70W", title="Dune", readinglog_count=1200)])

    await client.get(f"{API}/books/", params={"q": "dune"})

    await db_session.refresh(work)
    assert work.external_popularity == 1200
    assert await count(db_session, Work, Work.canonical_title == "Dune") == 1


async def test_results_repeating_each_other_are_saved_once(client, db_session, block_outbound_http):
    docs = [ol_doc("/works/OL80W", title="Twin", isbn=["111", "222"]), ol_doc("/works/OL81W", title="Twin copy", isbn=["222"])]
    mock_open_library(block_outbound_http, docs)

    response = await client.get(f"{API}/books/", params={"q": "twin"})

    assert response.status_code == 200, response.text
    assert response.json()["total_items"] == 1


async def test_many_isbns_do_not_mean_many_queries(client, db_session, block_outbound_http):
    from sqlalchemy import event
    statements = []
    docs = [ol_doc(f"/works/OL9{n}W", title=f"Many {n}", isbn=[f"97800000{n}{i:04d}" for i in range(500)]) for n in range(3)]
    mock_open_library(block_outbound_http, docs)
    engine = db_session.bind.sync_engine
    listener = lambda *args: statements.append(1)  # noqa: E731
    event.listen(engine, "before_cursor_execute", listener)
    try:
        response = await client.get(f"{API}/books/", params={"q": "many"})
    finally:
        event.remove(engine, "before_cursor_execute", listener)

    assert response.json()["total_items"] == 3
    assert len(statements) < 60  # was one query per ISBN (1,500+)


async def test_slow_google_does_not_block_saving(client, block_outbound_http):
    block_outbound_http.get(url__startswith=OPEN_LIBRARY).mock(
        return_value=httpx.Response(200, json={"docs": [ol_doc("/works/OL95W", title="Slow", id_google=["G9"], cover_i=7)]}))
    block_outbound_http.get(url__startswith=GOOGLE).mock(side_effect=httpx.ReadTimeout("slow"))

    items = (await client.get(f"{API}/books/", params={"q": "slow"})).json()["items"]

    assert [(w["canonical_title"], w["cover_url"]) for w in items] == [("Slow", "https://covers.openlibrary.org/b/id/7-L.jpg")]


def mock_open_library_pages(router, pages: dict[int, list[dict]], num_found: int):
    """Open Library answering page N with pages[N] (empty past the end) and a fixed numFound."""
    def answer(request):
        page = int(request.url.params.get("page", "1"))
        return httpx.Response(200, json={"docs": pages.get(page, []), "numFound": num_found})
    route = router.get(url__startswith=OPEN_LIBRARY).mock(side_effect=answer)
    router.get(url__startswith=GOOGLE).mock(return_value=httpx.Response(404, json={}))
    return route


def page_of(prefix, page, n=None):
    n = OL_PAGE if n is None else n
    return [ol_doc(f"/works/{prefix}{page}x{i}W", title=f"{prefix} book {page}-{i}", authors=[f"{prefix} {page}-{i}"])
            for i in range(n)]


async def test_search_more_brings_the_next_open_library_page(client, block_outbound_http):
    route = mock_open_library_pages(block_outbound_http, {1: page_of("Orbit", 1), 2: page_of("Orbit", 2)},
                                    num_found=OL_PAGE * 2 + 5)

    first = (await client.get(f"{API}/books/", params={"q": "orbit", "size": 100})).json()
    more = (await client.get(f"{API}/books/", params={"q": "orbit", "size": 100, "more": "true"})).json()

    assert (first["total_items"], first["can_search_more"]) == (OL_PAGE, True)
    assert (more["total_items"], more["can_search_more"]) == (OL_PAGE * 2, True)
    assert [call.request.url.params["page"] for call in route.calls] == ["1", "2"]


async def test_search_more_works_when_the_catalog_had_enough_matches(client, db_session, block_outbound_http):
    for n in range(5):
        await factories.make_work(db_session, title=f"Orbit local {n}")
    route = mock_open_library_pages(block_outbound_http, {1: page_of("Orbit", 1, n=3)}, num_found=3)

    first = (await client.get(f"{API}/books/", params={"q": "orbit"})).json()
    more = (await client.get(f"{API}/books/", params={"q": "orbit", "more": "true"})).json()

    assert (first["total_items"], first["can_search_more"]) == (5, True)
    assert (more["total_items"], more["can_search_more"]) == (8, False)  # Open Library has no more
    assert route.call_count == 1


async def test_search_more_skips_a_page_of_known_books(client, block_outbound_http):
    route = mock_open_library_pages(block_outbound_http, {1: page_of("Orbit", 1), 2: page_of("Orbit", 1), 3: page_of("Orbit", 3)},
                                    num_found=OL_PAGE * 4)

    await client.get(f"{API}/books/", params={"q": "orbit", "size": 100})
    more = (await client.get(f"{API}/books/", params={"q": "orbit", "size": 100, "more": "true"})).json()

    assert more["total_items"] == OL_PAGE * 2
    assert [call.request.url.params["page"] for call in route.calls] == ["1", "2", "3"]


async def test_search_more_stops_after_five_pages(client, block_outbound_http):
    route = mock_open_library_pages(block_outbound_http, {n: page_of("Orbit", n) for n in range(1, 8)}, num_found=500)

    body = (await client.get(f"{API}/books/", params={"q": "orbit", "size": 200})).json()
    for _ in range(6):
        body = (await client.get(f"{API}/books/", params={"q": "orbit", "size": 200, "more": "true"})).json()

    assert (body["total_items"], body["can_search_more"]) == (OL_PAGE * 5, False)
    assert route.call_count == 5


async def test_search_more_when_open_library_is_down_keeps_the_button(client, db_session, block_outbound_http):
    await factories.make_work(db_session, title="Orbit local")
    block_outbound_http.get(url__startswith=OPEN_LIBRARY).mock(side_effect=httpx.ConnectTimeout("down"))

    body = (await client.get(f"{API}/books/", params={"q": "orbit", "more": "true"})).json()

    assert (body["total_items"], body["can_search_more"]) == (1, True)


async def test_no_search_more_for_genre_filters_or_one_letter(client, db_session, block_outbound_http):
    route = block_outbound_http.get(url__startswith=OPEN_LIBRARY)

    with_genre = (await client.get(f"{API}/books/", params={"q": "orbit", "genre": "roman", "more": "true"})).json()
    one_letter = (await client.get(f"{API}/books/", params={"q": "o", "more": "true"})).json()

    assert (with_genre["can_search_more"], one_letter["can_search_more"]) == (False, False)
    assert not route.called


async def test_search_finds_books_by_author_name(client, db_session, block_outbound_http):
    # FR-CAT-03: search matches title, author, ISBN and series.
    work = await factories.make_work(db_session, title="Shaytanat")
    author = Author(name="Tohir Malik")
    db_session.add(author)
    await db_session.flush()
    db_session.add(WorkAuthor(work_id=work.id, author_id=author.id))
    await db_session.flush()
    mock_open_library(block_outbound_http, [])

    response = await client.get(f"{API}/books/", params={"q": "Tohir Malik"})

    assert [w["id"] for w in response.json()["items"]] == [work.id]


async def test_search_miss_caches_open_library_result(client, db_session, block_outbound_http):
    mock_open_library(block_outbound_http, [ol_doc("/works/OL1W", title="Dune", authors=["Frank Herbert"],
                                                   isbn=["9780441013593"], cover_i=42)])

    first = await client.get(f"{API}/books/", params={"q": "Dune"})
    second = await client.get(f"{API}/books/", params={"q": "Dune"})

    assert first.status_code == 200, first.text
    assert [w["canonical_title"] for w in first.json()["items"]] == ["Dune"]
    assert [a["name"] for a in first.json()["items"][0]["authors"]] == ["Frank Herbert"]
    assert first.json()["items"][0]["cover_url"] == "https://covers.openlibrary.org/b/id/42-L.jpg"
    assert block_outbound_http.routes[0].call_count == 1  # second search is served from the catalog
    assert second.json()["total_items"] == 1
    assert await count(db_session, Edition, Edition.isbn == "9780441013593") == 1


async def test_open_library_outage_returns_catalog_results_and_retries_later(client, db_session, block_outbound_http):
    await factories.make_work(db_session, title="Local nothing")
    route = block_outbound_http.get(url__startswith=OPEN_LIBRARY).mock(side_effect=httpx.ConnectTimeout("down"))

    response = await client.get(f"{API}/books/", params={"q": "nothing"})

    assert response.status_code == 200, response.text
    assert [w["canonical_title"] for w in response.json()["items"]] == ["Local nothing"]
    await client.get(f"{API}/books/", params={"q": "nothing"})
    assert route.call_count == 2  # a failed lookup is not remembered


async def test_results_sharing_a_google_volume_do_not_break_search(client, block_outbound_http):
    # Open Library often returns several works whose ISBNs resolve to the same Google Books volume.
    docs = [ol_doc("/works/OL10W", title="Kitob", id_google=["G1"]), ol_doc("/works/OL11W", title="Kitob 2", id_google=["G1"])]
    mock_open_library(block_outbound_http, docs, google_status=200, google_json={"id": "G1", "volumeInfo": {}})

    response = await client.get(f"{API}/books/", params={"q": "Kitob"})

    assert response.status_code == 200, response.text
    assert response.json()["total_items"] >= 1


async def test_repeated_author_name_in_open_library_result(client, block_outbound_http):
    mock_open_library(block_outbound_http, [ol_doc("/works/OL20W", title="Ikki", authors=["Bir Muallif", "Bir Muallif"])])

    response = await client.get(f"{API}/books/", params={"q": "Ikki"})

    assert response.status_code == 200, response.text


async def test_search_still_works_when_two_authors_share_a_name(client, db_session, block_outbound_http):
    db_session.add_all([Author(name="Ism Familiya"), Author(name="Ism Familiya")])  # librarians may create namesakes
    await db_session.flush()
    mock_open_library(block_outbound_http, [ol_doc("/works/OL30W", title="Namesake", authors=["Ism Familiya"])])

    response = await client.get(f"{API}/books/", params={"q": "Namesake"})

    assert response.status_code == 200, response.text


async def test_cached_result_with_known_isbn_is_not_duplicated(client, db_session, block_outbound_http):
    # FR-CAT-04: deduplicate by ISBN before creating records.
    work = await factories.make_work(db_session, title="Qum sayyorasi")
    await factories.make_edition(db_session, work, isbn="9780441013593")
    mock_open_library(block_outbound_http, [ol_doc("/works/OL40W", title="Dune", isbn=["9780441013593"])])

    await client.get(f"{API}/books/", params={"q": "Dune"})

    assert await count(db_session, Edition, Edition.isbn == "9780441013593") == 1


# --------------------------------------------------------------------------- #
# Librarian curation (FR-CAT-06)
# --------------------------------------------------------------------------- #

@pytest.mark.parametrize("role", ["user", "admin", "moderator"])
async def test_only_librarians_curate(client, db_session, role):
    actor = await factories.make_user(db_session, role=role)

    response = await client.post(f"{API}/librarian/work/", headers=headers(actor), json={"canonical_title": "X"})

    assert response.status_code == 403


async def test_librarian_builds_a_book_with_author_and_genre(client, librarian):
    h = headers(librarian)
    work = (await client.post(f"{API}/librarian/work/", headers=h, json={"canonical_title": "Kecha va kunduz"})).json()
    author = (await client.post(f"{API}/librarian/author/", headers=h, json={"name": "Cho'lpon"})).json()
    genre = (await client.post(f"{API}/librarian/genre/", headers=h, json={"name": "Roman", "slug": "roman-x"})).json()

    linked = await client.put(f"{API}/librarian/author/{author['id']}/work/add", headers=h,
                              json={"work_id": work["id"], "author_id": author["id"]})
    again = await client.put(f"{API}/librarian/author/{author['id']}/work/add", headers=h,
                             json={"work_id": work["id"], "author_id": author["id"]})
    await client.put(f"{API}/librarian/genre/{genre['id']}/work/add", headers=h,
                     json={"work_id": work["id"], "genre_id": genre["id"]})
    authors = (await client.get(f"{API}/works/{work['id']}/authors")).json()
    genres = (await client.get(f"{API}/works/{work['id']}/genres")).json()

    assert (linked.status_code, again.status_code) == (204, 409)
    assert [a["name"] for a in authors] == ["Cho'lpon"]
    assert [g["name"] for g in genres] == ["Roman"]


async def test_unlinking_author_from_work(client, db_session, librarian):
    work = await factories.make_work(db_session)
    author = Author(name="A")
    db_session.add(author)
    await db_session.flush()
    db_session.add(WorkAuthor(work_id=work.id, author_id=author.id))
    await db_session.flush()

    response = await client.put(f"{API}/librarian/author/{author.id}/work/{work.id}/remove", headers=headers(librarian))

    assert response.status_code == 204
    assert await count(db_session, WorkAuthor, WorkAuthor.work_id == work.id) == 0


async def test_add_author_route_uses_the_author_in_the_url(client, db_session, librarian):
    work = await factories.make_work(db_session)
    url_author, body_author = Author(name="In URL"), Author(name="In body")
    db_session.add_all([url_author, body_author])
    await db_session.flush()

    await client.put(f"{API}/librarian/author/{url_author.id}/work/add", headers=headers(librarian),
                     json={"work_id": work.id, "author_id": body_author.id})

    linked = await db_session.scalars(select(WorkAuthor.author_id).where(WorkAuthor.work_id == work.id))
    assert list(linked) == [url_author.id]


async def test_genre_slug_must_be_unique(client, db_session, librarian):
    db_session.add(Genre(name="Fantastika", slug="fantastika"))
    await db_session.flush()

    response = await client.post(f"{API}/librarian/genre/", headers=headers(librarian),
                                 json={"name": "Fantastika 2", "slug": "fantastika"})

    assert response.status_code == 409


async def test_new_primary_edition_replaces_the_old_one(client, db_session, librarian):
    work = await factories.make_work(db_session)
    old = await factories.make_edition(db_session, work, is_primary=True)
    old_id = old.id

    response = await client.post(f"{API}/librarian/edition/", headers=headers(librarian), json={
        "work_id": work.id, "title": "New", "language": "uz", "google_books_id": "g-new", "open_library_id": "ol-new",
        "is_primary": True})

    assert response.status_code == 201, response.text
    assert await db_session.scalar(select(Edition.is_primary).where(Edition.id == old_id)) is False
    assert await count(db_session, Edition, Edition.work_id == work.id, Edition.is_primary.is_(True)) == 1


async def test_edition_for_unknown_work_is_404(client, librarian):
    response = await client.post(f"{API}/librarian/edition/", headers=headers(librarian), json={
        "work_id": 999999, "title": "X", "language": "uz", "google_books_id": "g-x", "open_library_id": "ol-x"})

    assert response.status_code == 404


async def test_deleting_an_edition_keeps_readers_shelf_items(client, db_session, librarian, user):
    work = await factories.make_work(db_session)
    edition = await factories.make_edition(db_session, work)
    item = await shelve(db_session, user, work, "currently_reading", edition_id=edition.id)
    item_id = item.id

    response = await client.delete(f"{API}/librarian/edition/{edition.id}", headers=headers(librarian))

    assert response.status_code == 204
    assert await count(db_session, ShelfItem, ShelfItem.id == item_id) == 1  # the book stays on the shelf
    assert await db_session.scalar(select(ShelfItem.edition_id).where(ShelfItem.id == item_id)) is None


async def test_deleting_a_work_removes_it_from_the_catalog(client, db_session, librarian):
    work = await factories.make_work(db_session)
    work_id = work.id

    response = await client.delete(f"{API}/librarian/work/{work_id}", headers=headers(librarian))

    assert response.status_code == 204
    assert (await client.get(f"{API}/works/{work_id}")).status_code == 404


# --------------------------------------------------------------------------- #
# Merging duplicate works (FR-CAT-06)
# --------------------------------------------------------------------------- #

async def merge(client, librarian, target, source):
    return await client.put(f"{API}/librarian/work/{target.id}/merge", headers=headers(librarian),
                            json={"source_work_id": source.id})


async def test_merge_moves_shelves_reviews_editions_and_deletes_duplicate(client, db_session, librarian, user, other_user):
    target, source = await factories.make_work(db_session), await factories.make_work(db_session)
    target_id, source_id = target.id, source.id
    edition = await factories.make_edition(db_session, source)
    await shelve(db_session, user, source, "read")
    await factories.make_review(db_session, other_user, source, rating=3.0)
    edition_id = edition.id

    response = await merge(client, librarian, target, source)

    assert response.status_code == 200, response.text
    assert await count(db_session, Work, Work.id == source_id) == 0
    assert await db_session.scalar(select(Edition.work_id).where(Edition.id == edition_id)) == target_id
    assert await count(db_session, ShelfItem, ShelfItem.work_id == target_id) == 1
    assert await count(db_session, Review, Review.work_id == target_id) == 1


async def test_work_cannot_be_merged_into_itself(client, db_session, librarian):
    work = await factories.make_work(db_session)

    assert (await merge(client, librarian, work, work)).status_code == 409


async def test_merge_when_both_works_have_a_primary_edition(client, db_session, librarian):
    target, source = await factories.make_work(db_session), await factories.make_work(db_session)
    target_id = target.id
    await factories.make_edition(db_session, target, is_primary=True)
    await factories.make_edition(db_session, source, is_primary=True)

    response = await merge(client, librarian, target, source)

    assert response.status_code == 200, response.text
    assert await count(db_session, Edition, Edition.work_id == target_id, Edition.is_primary.is_(True)) == 1


async def test_merge_when_the_same_reader_reviewed_both_works(client, db_session, librarian, user):
    target, source = await factories.make_work(db_session), await factories.make_work(db_session)
    target_id, user_id = target.id, user.id
    await factories.make_review(db_session, user, target, rating=4.0)
    await factories.make_review(db_session, user, source, rating=2.0)

    response = await merge(client, librarian, target, source)

    assert response.status_code == 200, response.text
    assert await count(db_session, Review, Review.work_id == target_id, Review.user_id == user_id) == 1


async def test_merge_keeps_one_status_shelf_per_reader(client, db_session, librarian, user):
    # A book sits on one status shelf at a time (want / reading / read / DNF).
    target, source = await factories.make_work(db_session), await factories.make_work(db_session)
    target_id, user_id = target.id, user.id
    await shelve(db_session, user, target, "want_to_read")
    await shelve(db_session, user, source, "read")

    response = await merge(client, librarian, target, source)

    default_items = await count(db_session, ShelfItem, ShelfItem.work_id == target_id,
                                ShelfItem.shelf_id.in_(select(Shelf.id).where(Shelf.user_id == user_id,
                                                                               Shelf.is_default.is_(True))))
    assert response.status_code == 200, response.text
    assert default_items == 1


async def test_merge_keeps_poll_candidates_and_nominations(client, db_session, librarian, club_setup):
    target, source = await factories.make_work(db_session), await factories.make_work(db_session)
    target_id = target.id
    poll = VotingPoll(club_id=club_setup.club.id, created_by_id=club_setup.owner.id, title="Next",
                      status="active", closes_at=utcnow_naive() + timedelta(days=3))
    db_session.add(poll)
    await db_session.flush()
    db_session.add_all([PollCandidate(poll_id=poll.id, work_id=source.id),
                        PollNomination(poll_id=poll.id, work_id=source.id, nominated_by_id=club_setup.member.id)])
    await db_session.flush()
    poll_id = poll.id

    response = await merge(client, librarian, target, source)

    assert response.status_code == 200, response.text
    assert await count(db_session, PollCandidate, PollCandidate.poll_id == poll_id, PollCandidate.work_id == target_id) == 1
    assert await count(db_session, PollNomination, PollNomination.poll_id == poll_id) == 1


async def test_merge_keeps_reading_progress_of_moved_shelf_items(client, db_session, librarian, user):
    target, source = await factories.make_work(db_session), await factories.make_work(db_session)
    item = await shelve(db_session, user, source, "currently_reading")
    db_session.add(ReadingPeriod(shelf_item_id=item.id, started_at=utcnow_naive()))
    await db_session.flush()
    item_id = item.id

    await merge(client, librarian, target, source)

    assert await count(db_session, ReadingPeriod, ReadingPeriod.shelf_item_id == item_id) == 1


# --------------------------------------------------------------------------- #
# Submissions (FR-CAT-05)
# --------------------------------------------------------------------------- #

SUBMISSION = {"title": "Yangi kitob", "language": "uz", "author_name": "Yangi Muallif", "isbn": None}



async def test_submission_without_isbn_field(client, user):
    payload = {k: v for k, v in SUBMISSION.items() if k != "isbn"}  # "ISBN and cover optional"

    response = await client.post(f"{API}/submission/", headers=headers(user), json=payload)

    assert response.status_code == 201, response.text



async def test_librarian_approves_once(client, db_session, librarian, user):
    submission_id = (await client.post(f"{API}/submission/", headers=headers(user), json=SUBMISSION)).json()["id"]

    first = await client.put(f"{API}/librarian/submission/{submission_id}/approve", headers=headers(librarian))
    second = await client.put(f"{API}/librarian/submission/{submission_id}/reject", headers=headers(librarian))

    assert (first.status_code, second.status_code) == (204, 409)
    got = (await client.get(f"{API}/librarian/submission/{submission_id}", headers=headers(librarian))).json()
    assert (got["status"], got["reviewed_by_username"]) == ("approved", librarian.username)


async def test_submission_queue_filters_by_status(client, db_session, librarian, user):
    await client.post(f"{API}/submission/", headers=headers(user), json=SUBMISSION)
    db_session.add(LibrarianSubmission(submitted_by_id=user.id, title="Old", language="uz", author_name="X", status="rejected"))
    await db_session.flush()

    pending = await client.get(f"{API}/librarian/submission/", headers=headers(librarian), params={"status": "pending"})

    assert [s["title"] for s in pending.json()] == ["Yangi kitob"]




# --------------------------------------------------------------------------- #
# Submission lifecycle: hidden until approved, removed when rejected
# --------------------------------------------------------------------------- #

async def submit(client, user, **fields):
    return (await client.post(f"{API}/submission/", headers=headers(user), json={**SUBMISSION, **fields})).json()






async def test_admin_reads_the_librarian_queue_but_cannot_decide(client, db_session, admin, platform_moderator, user):
    body = await submit(client, user)

    listing = await client.get(f"{API}/librarian/submission/", headers=headers(admin))
    one = await client.get(f"{API}/librarian/submission/{body['id']}", headers=headers(admin))
    approve = await client.put(f"{API}/librarian/submission/{body['id']}/approve", headers=headers(admin))
    moderator = await client.get(f"{API}/librarian/submission/", headers=headers(platform_moderator))

    assert (listing.status_code, one.status_code, approve.status_code, moderator.status_code) == (200, 200, 403, 403)
    assert [s["id"] for s in listing.json()] == [body["id"]]


# --------------------------------------------------------------------------- #
# Merge: the reader keeps the later review and is told
# --------------------------------------------------------------------------- #

async def test_merge_keeps_the_later_review_with_its_comments_and_notifies(client, db_session, librarian, user, other_user):
    from src.backend.core.time import utcnow_naive as now
    from src.backend.library.reviews.models.review import ReviewComment, ReviewLike
    from src.backend.notifications.models.notification import Notification
    target, source = await factories.make_work(db_session, title="Kept"), await factories.make_work(db_session, title="Dup")
    target_id = target.id
    older = await factories.make_review(db_session, user, target, rating=2.0, text="older")
    newer = await factories.make_review(db_session, user, source, rating=5.0, text="newer")
    older.created_at, newer.created_at = now() - timedelta(days=5), now()
    db_session.add_all([ReviewComment(user_id=other_user.id, review_id=older.id, text="on older"),
                        ReviewLike(user_id=other_user.id, review_id=older.id),
                        ReviewLike(user_id=other_user.id, review_id=newer.id)])
    await db_session.flush()
    newer_id = newer.id

    response = await merge(client, librarian, target, source)

    assert response.status_code == 200, response.text
    kept = await db_session.scalar(select(Review).where(Review.user_id == user.id, Review.work_id == target_id))
    assert (kept.id, kept.text) == (newer_id, "newer")
    assert await count(db_session, ReviewComment, ReviewComment.review_id == newer_id) == 1
    assert await count(db_session, ReviewLike, ReviewLike.review_id == newer_id) == 1
    assert await count(db_session, Notification, Notification.user_id == user.id,
                       Notification.kind == "works_merged",
                       Notification.params == {"source": "Dup", "target": "Kept"}) == 1


async def test_merge_folds_votes_when_both_books_are_poll_candidates(client, db_session, librarian, club_setup):
    from src.backend.clubs.voting.models.voting import PollVote
    target, source = await factories.make_work(db_session), await factories.make_work(db_session)
    poll = VotingPoll(club_id=club_setup.club.id, created_by_id=club_setup.owner.id, title="Next",
                      status="active", closes_at=utcnow_naive() + timedelta(days=3))
    db_session.add(poll)
    await db_session.flush()
    on_target, on_source = PollCandidate(poll_id=poll.id, work_id=target.id), PollCandidate(poll_id=poll.id, work_id=source.id)
    db_session.add_all([on_target, on_source])
    await db_session.flush()
    db_session.add_all([PollVote(poll_id=poll.id, user_id=club_setup.member.id, candidate_id=on_source.id),
                        PollVote(poll_id=poll.id, user_id=club_setup.moderator.id, candidate_id=on_target.id)])
    await db_session.flush()
    poll_id, kept_id = poll.id, on_target.id

    response = await merge(client, librarian, target, source)

    assert response.status_code == 200, response.text
    assert await count(db_session, PollCandidate, PollCandidate.poll_id == poll_id) == 1
    assert await count(db_session, PollVote, PollVote.candidate_id == kept_id) == 2


# --------------------------------------------------------------------------- #
# Pagination, genre filter and sort
# --------------------------------------------------------------------------- #

async def test_works_are_paginated_and_sorted_by_title(client, db_session):
    for title in ("Gamma", "Alfa", "Beta"):
        await factories.make_work(db_session, title=title)

    first = (await client.get(f"{API}/works/", params={"sort": "title", "size": 2})).json()
    second = (await client.get(f"{API}/works/", params={"sort": "title", "size": 2, "page": 2})).json()

    assert [w["canonical_title"] for w in first["items"]] == ["Alfa", "Beta"]
    assert (first["total_items"], first["has_next_page"]) == (3, True)
    assert [w["canonical_title"] for w in second["items"]] == ["Gamma"]


async def test_works_filter_by_genre_and_sort_by_rating(client, db_session, user, other_user):
    from src.backend.catalog.books.models.book import WorkGenre
    genre = Genre(name="Detektiv", slug="detektiv")
    db_session.add(genre)
    await db_session.flush()
    low, high = await factories.make_work(db_session), await factories.make_work(db_session)
    await factories.make_work(db_session)  # outside the genre
    db_session.add_all([WorkGenre(work_id=low.id, genre_id=genre.id), WorkGenre(work_id=high.id, genre_id=genre.id)])
    await factories.make_review(db_session, user, low, rating=2.0)
    await factories.make_review(db_session, user, high, rating=5.0)
    await db_session.flush()

    body = (await client.get(f"{API}/works/", params={"genre": "detektiv", "sort": "rating"})).json()

    assert [w["id"] for w in body["items"]] == [high.id, low.id]


async def test_page_size_is_capped(client):
    assert (await client.get(f"{API}/works/", params={"size": 201})).status_code == 422
    assert (await client.get(f"{API}/books/", params={"size": 201})).status_code == 422
    assert (await client.get(f"{API}/editions/", params={"size": 201})).status_code == 422


async def test_editions_are_paginated(client, db_session):
    work = await factories.make_work(db_session)
    for _ in range(3):
        await factories.make_edition(db_session, work)

    body = (await client.get(f"{API}/editions/", params={"work_id": work.id, "size": 2})).json()

    assert (len(body["items"]), body["total_items"], body["has_next_page"]) == (2, 3, True)


async def test_link_routes_accept_a_body_without_the_entity_id(client, db_session, librarian):
    from src.backend.catalog.books.models.book import Series, WorkSeries
    work = await factories.make_work(db_session)
    series = Series(name="S")
    db_session.add(series)
    await db_session.flush()

    response = await client.put(f"{API}/librarian/series/{series.id}/work/add", headers=headers(librarian),
                                json={"work_id": work.id, "sequence_number": 2})

    assert response.status_code == 204
    assert await count(db_session, WorkSeries, WorkSeries.series_id == series.id, WorkSeries.work_id == work.id) == 1


async def test_genre_slug_can_be_kept_when_renaming(client, db_session, librarian):
    genre = Genre(name="Eski", slug="eski-slug")
    db_session.add(genre)
    await db_session.flush()

    response = await client.put(f"{API}/librarian/genre/{genre.id}", headers=headers(librarian),
                                json={"name": "Yangi", "slug": "eski-slug"})

    assert response.status_code == 204


@pytest.mark.parametrize("contact, expected", [(None, "BookClub/1.0"), ("books@example.org", "BookClub/1.0 (books@example.org)")])
async def test_open_library_user_agent_comes_from_settings(client, block_outbound_http, monkeypatch, contact, expected):
    from src.backend.core.settings import settings
    monkeypatch.setattr(settings, "OPEN_LIBRARY_CONTACT_EMAIL", contact)
    route = block_outbound_http.get(url__startswith=OPEN_LIBRARY).mock(return_value=httpx.Response(200, json={"docs": []}))

    await client.get(f"{API}/books/", params={"q": "nothing here"})

    assert route.calls.last.request.headers["user-agent"] == expected


# --------------------------------------------------------------------------- #
# Submission lifecycle: nothing is added until a librarian approves
# --------------------------------------------------------------------------- #

async def notifications_of(db_session, user):
    from src.backend.notifications.models.notification import Notification
    return list(await db_session.scalars(select(Notification).where(Notification.user_id == user.id)))


async def test_submission_adds_nothing_to_shelves_or_catalog(client, db_session, user):
    works_before = await count(db_session, Work)

    response = await client.post(f"{API}/submission/", headers=headers(user), json=SUBMISSION)

    assert response.status_code == 201, response.text
    body = response.json()
    assert (body["status"], body["resulting_work_id"], body["submitted_by_username"]) == ("pending", None, user.username)
    assert await count(db_session, Work) == works_before
    assert await count(db_session, ShelfItem, ShelfItem.shelf_id.in_(select(Shelf.id).where(Shelf.user_id == user.id))) == 0


async def test_approval_creates_the_book_and_sends_a_link(client, db_session, librarian, user):
    body = await submit(client, user, title="Yangi roman", isbn="9789943000000", cover_url="https://img/c.jpg")

    response = await client.put(f"{API}/librarian/submission/{body['id']}/approve", headers=headers(librarian))

    assert response.status_code == 204, response.text
    got = (await client.get(f"{API}/librarian/submission/{body['id']}", headers=headers(librarian))).json()
    work_id = got["resulting_work_id"]
    page = (await client.get(f"{API}/works/{work_id}")).json()
    assert (got["status"], page["canonical_title"], page["cover_url"]) == ("approved", "Yangi roman", "https://img/c.jpg")
    assert [a["name"] for a in page["authors"]] == ["Yangi Muallif"]
    assert await count(db_session, Edition, Edition.work_id == work_id, Edition.isbn == "9789943000000") == 1
    [note] = await notifications_of(db_session, user)
    assert (note.kind, note.params, note.object_type, note.object_id) == (
        "submission_approved", {"book": "Yangi roman"}, "work", work_id)
    assert note.title == "«Yangi roman» katalogga qo'shildi"
    assert await count(db_session, ShelfItem, ShelfItem.work_id == work_id) == 0  # not shelved automatically


async def test_approval_can_link_to_an_existing_book(client, db_session, librarian, user):
    existing = await factories.make_work(db_session, title="Asl kitob")
    existing_id = existing.id
    works_before = await count(db_session, Work)
    body = await submit(client, user)

    response = await client.put(f"{API}/librarian/submission/{body['id']}/approve", headers=headers(librarian),
                                json={"resulting_work_id": existing_id})

    assert response.status_code == 204, response.text
    assert await count(db_session, Work) == works_before
    got = (await client.get(f"{API}/librarian/submission/{body['id']}", headers=headers(librarian))).json()
    assert got["resulting_work_id"] == existing_id
    [note] = await notifications_of(db_session, user)
    assert (note.object_type, note.object_id) == ("work", existing_id)


async def test_approval_to_an_unknown_book_is_404_and_keeps_it_pending(client, db_session, librarian, user):
    body = await submit(client, user)

    response = await client.put(f"{API}/librarian/submission/{body['id']}/approve", headers=headers(librarian),
                                json={"resulting_work_id": 999999})

    assert response.status_code == 404
    got = (await client.get(f"{API}/librarian/submission/{body['id']}", headers=headers(librarian))).json()
    assert got["status"] == "pending"


async def test_rejection_tells_the_submitter_without_a_link(client, db_session, librarian, user):
    body = await submit(client, user)

    response = await client.put(f"{API}/librarian/submission/{body['id']}/reject", headers=headers(librarian))

    assert response.status_code == 204
    [note] = await notifications_of(db_session, user)
    assert (note.kind, note.params, note.object_type) == ("submission_rejected", {"book": "Yangi kitob"}, None)


async def test_set_work_relinks_only_approved_submissions(client, db_session, librarian, user):
    body = await submit(client, user)
    other = await factories.make_work(db_session)
    other_id = other.id

    pending = await client.put(f"{API}/librarian/submission/{body['id']}/set-work", headers=headers(librarian),
                               json={"resulting_work_id": other_id})
    await client.put(f"{API}/librarian/submission/{body['id']}/approve", headers=headers(librarian))
    approved = await client.put(f"{API}/librarian/submission/{body['id']}/set-work", headers=headers(librarian),
                                json={"resulting_work_id": other_id})

    assert (pending.status_code, approved.status_code) == (409, 204)
    got = (await client.get(f"{API}/librarian/submission/{body['id']}", headers=headers(librarian))).json()
    assert got["resulting_work_id"] == other_id

