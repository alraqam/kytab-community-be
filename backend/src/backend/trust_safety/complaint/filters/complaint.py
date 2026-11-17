from datetime import datetime

from fastapi_filter.contrib.sqlalchemy import Filter

from src.backend.trust_safety.complaint.models.complaint import Complaint
from src.backend.trust_safety.complaint.schemas.complaint import ComplaintObjectType, ComplaintCategory, ComplaintStatus


class ComplaintFilter(Filter):
    """Query filter for complaints: free-text search, object type, category, status, escalation, and ordering."""

    q: str | None = None
    object_type: ComplaintObjectType | None = None
    category: ComplaintCategory | None = None
    status: ComplaintStatus | None = None
    status__in: list[ComplaintStatus] | None = None
    is_escalated: bool | None = None
    created_at__gte: datetime | None = None
    order_by: list[str] | None = None

    class Constants(Filter.Constants):
        model = Complaint
        search_model_fields = ("comment",)
        search_field_name = "q"