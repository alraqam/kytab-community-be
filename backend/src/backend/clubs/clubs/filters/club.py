from fastapi_filter.contrib.sqlalchemy import Filter

from src.backend.clubs.clubs.models.club import Club
from src.backend.clubs.clubs.schemas.club import ClubTypes, ClubPublicTypes, ClubSizeFilter, ClubSort


class ClubFilter(Filter):
    """Filter and sort parameters for admin queries on the Club model."""

    q: str | None = None
    name: str | None = None
    description: str | None = None
    club_type: ClubTypes | None = None
    is_archived: bool | None = None
    platform_manager_id: int | None = None
    platform_manager_id__isnull: bool | None = None
    order_by: list[str] | None = None

    class Constants(Filter.Constants):
        model = Club
        search_model_fields = ("name", "description",)
        search_field_name = "q"


class ClubPublicFilter(Filter):
    """Filter and sort parameters for public queries on the Club model."""

    q: str | None = None
    name: str | None = None
    description: str | None = None
    club_type: ClubPublicTypes | None = None
    order_by: list[str] | None = None

    class Constants(Filter.Constants):
        model = Club
        search_model_fields = ("name", "description",)
        search_field_name = "q"


class ClubDiscoveryFilter(Filter):
    """Filter and sort parameters of the club directory.

    Lists are comma-separated in the query (`?genre__in=roman,tarix`); genres are slugs and
    languages are codes ("uz", "ru", "en"). The directory applies
    them itself (see ClubDiscoveryManager), because language, size, and activity are not
    plain columns.
    """

    q: str | None = None
    club_type__in: list[ClubPublicTypes] | None = None
    genre__in: list[str] | None = None
    language__in: list[str] | None = None
    members: ClubSizeFilter = ClubSizeFilter.any
    active_this_week: bool = False
    mine: bool = False
    sort_by: ClubSort = ClubSort.popular

    class Constants(Filter.Constants):
        model = Club
