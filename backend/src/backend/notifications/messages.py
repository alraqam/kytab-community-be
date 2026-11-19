"""Notification texts: one message kind per event, rendered from a per-language catalog.

A notification is stored as a kind plus parameters (club name, user name, ...), so the frontend can
show it in the reader's language. The backend renders the same catalog for what it sends itself
(email, push, digest) and keeps the rendered text in `title`/`body` as a fallback.

Adding a language: add a catalog to MESSAGES (same keys) and pass the user's language to render().
The frontend keeps the same keys in src/lib/notifications/messages.ts.
"""

from enum import Enum


class NotificationKind(str, Enum):
    """What happened; selects the message template."""

    # Clubs and membership
    club_invite = "club_invite"
    invite_accepted = "invite_accepted"
    join_requested = "join_requested"
    join_approved = "join_approved"
    join_declined = "join_declined"
    member_removed = "member_removed"
    moderator_assigned = "moderator_assigned"
    moderator_removed = "moderator_removed"
    # Reading schedule
    milestone_added = "milestone_added"
    milestone_changed = "milestone_changed"
    milestone_removed = "milestone_removed"
    milestone_opened = "milestone_opened"
    milestone_ending = "milestone_ending"
    prompt_unlocked = "prompt_unlocked"
    # Polls and events
    poll_opened = "poll_opened"
    poll_closed = "poll_closed"
    event_created = "event_created"
    event_updated = "event_updated"
    event_in_days = "event_in_days"
    event_starts_soon = "event_starts_soon"
    event_rsvp = "event_rsvp"
    # Discussions
    mentioned = "mentioned"
    replied = "replied"
    post_reaction = "post_reaction"
    # Social and library
    follow_requested = "follow_requested"
    follow_accepted = "follow_accepted"
    review_liked = "review_liked"
    review_commented = "review_commented"
    # Catalog
    submission_approved = "submission_approved"
    submission_rejected = "submission_rejected"
    works_merged = "works_merged"
    # Moderation
    moderation_warning = "moderation_warning"
    report_reviewed = "report_reviewed"
    report_dismissed = "report_dismissed"


DEFAULT_LANGUAGE = "uz"

# kind -> (title template, body template or None). Placeholders are params keys.
MESSAGES: dict[str, dict[NotificationKind, tuple[str, str | None]]] = {
    "uz": {
        NotificationKind.club_invite: ("Sizni «{club}» klubiga taklif qilishdi", "{user} sizni «{club}» klubiga taklif qildi"),
        NotificationKind.invite_accepted: ("{user} «{club}» klubiga taklifingizni qabul qildi", None),
        NotificationKind.join_requested: ("{user} «{club}» klubiga qo'shilmoqchi", None),
        NotificationKind.join_approved: ("«{club}» klubiga qo'shilish so'rovingiz qabul qilindi", None),
        NotificationKind.join_declined: ("«{club}» klubiga qo'shilish so'rovingiz rad etildi", None),
        NotificationKind.member_removed: ("Siz «{club}» klubidan chiqarildingiz", None),
        NotificationKind.moderator_assigned: ("Siz «{club}» klubida moderator etib tayinlandingiz", None),
        NotificationKind.moderator_removed: ("Siz endi «{club}» klubida moderator emassiz", None),
        NotificationKind.milestone_added: ("«{club}» klubida o'qish jadvali yangilandi: «{stage}» bosqichi qo'shildi", None),
        NotificationKind.milestone_changed: ("«{club}» klubida o'qish jadvali yangilandi: «{stage}» bosqichi o'zgartirildi", None),
        NotificationKind.milestone_removed: ("«{club}» klubida o'qish jadvali yangilandi: «{stage}» bosqichi olib tashlandi", None),
        NotificationKind.milestone_opened: ("Yangi bosqich boshlandi: {stage} ({club})", None),
        NotificationKind.milestone_ending: ("«{club}» klubida «{stage}» bosqichi ertaga tugaydi", None),
        NotificationKind.prompt_unlocked: ("Muhokama savoli ochildi: «{stage}»", "{prompt}"),
        NotificationKind.poll_opened: ("«{club}» klubida yangi so'rovnoma ochildi", None),
        NotificationKind.poll_closed: ("«{club}» klubidagi so'rovnoma yopildi", None),
        NotificationKind.event_created: ("«{club}» klubida yangi tadbir: «{event}»", None),
        NotificationKind.event_updated: ("«{club}» klubida tadbir o'zgardi: «{event}»", None),
        NotificationKind.event_in_days: ("«{club}» klubida {days} kundan keyin tadbir: «{event}», boshlanishi {start}", None),
        NotificationKind.event_starts_soon: ("«{event}» {minutes} daqiqadan keyin boshlanadi", None),
        NotificationKind.event_rsvp: ("{user} «{event}» tadbiriga javob berdi: {rsvp}", None),
        NotificationKind.mentioned: ("{user} sizni «{club}» klubida eslatdi", "{post}"),
        NotificationKind.replied: ("{user} «{club}» klubida sizga javob yozdi", None),
        NotificationKind.post_reaction: ("{user} postingizga {emoji} bilan munosabat bildirdi", None),
        NotificationKind.follow_requested: ("{user} sizni kuzatmoqchi", None),
        NotificationKind.follow_accepted: ("{user} kuzatish so'rovingizni qabul qildi", None),
        NotificationKind.review_liked: ("{user} fikringizni yoqtirdi", None),
        NotificationKind.review_commented: ("{user} fikringizga izoh yozdi", None),
        NotificationKind.submission_approved: ("«{book}» katalogga qo'shildi", None),
        NotificationKind.submission_rejected: ("«{book}» katalogga qo'shilmadi", None),
        NotificationKind.works_merged: (
            "«{source}» kitobi «{target}» bilan birlashtirildi",
            "Ikkala kitobga ham fikr yozgan edingiz; keyinroq yozilgan fikringiz saqlandi.",
        ),
        NotificationKind.moderation_warning: ("Moderatordan ogohlantirish oldingiz", "{message}"),
        NotificationKind.report_reviewed: ("Shikoyatingiz ko'rib chiqildi", None),
        NotificationKind.report_dismissed: ("Shikoyatingiz rad etildi", None),
    },
}

# Parameter values that are themselves words (stored language-neutral, translated when rendering).
VALUE_LABELS: dict[str, dict[str, dict[str, str]]] = {
    "uz": {
        "rsvp": {"yes": "boraman", "no": "bormayman", "maybe": "balki"},
    },
}


class _Blank(dict):
    """format_map helper: a missing parameter renders as empty instead of failing."""

    def __missing__(self, key: str) -> str:
        return ""


def render(kind: NotificationKind | str, params: dict | None = None,
           language: str = DEFAULT_LANGUAGE) -> tuple[str, str | None]:
    """Builds a notification's title and body in the given language.

    Args:
        kind: Message kind.
        params: Template parameters (strings or numbers).
        language: Catalog to use; unknown languages fall back to the default.

    Returns:
        Tuple of (title, body or None).
    """
    catalog = MESSAGES.get(language) or MESSAGES[DEFAULT_LANGUAGE]
    labels = VALUE_LABELS.get(language) or VALUE_LABELS[DEFAULT_LANGUAGE]
    values = _Blank({key: "" if value is None else value for key, value in (params or {}).items()})
    for key, table in labels.items():
        if key in values:
            values[key] = table.get(str(values[key]), values[key])
    title_template, body_template = catalog[NotificationKind(kind)]
    body = body_template.format_map(values) if body_template else None
    return title_template.format_map(values), (body or None)
