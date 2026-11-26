"""Book language codes: the catalog uses ISO 639-1 ("uz", "ru", "en"); Open Library sends MARC codes ("uzb")."""

# MARC / ISO 639-2 codes Open Library uses, for the languages that have a two-letter code people know.
MARC_TO_ISO = {
    "uzb": "uz", "rus": "ru", "eng": "en", "tur": "tr", "ger": "de", "deu": "de", "fre": "fr", "fra": "fr",
    "spa": "es", "por": "pt", "pol": "pl", "ara": "ar", "per": "fa", "fas": "fa", "kaz": "kk", "kir": "ky",
    "tgk": "tg", "tat": "tt", "ukr": "uk", "ita": "it", "chi": "zh", "zho": "zh", "jpn": "ja", "kor": "ko",
    "aze": "az", "tuk": "tk", "kaa": "kaa",
}

# Search ranks books available in these languages first, in this order.
PREFERRED_LANGUAGES = ("uz", "ru", "en")


def normalize_language(code: str | None) -> str | None:
    """ "eng" -> "en"; two-letter and unknown codes are kept (lower case)."""
    if not code or not isinstance(code, str):
        return None
    code = code.strip().lower()
    return MARC_TO_ISO.get(code, code) or None


def normalize_languages(codes) -> list[str]:
    """Normalized codes without repeats, preferred languages first, the rest sorted."""
    unique = {c for c in (normalize_language(code) for code in codes or []) if c}
    preferred = [c for c in PREFERRED_LANGUAGES if c in unique]
    return preferred + sorted(unique - set(preferred))
