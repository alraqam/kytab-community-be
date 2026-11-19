"""Complaints and moderator scope, legal documents and consent, data export, audit log.

CLAUDE.md: platform moderators see every complaint but can only act on (and see the content of)
complaints about clubs assigned to them. Staff lists are paginated.
"""

import io
import json
import zipfile
from datetime import datetime, timezone

import pytest
from sqlalchemy import func, select

from src.backend.identity.auth.models.auth import User
from src.backend.trust_safety.audit_log.models.audit_log import AuditLog
from src.backend.trust_safety.complaint.models.complaint import Complaint
from src.backend.trust_safety.consent.models.consent import ConsentRecords, LegalDocument
from tests import factories

pytestmark = pytest.mark.integration

API = "/api/v1"


def headers(user):
    return factories.auth_headers(user)


async def count(db_session, model, *where) -> int:
    return await db_session.scalar(select(func.count()).select_from(model).where(*where))


async def make_complaint(db_session, reporter, object_type, object_id, **fields):
    complaint = Complaint(reporter_id=reporter.id, object_type=object_type, object_id=object_id,
                          category=fields.pop("category", "spam"), comment=fields.pop("comment", "bad"), **fields)
    db_session.add(complaint)
    await db_session.flush()
    return complaint


async def post_in(db_session, setup, body="offending text"):
    thread = await factories.make_thread(db_session, setup.club, setup.owner, title="General")
    return await factories.make_post(db_session, thread, setup.member, body=body)


# --------------------------------------------------------------------------- #
# Reporting
# --------------------------------------------------------------------------- #

async def test_member_reports_post(client, db_session, club_setup):
    post = await post_in(db_session, club_setup)

    response = await client.post(f"{API}/complaint/", json={"object_type": "post", "object_id": post.id,
                                                            "category": "abuse", "comment": "rude"},
                                 headers=headers(club_setup.moderator))

    assert response.status_code == 201, response.text
    assert response.json()["status"] == "pending"


async def test_reporting_unknown_object_returns_404(client, user):
    response = await client.post(f"{API}/complaint/", json={"object_type": "review", "object_id": 999999,
                                                            "category": "spam", "comment": "x"}, headers=headers(user))

    assert response.status_code == 404


async def test_outsider_cannot_report_post_in_secret_club(client, db_session):
    # Reporting needs access to the content; otherwise 201/404 reveals secret club posts.
    setup = await factories.make_club_setup(db_session, club_type="secret")
    post = await post_in(db_session, setup)

    response = await client.post(f"{API}/complaint/", json={"object_type": "post", "object_id": post.id,
                                                            "category": "spam", "comment": "x"},
                                 headers=headers(setup.outsider))

    assert response.status_code == 404
    assert await count(db_session, Complaint) == 0


async def test_complaint_comment_length_capped(client, user, other_user):
    response = await client.post(f"{API}/complaint/", json={"object_type": "user", "object_id": other_user.id,
                                                            "category": "other", "comment": "x" * 501},
                                 headers=headers(user))

    assert response.status_code == 422


# --------------------------------------------------------------------------- #
# Moderator scope
# --------------------------------------------------------------------------- #

async def test_any_staff_sees_every_complaint_in_the_list(client, db_session, club_setup, platform_moderator, user):
    post = await post_in(db_session, club_setup)
    await make_complaint(db_session, user, "post", post.id)

    response = await client.get(f"{API}/admin/complaint/", headers=headers(platform_moderator))

    assert response.status_code == 200
    assert response.json()["total_items"] == 1


async def test_regular_user_cannot_list_complaints(client, user):
    response = await client.get(f"{API}/admin/complaint/", headers=headers(user))

    assert response.status_code == 403


async def test_unassigned_moderator_cannot_act_on_or_see_club_complaint_content(client, db_session, club_setup,
                                                                               platform_moderator, user):
    post = await post_in(db_session, club_setup)
    complaint = await make_complaint(db_session, user, "post", post.id)

    target = await client.get(f"{API}/admin/complaint/{complaint.id}/target", headers=headers(platform_moderator))
    resolved = await client.put(f"{API}/admin/complaint/{complaint.id}/resolve", headers=headers(platform_moderator))

    assert target.status_code == 403
    assert resolved.status_code == 403
    await db_session.refresh(complaint)
    assert complaint.status == "pending"


