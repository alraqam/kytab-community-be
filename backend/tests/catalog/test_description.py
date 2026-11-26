"""Descriptions from Open Library (Markdown) and Google Books (HTML) are stored as plain text."""

import pytest

from src.backend.catalog.books.services.description import clean_description


@pytest.mark.parametrize("raw, expected", [
    # Open Library link lists and credits: nothing readable is left
    ("- [Harry Potter and the Deathly Hallows: 2/2](https://openlibrary.org/works/OL17922343W/x)\n"
     "([source](https://www.jkrowling.com/book/harry-potter-deathly-hallows/))", None),
    # links inside a sentence keep their text
    ("Adaptation of [Romeo and Juliet](https://openlibrary.org/works/OL362705W/Romeo_and_Juliet).",
     "Adaptation of Romeo and Juliet."),
    # emphasis and the "----------" section of related works
    ('"*It*" is a novel by **Stephen King**.\n\n----------\nAlso contained in:\n- [Four](https://openlibrary.org/w)',
     '"It" is a novel by Stephen King.'),
    # Google HTML: paragraphs, line breaks, entities
    ("<p>Violent delights <br>have violent ends.</p><p>Romeo &amp; Juliet&hellip;</p>",
     "Violent delights\nhave violent ends.\n\nRomeo & Juliet…"),
    ("<b><b>#1 <i>NEW YORK TIMES</i> BESTSELLER</b><br> <br><b>“Stories”</b>", "#1 NEW YORK TIMES BESTSELLER\n\n“Stories”"),
    # Open Library's {"type", "value"} form
    ({"type": "/type/text", "value": "Plain *text* ([source](http://x))"}, "Plain text"),
    # ordinary text is untouched
    ("Price 5 < 10, x*y*z and snake_case stay.", "Price 5 < 10, x*y*z and snake_case stay."),
    ("", None),
    (None, None),
])
def test_clean_description(raw, expected):
    assert clean_description(raw) == expected
