"""Plain-text book descriptions from Open Library (Markdown) and Google Books (HTML).

The book page shows descriptions as plain text, so markup and link lists from the sources are removed:
Open Library's "[title](url)" links, "([source](url))" credits, *emphasis* and the "----------" section
that lists related works; Google's <p>, <br>, <b> tags and HTML entities. No app imports: a migration
uses it too.
"""
import html
import re

# Google Books HTML
_BR = re.compile(r"<\s*br\s*/?\s*>", re.I)
_BLOCK_END = re.compile(r"</\s*(?:p|div|li|h[1-6]|blockquote)\s*>", re.I)
_LIST_ITEM = re.compile(r"<\s*li\b[^>]*>", re.I)
_TAG = re.compile(r"</?[a-z][^>]*>", re.I)

# Open Library Markdown
_RULE = re.compile(r"^\s*(?:-{3,}|_{3,}|\*{3,})\s*$", re.M)  # what follows is "Contains:" / "See also:" lists
_SOURCE = re.compile(r"\(?\s*\[\s*source\s*\]\([^)]*\)\s*\)?", re.I)
_LINK_ONLY_LINE = re.compile(r"^\s*(?:[-*+]\s*)?\[[^\]]*\]\([^)]*\)\s*[.,;]?\s*$", re.M)
_LINK = re.compile(r"\[([^\]]*)\]\([^)]*\)")
_URL_ONLY_LINE = re.compile(r"^\s*(?:[-*+]\s*)?<?https?://\S+>?\s*$", re.M)
_EMPHASIS = re.compile(r"(?<!\w)(\*\*|\*)(?=\S)(.+?)(?<=\S)\1(?!\w)")
_HEADING = re.compile(r"^\s*#{1,6}\s+", re.M)


def clean_description(value) -> str | None:
    """Returns the description as plain text, or None when nothing readable is left.

    Args:
        value: Description from a source: a string, or Open Library's {"type": ..., "value": ...} form.

    Returns:
        Plain text with paragraphs separated by blank lines, or None.
    """
    if isinstance(value, dict):
        value = value.get("value")
    if not isinstance(value, str):
        return None

    text = value.replace("\r\n", "\n")
    text = _BR.sub("\n", text)
    text = _BLOCK_END.sub("\n\n", text)
    text = _LIST_ITEM.sub("\n- ", text)
    text = _TAG.sub("", text)
    text = html.unescape(text)

    rule = _RULE.search(text)
    if rule:
        text = text[:rule.start()]
    text = _SOURCE.sub("", text)
    text = _LINK_ONLY_LINE.sub("", text)
    text = _LINK.sub(r"\1", text)
    text = _URL_ONLY_LINE.sub("", text)
    text = _EMPHASIS.sub(r"\2", text)
    text = _HEADING.sub("", text)

    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in text.split("\n")]
    while lines and (not lines[-1] or lines[-1].endswith(":")):  # a list header left without its list
        lines.pop()
    text = re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()
    return text or None