async def test_assigned_moderator_removes_post_and_reporter_is_notified(client, db_session, club_setup,
                                                                       platform_moderator, user):
    from src.backend.clubs.thread.models.thread import Post
    from src.backend.notifications.models.notification import Notification
    club_setup.club.platform_manager_id = platform_moderator.id
    post = await post_in(db_session, club_setup)
    complaint = await make_complaint(db_session, user, "post", post.id)

    target = await client.get(f"{API}/admin/complaint/{complaint.id}/target", headers=headers(platform_moderator))
    removed = await client.put(f"{API}/admin/complaint/{complaint.id}/remove-content", headers=headers(platform_moderator))

    assert target.json()["excerpt"] == "offending text"
    assert removed.status_code in (200, 204), removed.text
    assert await count(db_session, Post, Post.id == post.id) == 0
    await db_session.refresh(complaint)
    assert (complaint.status, complaint.resolved_by_id) == ("reviewed", platform_moderator.id)
    assert await count(db_session, Notification, Notification.user_id == user.id) == 1


async def test_complaint_cannot_be_handled_twice(client, db_session, admin, user, other_user):
    complaint = await make_complaint(db_session, user, "user", other_user.id)
    await client.put(f"{API}/admin/complaint/{complaint.id}/dismiss", headers=headers(admin))

    again = await client.put(f"{API}/admin/complaint/{complaint.id}/resolve", headers=headers(admin))

    assert again.status_code in (400, 409)


async def test_moderator_cannot_suspend_staff(client, db_session, platform_moderator, admin, user):
    complaint = await make_complaint(db_session, user, "user", admin.id)

    response = await client.put(f"{API}/admin/complaint/{complaint.id}/suspend", headers=headers(platform_moderator))

    assert response.status_code == 403
    await db_session.refresh(admin)
    assert admin.is_active is True


async def test_suspended_user_cannot_sign_in(client, db_session, admin, user, other_user):
    complaint = await make_complaint(db_session, user, "user", other_user.id)
    username = other_user.username

    await client.put(f"{API}/admin/complaint/{complaint.id}/suspend", headers=headers(admin))
    login = await client.post(f"{API}/auth/login", data={"username": username, "password": factories.DEFAULT_PASSWORD})

    assert login.status_code == 403


async def test_banned_user_cannot_undo_the_ban_by_signing_in(client, db_session, admin, user, other_user):
    # "ban" soft-deletes the account; signing in during the grace period restores it.
    complaint = await make_complaint(db_session, user, "user", other_user.id)
    username, banned_id = other_user.username, other_user.id

    await client.put(f"{API}/admin/complaint/{complaint.id}/ban", headers=headers(admin))
    login = await client.post(f"{API}/auth/login", data={"username": username, "password": factories.DEFAULT_PASSWORD})

    assert login.status_code in (401, 403)
    banned = await db_session.scalar(select(User).where(User.id == banned_id).execution_options(populate_existing=True))
    assert banned.is_deleted is True or banned.is_active is False


# --------------------------------------------------------------------------- #
# Club owners and moderators
# --------------------------------------------------------------------------- #

async def test_club_moderator_sees_and_escalates_club_complaints(client, db_session, club_setup, user):
    post = await post_in(db_session, club_setup)
    complaint = await make_complaint(db_session, user, "post", post.id)

    listed = await client.get(f"{API}/clubs/{club_setup.club.id}/complaint/", headers=headers(club_setup.moderator))
    escalated = await client.put(f"{API}/clubs/{club_setup.club.id}/complaint/{complaint.id}/escalate",
                                 headers=headers(club_setup.moderator))

    assert [c["id"] for c in listed.json()] == [complaint.id]
    assert escalated.status_code in (200, 204)
    await db_session.refresh(complaint)
    assert complaint.is_escalated is True


