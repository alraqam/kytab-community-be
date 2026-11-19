"""Goodreads CSV import (FR-SHF-06): parser (unit) and the import endpoint."""

import pytest
from sqlalchemy import func, select

from src.backend.library.goodreads_import.exceptions.goodreads_import import InvalidGoodreadsFileError
from src.backend.library.goodreads_import.models.goodreads_import import GoodreadsImportRow
from src.backend.library.goodreads_import.parsers.goodreads_csv import parse_goodreads_csv
from src.backend.library.reviews.models.review import Review
from src.backend.library.shelf.models.shelf import Shelf, ShelfItem
from tests import factories

API = "/api/v1/library/goodreads-import"
HEADER = "Book Id,Title,Author,ISBN,ISBN13,My Rating,Average Rating,Date Read,Date Added,Bookshelves,Exclusive Shelf,My Review\n"


def csv_bytes(*rows: str) -> bytes:
    return (HEADER + "\n".join(rows) + "\n").encode("utf-8")


# --------------------------------------------------------------------------- #
# Parser (unit)
# --------------------------------------------------------------------------- #

@pytest.mark.unit
def test_parser_maps_exclusive_shelves_ratings_and_dates():
    rows = parse_goodreads_csv(csv_bytes(
        '1,Dune,Frank Herbert,="0441013597",="9780441013593",5,4.2,2024/01/15,2023/12/01,,read,Great',
        '2,Emma,Jane Austen,,,0,3.9,,2024/02/01,,to-read,',
        '3,Ulysses,James Joyce,,,0,3.7,,2024/03/01,"dnf, classics",currently-reading,',
    ))

    assert [(r.title, r.status, r.rating) for r in rows] == [
        ("Dune", "read", 5.0), ("Emma", "want_to_read", None), ("Ulysses", "did_not_finish", None)]
    assert rows[0].isbn13 == "9780441013593" and rows[0].isbn == "0441013597"
    assert rows[0].date_read.isoformat() == "2024-01-15" and rows[0].review == "Great"


@pytest.mark.unit
def test_parser_skips_rows_without_title_or_author_and_handles_bom():
    content = "﻿".encode("utf-8") + csv_bytes(",No Title,,,,,,,,,read,", "1,Ok,Someone,,,,,,,,read,")

    rows = parse_goodreads_csv(content)

    assert [r.title for r in rows] == ["Ok"]


@pytest.mark.unit
@pytest.mark.parametrize("content", [b"\xff\xfe\x00bad", b"Name,Year\nx,1\n"])
def test_parser_rejects_non_goodreads_files(content):
    with pytest.raises(InvalidGoodreadsFileError):
        parse_goodreads_csv(content)


# --------------------------------------------------------------------------- #
# Import endpoint
# --------------------------------------------------------------------------- #

async def _upload(client, user, content: bytes, filename="goodreads_library_export.csv"):
    return await client.post(f"{API}/", files={"file": (filename, content, "text/csv")},
                             headers=factories.auth_headers(user))


async def _shelf_names_of(db_session, user):
    rows = await db_session.execute(
        select(Shelf.name, ShelfItem.work_id).join(ShelfItem, ShelfItem.shelf_id == Shelf.id).where(Shelf.user_id == user.id)
    )
    return {work_id: name for name, work_id in rows.all()}


@pytest.mark.integration
async def test_import_matches_by_isbn_shelves_reviews_and_reports_unmatched(client, db_session, user):
    work = await factories.make_work(db_session, title="Dune")
    await factories.make_edition(db_session, work, isbn="9780441013593")

    response = await _upload(client, user, csv_bytes(
        '1,Dune,Frank Herbert,,="9780441013593",4,4.2,2024/01/15,2023/12/01,,read,Loved it',
        '2,Unknown Book,Nobody,,,0,3.0,,2024/02/01,,to-read,',
    ))

    assert response.status_code in (200, 201), response.text
    body = response.json()
    assert (body["total_rows"], body["imported_count"], len(body["unmatched"])) == (2, 1, 1)
    assert (await _shelf_names_of(db_session, user))[work.id] == "read"
    review = await db_session.scalar(select(Review).where(Review.user_id == user.id))
    assert (review.rating, review.text) == (4.0, "Loved it")
    assert await db_session.scalar(select(GoodreadsImportRow.title).where(GoodreadsImportRow.user_id == user.id)) == "Unknown Book"


@pytest.mark.integration
async def test_import_skips_books_already_on_a_status_shelf(client, db_session, user):
    work = await factories.make_work(db_session)
    await factories.make_edition(db_session, work, isbn="1111111111111")
    want = await db_session.scalar(select(Shelf).where(Shelf.user_id == user.id, Shelf.name == "want_to_read"))
    db_session.add(ShelfItem(shelf_id=want.id, work_id=work.id))
    await db_session.flush()

    response = await _upload(client, user, csv_bytes('1,Book,Author,,="1111111111111",0,4,,2024/01/01,,read,'))

    assert response.json()["skipped_count"] == 1
    assert (await _shelf_names_of(db_session, user))[work.id] == "want_to_read"


@pytest.mark.integration
async def test_import_with_out_of_range_rating_does_not_crash(client, db_session, user):
    work = await factories.make_work(db_session)
    await factories.make_edition(db_session, work, isbn="2222222222222")

    response = await _upload(client, user, csv_bytes('1,Book,Author,,="2222222222222",7,4,,2024/01/01,,read,'))

    assert response.status_code in (200, 201), response.text
    assert response.json()["imported_count"] == 1  # shelved; the impossible rating is dropped


@pytest.mark.integration
async def test_import_rejects_non_csv_file(client, user):
    response = await _upload(client, user, b"%PDF-1.4", filename="library.pdf")

    assert response.status_code == 400


@pytest.mark.integration
async def test_unmatched_row_can_be_submitted_to_catalog_once_by_its_owner(client, db_session, user, other_user):
    row = GoodreadsImportRow(user_id=user.id, title="Rare Book", author_name="A. Writer", status="unmatched")
    db_session.add(row)
    await db_session.flush()

    stranger = await client.post(f"{API}/rows/{row.id}/submit", headers=factories.auth_headers(other_user))
    first = await client.post(f"{API}/rows/{row.id}/submit", headers=factories.auth_headers(user))
    again = await client.post(f"{API}/rows/{row.id}/submit", headers=factories.auth_headers(user))

    assert stranger.status_code == 403
    assert first.status_code in (200, 201), first.text
    assert again.status_code in (400, 409)


@pytest.mark.unit
@pytest.mark.parametrize("raw, expected", [("3.5", 3.5), ("5", 5.0), ("0", None), ("7", None), ("3.7", None), ("abc", None)])
def test_parser_keeps_only_ratings_on_our_half_star_scale(raw, expected):
    rows = parse_goodreads_csv(csv_bytes(f"1,Book,Author,,,{raw},4,,,,read,"))

    assert rows[0].rating == expected
