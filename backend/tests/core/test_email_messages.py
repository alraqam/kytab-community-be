"""Account emails (verification, password reset, club invitation): Uzbek texts from the email catalog."""

import pytest

from src.backend.core.email_messages import EMAILS, render_email
from src.backend.core.settings import settings


@pytest.mark.unit
def test_every_language_has_every_email():
    keys = set(EMAILS["uz"])

    assert keys == {"verify_email", "password_reset", "club_invite"}
    assert all(set(catalog) == keys for catalog in EMAILS.values())


@pytest.mark.unit
def test_link_is_escaped_inside_the_html():
    _, html = render_email("verify_email", {"link": 'https://x.example/?a=1&b="2"'})

    assert 'href="https://x.example/?a=1&amp;b=&quot;2&quot;"' in html


@pytest.mark.unit
def test_unknown_language_falls_back_to_uzbek():
    assert render_email("club_invite", {"link": "L"}, language="xx") == render_email("club_invite", {"link": "L"})


@pytest.mark.integration
@pytest.mark.parametrize("module, func, subject, path", [
    ("src.backend.identity.auth.services.email", "_send_verification_email_async", "Elektron pochtangizni tasdiqlang", "/verify-email?token=T"),
    ("src.backend.identity.auth.services.email", "_send_password_reset_email", "Parolni tiklash", "/password_reset?token=T"),
    ("src.backend.clubs.club_membership.services.email", "_send_club_invite_email", "Klubga taklif", "/club_invite?token=T"),
])
async def test_account_emails_are_sent_in_uzbek_with_their_link(sent_emails, module, func, subject, path):
    import importlib
    send = getattr(importlib.import_module(module), func)

    await send("reader@example.com", "T")

    to, sent_subject, html = sent_emails.call_args.args
    assert (to, sent_subject) == ("reader@example.com", subject)
    assert f'href="{settings.FRONTEND_URL}{path}"' in html
    assert "Click" not in html and "havola" in html