async def test_member_cannot_see_club_complaints(client, club_setup):
    response = await client.get(f"{API}/clubs/{club_setup.club.id}/complaint/", headers=headers(club_setup.member))

    assert response.status_code == 403


async def test_club_moderator_cannot_escalate_another_clubs_complaint(client, db_session, club_setup, user):
    other = await factories.make_club_setup(db_session)
    foreign = await make_complaint(db_session, user, "post", (await post_in(db_session, other)).id)

    response = await client.put(f"{API}/clubs/{club_setup.club.id}/complaint/{foreign.id}/escalate",
                                headers=headers(club_setup.moderator))

    assert response.status_code == 404


# --------------------------------------------------------------------------- #
# Legal documents and consent
# --------------------------------------------------------------------------- #

async def _document(db_session, *, version="1", current=True, doc_type="terms_of_service"):
    document = LegalDocument(document_type=doc_type, document_version=version, is_current=current, content="...")
    db_session.add(document)
    await db_session.flush()
    return document


async def test_guests_see_only_current_documents(client, db_session):
    current = await _document(db_session, version="2")
    old = await _document(db_session, version="1", current=False)

    listed = await client.get(f"{API}/document/")
    old_by_id = await client.get(f"{API}/document/{old.id}")

    assert [d["id"] for d in listed.json()] == [current.id]
    assert old_by_id.status_code == 404


async def test_only_admin_publishes_documents(client, admin, platform_moderator):
    payload = {"document_type": "terms_of_service", "document_version": "3", "is_current": True, "content": "New terms"}

    by_moderator = await client.post(f"{API}/document/", json=payload, headers=headers(platform_moderator))
    by_admin = await client.post(f"{API}/document/", json=payload, headers=headers(admin))

    assert by_moderator.status_code == 403
    assert by_admin.status_code in (200, 201)


async def test_making_a_version_current_retires_the_previous_one(client, db_session, admin):
    old = await _document(db_session, version="1", current=True)
    new = await _document(db_session, version="2", current=False)

    await client.put(f"{API}/document/{new.id}/current", headers=headers(admin))

    current = (await db_session.scalars(select(LegalDocument.id).where(
        LegalDocument.document_type == "terms_of_service", LegalDocument.is_current.is_(True)))).all()
    assert current == [new.id]


async def test_user_consents_once_to_current_document(client, db_session, user):
    document = await _document(db_session)

    first = await client.post(f"{API}/consent/create-consent", json={"document_id": document.id}, headers=headers(user))
    again = await client.post(f"{API}/consent/create-consent", json={"document_id": document.id}, headers=headers(user))

    assert first.status_code in (200, 201), first.text
    assert again.status_code == 409


async def test_consent_to_outdated_document_rejected(client, db_session, user):
    document = await _document(db_session, current=False)

    response = await client.post(f"{API}/consent/create-consent", json={"document_id": document.id}, headers=headers(user))

    assert 400 <= response.status_code < 500


async def test_consent_record_of_another_user_not_readable(client, db_session, user, other_user):
    document = await _document(db_session)
    record = ConsentRecords(user_id=other_user.id, document_id=document.id)
    db_session.add(record)
    await db_session.flush()

    response = await client.get(f"{API}/consent/{record.id}", headers=headers(user))

    assert response.status_code in (403, 404)


# --------------------------------------------------------------------------- #
# Data export (FR-ACC-08) and audit log
# --------------------------------------------------------------------------- #

async def test_export_is_zip_with_json_and_csvs_of_only_my_data(client, db_session, user, other_user):
    work = await factories.make_work(db_session, title="Mening kitobim")
    await factories.make_review(db_session, user, work, text="mine")
    await factories.make_review(db_session, other_user, work, text="not mine")

    response = await client.get(f"{API}/export/me", headers=headers(user))

    assert response.status_code == 200
    assert response.headers["content-type"] == "application/zip"
    archive = zipfile.ZipFile(io.BytesIO(response.content))
    assert {"data.json", "shelf_items.csv", "reviews.csv", "reading_periods.csv", "progress_logs.csv",
            "club_posts.csv"} <= set(archive.namelist())
    data = json.loads(archive.read("data.json"))
    assert data["user_id"] == user.id
    assert [r["text"] for r in data["reviews"]] == ["mine"]


