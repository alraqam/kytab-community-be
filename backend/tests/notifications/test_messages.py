"""Notification message catalog: every kind renders, values are translated, the frontend catalog matches."""

import re
import string
from pathlib import Path

import pytest

from src.backend.notifications.messages import MESSAGES, VALUE_LABELS, NotificationKind, render
from tests import factories

FRONT_CATALOG = Path(__file__).resolve().parents[3] / "front" / "src" / "lib" / "notifications" / "messages.ts"


def placeholders(template: str | None) -> set[str]:
    return {name for _, name, _, _ in string.Formatter().parse(template or "") if name}


@pytest.mark.unit
@pytest.mark.parametrize("language", sorted(MESSAGES))
def test_every_kind_has_a_template(language):
    assert set(MESSAGES[language]) == set(NotificationKind)


@pytest.mark.unit
@pytest.mark.parametrize("kind", list(NotificationKind))
def test_every_kind_renders_without_leftover_placeholders(kind):
    title_template, body_template = MESSAGES["uz"][kind]
    params = {name: "X" for name in placeholders(title_template) | placeholders(body_template)}

    title, body = render(kind, params)

    assert title and "{" not in title and "}" not in title
    assert body is None or ("{" not in body and "}" not in body)


@pytest.mark.unit
def test_missing_params_render_blank_instead_of_failing():
    title, _ = render(NotificationKind.poll_closed, {})

    assert title == "«» klubidagi so'rovnoma yopildi"


@pytest.mark.unit
@pytest.mark.parametrize("value, label", [("yes", "boraman"), ("no", "bormayman"), ("maybe", "balki")])
def test_rsvp_value_is_translated(value, label):
    title, _ = render(NotificationKind.event_rsvp, {"user": "ali", "event": "Uchrashuv", "rsvp": value})

    assert title == f"ali «Uchrashuv» tadbiriga javob berdi: {label}"


@pytest.mark.unit
def test_unknown_language_falls_back_to_uzbek():
    assert render(NotificationKind.report_reviewed, None, language="xx") == render(NotificationKind.report_reviewed)


@pytest.mark.unit
@pytest.mark.skipif(not FRONT_CATALOG.exists(), reason="frontend not checked out next to the backend")
def test_frontend_catalog_matches_backend():
    source = FRONT_CATALOG.read_text(encoding="utf-8")
    block = source.split("const UZ: Record<string, Template> = {", 1)[1].split("\n};", 1)[0]
    front = {}
    for key, title, body in re.findall(
            r'^\s*(\w+): \{\s*title: "((?:[^"\\]|\\.)*)"(?:,\s*body: "((?:[^"\\]|\\.)*)")?,?\s*\}', block, flags=re.M | re.S):
        front[key] = (title, body or None)

    back = {kind.value: template for kind, template in MESSAGES["uz"].items()}
    assert front == back
    values = re.search(r"rsvp: \{ yes: \"(.*?)\", no: \"(.*?)\", maybe: \"(.*?)\" \}", source).groups()
    assert dict(zip(("yes", "no", "maybe"), values)) == VALUE_LABELS["uz"]["rsvp"]


@pytest.mark.integration
async def test_api_returns_kind_and_params(client, db_session, user):
    from src.backend.notifications.managers.notification import NotificationManager
    await NotificationManager(db_session).notify(user, category="general", kind=NotificationKind.follow_requested,
                                                 params={"user": "ali"})

    [item] = (await client.get("/api/v1/notifications/", headers=factories.auth_headers(user))).json()

    assert (item["kind"], item["params"], item["title"]) == ("follow_requested", {"user": "ali"}, "ali sizni kuzatmoqchi")
