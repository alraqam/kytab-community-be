"""Catalog search (FR-CAT-03): diacritics and apostrophes, Cyrillic and Latin, typos, ISBN, series."""

import pytest
from sqlalchemy import select, text

from src.backend.catalog.books.models.book import Author, Series, WorkAuthor, WorkSeries
from tests import factories

pytestmark = pytest.mark.integration

API = "/api/v1"


async def search(client, q):
    return [w["canonical_title"] for w in (await client.get(f"{API}/works/", params={"q": q})).json()["items"]]


async def with_author(db_session, title, author_name):
    work = await factories.make_work(db_session, title=title)
    author = await db_session.scalar(select(Author).where(Author.name == author_name))
    if author is None:
        author = Author(name=author_name)
        db_session.add(author)
        await db_session.flush()
    db_session.add(WorkAuthor(work_id=work.id, author_id=author.id))
    await db_session.flush()
    return work


@pytest.mark.parametrize("raw, expected", [
    ("O‘tkan kunlar", "otkan kunlar"),
    ("Oʻtkan  kunlar!", "otkan kunlar"),
    ("Ўткан кунлар", "otkan kunlar"),
    ("Шайтанат", "shaytanat"),
    ("Ғаройиб ҳикоялар", "garoyib hikoyalar"),
    ("Война и мир", "voyna i mir"),
    ("Café Müller", "cafe muller"),
])
async def test_search_key_normalization(db_session, raw, expected):
    assert await db_session.scalar(text("select kd_search_norm(:v)"), {"v": raw}) == expected


@pytest.mark.parametrize("query", ["o'tkan kunlar", "Otkan", "ўткан кунлар", "ОТКАН", "o`tkan"])
async def test_title_matches_across_scripts_and_apostrophes(client, db_session, query):
    await factories.make_work(db_session, title="O‘tkan kunlar")
    await factories.make_work(db_session, title="Boshqa kitob")

    assert await search(client, query) == ["O‘tkan kunlar"]


async def test_cyrillic_title_found_with_latin_query(client, db_session):
    await factories.make_work(db_session, title="Мехробдан чаён")

    assert await search(client, "mehrobdan chayon") == ["Мехробдан чаён"]


@pytest.mark.parametrize("query", ["Shaytonat", "shaytanatt", "Tohir Molik"])
async def test_typos_still_find_the_book(client, db_session, query):
    await with_author(db_session, "Shaytanat", "Tohir Malik")
    await factories.make_work(db_session, title="Yulduzli tunlar")

    assert await search(client, query) == ["Shaytanat"]


async def test_short_queries_do_not_match_fuzzily(client, db_session):
    await factories.make_work(db_session, title="Dune")

    assert await search(client, "Dan") == []


async def test_author_in_cyrillic_matches_latin_query(client, db_session):
    await with_author(db_session, "Kecha va kunduz", "Чўлпон")

    assert await search(client, "Cho'lpon") == ["Kecha va kunduz"]


async def test_isbn_with_or_without_hyphens(client, db_session):
    work = await factories.make_work(db_session, title="ISBN book")
    await factories.make_edition(db_session, work, isbn="978-0-441-01359-3")

    assert await search(client, "9780441013593") == ["ISBN book"]
    assert await search(client, "978-0441") == ["ISBN book"]


async def test_series_name_matches(client, db_session):
    work = await factories.make_work(db_session, title="Birinchi qism")
    series = Series(name="Ufq trilogiyasi")
    db_session.add(series)
    await db_session.flush()
    db_session.add(WorkSeries(work_id=work.id, series_id=series.id))
    await db_session.flush()

    assert await search(client, "ufq") == ["Birinchi qism"]


async def test_best_match_comes_first(client, db_session):
    await factories.make_work(db_session, title="Kunlar va tunlar haqida")
    await factories.make_work(db_session, title="Kunlar")

    assert (await search(client, "kunlar"))[0] == "Kunlar"


async def test_title_matches_come_before_author_and_description_matches(client, db_session):
    await factories.make_work(db_session, title="Winter tales", description="A cruel winter", external_popularity=9000)
    await with_author(db_session, "Some novel", "Cruella Writer")
    await factories.make_work(db_session, title="The Cruel Prince")

    assert await search(client, "cruel") == ["The Cruel Prince", "Some novel", "Winter tales"]


async def test_exact_title_comes_before_more_popular_longer_titles(client, db_session):
    await factories.make_work(db_session, title="Dune Messiah", external_popularity=500)
    await factories.make_work(db_session, title="Dune")

    assert (await search(client, "dune"))[0] == "Dune"


async def test_within_a_tier_popular_books_come_first(client, db_session, user):
    await factories.make_work(db_session, title="Cruel Crown", external_popularity=88)
    await factories.make_work(db_session, title="The Cruel Prince", external_popularity=5913)
    rated = await factories.make_work(db_session, title="Cruel King", external_popularity=0)
    for n in range(3):
        reader = await factories.make_user(db_session)
        await factories.make_review(db_session, reader, rated, rating=5.0)

    # 3 ratings x 10 = 30 < 88: Open Library readers still decide here.
    assert await search(client, "cruel") == ["The Cruel Prince", "Cruel Crown", "Cruel King"]


async def test_popular_listing_uses_open_library_readers(client, db_session):
    await factories.make_work(db_session, title="Less known", external_popularity=3)
    await factories.make_work(db_session, title="Well known", external_popularity=3000)

    items = (await client.get(f"{API}/works/", params={"sort": "popular"})).json()["items"]

    assert [w["canonical_title"] for w in items][:2] == ["Well known", "Less known"]


async def test_short_queries_match_at_word_start_only(client, db_session):
    await factories.make_work(db_session, title="It")
    await factories.make_work(db_session, title="The Hobbit")
    await factories.make_work(db_session, title="Tithe")
    await factories.make_work(db_session, title="Italian stories")

    assert await search(client, "it") == ["It", "Italian stories"]


async def test_short_prefix_still_finds_while_typing(client, db_session):
    await factories.make_work(db_session, title="Dune")

    assert await search(client, "Du") == ["Dune"]


async def test_uzbek_then_russian_then_english_books_come_first(client, db_session):
    await factories.make_work(db_session, title="Kecha german", primary_language="de", external_popularity=9000)
    await factories.make_work(db_session, title="Kecha english", primary_language="en", external_popularity=5000)
    await factories.make_work(db_session, title="Kecha rus", primary_language="en", languages=["ru", "en"], external_popularity=10)
    await factories.make_work(db_session, title="Kecha o'zbek", primary_language="uz")

    assert await search(client, "kecha") == ["Kecha o'zbek", "Kecha rus", "Kecha english", "Kecha german"]


async def test_language_comes_after_where_the_query_matched(client, db_session):
    await with_author(db_session, "Boshqa kitob", "Kecha Muallif")
    await factories.make_work(db_session, title="Kecha", primary_language="en")

    assert (await search(client, "kecha"))[0] == "Kecha"  # a title match beats an author match, whatever the language