async def test_export_requires_auth(client):
    assert (await client.get(f"{API}/export/me")).status_code == 401


async def test_audit_log_is_admin_only_and_records_staff_content_views(client, db_session, admin, platform_moderator):
    setup = await factories.make_club_setup(db_session, club_type="private")
    thread = await factories.make_thread(db_session, setup.club, setup.owner, title="General")

    await client.get(f"{API}/clubs/{setup.club.id}/thread/{thread.id}/post/", headers=headers(admin))
    as_admin = await client.get(f"{API}/admin/audit-log/", headers=headers(admin))
    as_moderator = await client.get(f"{API}/admin/audit-log/", headers=headers(platform_moderator))

    assert as_moderator.status_code == 403
    assert as_admin.status_code == 200
    assert await count(db_session, AuditLog, AuditLog.action == "club_content_viewed", AuditLog.actor_id == admin.id) == 1


async def test_audit_log_entries_cannot_be_changed(db_session, admin):
    from src.backend.trust_safety.audit_log.exceptions.audit_log import AuditLogImmutableError
    entry = AuditLog(actor_id=admin.id, action="club_content_viewed", object_type="club", object_id=1, details="x")
    db_session.add(entry)
    await db_session.flush()

    entry.details = "rewritten"
    with pytest.raises(AuditLogImmutableError):
        await db_session.flush()


async def test_outsider_can_report_a_listed_club_but_not_a_secret_one(client, db_session):
    public = await factories.make_club_setup(db_session, club_type="public")
    secret = await factories.make_club_setup(db_session, club_type="secret")

    listed = await client.post(f"{API}/complaint/", json={"object_type": "club", "object_id": public.club.id,
                                                          "category": "spam", "comment": "x"}, headers=headers(public.outsider))
    hidden = await client.post(f"{API}/complaint/", json={"object_type": "club", "object_id": secret.club.id,
                                                          "category": "spam", "comment": "x"}, headers=headers(public.outsider))

    assert listed.status_code == 201
    assert hidden.status_code == 404


async def test_banned_user_cannot_sign_in_with_google_either(client, db_session, admin, user, other_user, mocker):
    from unittest.mock import AsyncMock
    from src.backend.identity.auth.services.oauth import OAuthService
    complaint = await make_complaint(db_session, user, "user", other_user.id)
    email = other_user.email
    await client.put(f"{API}/admin/complaint/{complaint.id}/ban", headers=headers(admin))
    mocker.patch.object(OAuthService, "verify", AsyncMock(return_value={
        "sub": "g-1", "email": email, "email_verified": True, "name": "X"}))

    response = await client.post(f"{API}/auth/oauth/google", json={"id_token": "tok"})

    assert response.status_code == 403


async def test_creating_a_current_document_retires_the_old_current_one(client, db_session, admin):
    old = await _document(db_session, version="1", current=True)

    created = await client.post(f"{API}/document/", json={"document_type": "terms_of_service", "document_version": "2",
                                                          "is_current": True, "content": "v2"}, headers=headers(admin))

    current = (await db_session.scalars(select(LegalDocument.id).where(
        LegalDocument.document_type == "terms_of_service", LegalDocument.is_current.is_(True)))).all()
    assert current == [created.json()["id"]]


async def test_other_document_types_keep_their_current_version(client, db_session, admin):
    privacy = await _document(db_session, version="1", current=True, doc_type="privacy_policy")
    new_terms = await _document(db_session, version="2", current=False)

    await client.put(f"{API}/document/{new_terms.id}/current", headers=headers(admin))

    await db_session.refresh(privacy)
    assert privacy.is_current is True


async def test_user_reads_own_consent_record(client, db_session, user):
    document = await _document(db_session)
    record = ConsentRecords(user_id=user.id, document_id=document.id)
    db_session.add(record)
    await db_session.flush()

    response = await client.get(f"{API}/consent/{record.id}", headers=headers(user))

    assert response.status_code == 200
