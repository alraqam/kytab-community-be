"""Texts of the account emails (verification, password reset, club invitation), per language.

Same idea as notifications/messages.py: one catalog per language with the same keys. Adding a
language means adding a catalog here and passing the user's language to render_email().
"""

from html import escape

from src.backend.notifications.messages import DEFAULT_LANGUAGE

# key -> (subject, HTML body). Placeholders are filled with HTML-escaped values.
EMAILS: dict[str, dict[str, tuple[str, str]]] = {
    "uz": {
        "verify_email": (
            "Elektron pochtangizni tasdiqlang",
            '<p>Assalomu alaykum!</p>'
            '<p>Kytab Davra akkauntingizni faollashtirish uchun elektron pochtangizni tasdiqlang: '
            '<a href="{link}">tasdiqlash havolasi</a>.</p>'
            '<p>Havola 24 soat amal qiladi. Agar siz ro\'yxatdan o\'tmagan bo\'lsangiz, bu xatga e\'tibor bermang.</p>',
        ),
        "password_reset": (
            "Parolni tiklash",
            '<p>Assalomu alaykum!</p>'
            '<p>Kytab Davra akkauntingiz parolini tiklash uchun <a href="{link}">shu havolaga</a> o\'ting.</p>'
            '<p>Havola 10 daqiqa amal qiladi. Agar parolni tiklashni so\'ramagan bo\'lsangiz, bu xatga e\'tibor bermang: '
            'parolingiz o\'zgarmaydi.</p>',
        ),
        "club_invite": (
            "Klubga taklif",
            '<p>Assalomu alaykum!</p>'
            '<p>Sizni Kytab Davra\'dagi kitob klubiga taklif qilishdi. Batafsil ma\'lumot va qo\'shilish uchun '
            '<a href="{link}">taklif havolasini</a> oching.</p>'
            '<p>Taklif 14 kun amal qiladi.</p>',
        ),
    },
}


def render_email(key: str, params: dict | None = None, language: str = DEFAULT_LANGUAGE) -> tuple[str, str]:
    """Builds an account email's subject and HTML body in the given language.

    Args:
        key: Email kind ("verify_email", "password_reset", "club_invite").
        params: Values for the placeholders (escaped before insertion).
        language: Catalog to use; unknown languages fall back to the default.

    Returns:
        Tuple of (subject, HTML body).
    """
    catalog = EMAILS.get(language) or EMAILS[DEFAULT_LANGUAGE]
    subject, body = catalog[key]
    values = {name: escape(str(value), quote=True) for name, value in (params or {}).items()}
    return subject, body.format(**values)
