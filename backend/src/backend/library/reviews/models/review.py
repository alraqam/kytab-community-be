from sqlalchemy import Column, BigInteger, ForeignKey, Integer, Text, Boolean, String, UniqueConstraint, Float, \
    func, select
from sqlalchemy.orm import column_property

from src.backend.catalog.books.models.book import Work
from src.backend.core.models import IntIdMixin, TimeActionMixin, Base
from src.backend.identity.auth.models.auth import User


class ReviewComment(Base, IntIdMixin, TimeActionMixin):
    """ORM model representing a user's comment on a review."""

    __tablename__ = "review_comments"

    user_id = Column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    review_id = Column(BigInteger, ForeignKey("reviews.id", ondelete="CASCADE"), nullable=False)
    text = Column(String(1000), nullable=False)
    is_edited = Column(Boolean, default=False)


class ReviewLike(Base, IntIdMixin, TimeActionMixin):
    """ORM model representing a user's like on a review."""

    __tablename__ = "review_likes"

    user_id = Column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    review_id = Column(BigInteger, ForeignKey("reviews.id", ondelete="CASCADE"), nullable=False)

    __table_args__ = (
        UniqueConstraint("user_id", "review_id", name="uq_user_review_like"),
    )


class Review(Base, IntIdMixin, TimeActionMixin):
    """ORM model representing a user's review of a work, with an optional rating and text."""

    __tablename__ = "reviews"

    user_id = Column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    work_id = Column(BigInteger, ForeignKey("works.id", ondelete="CASCADE"), nullable=False)
    rating = Column(Float, nullable=True)
    text = Column(Text, nullable=True)
    contains_spoiler = Column(Boolean, default=False)
    is_edited = Column(Boolean, default=False)

    __table_args__ = (
        # One review (and so one rating) per reader per work.
        UniqueConstraint("user_id", "work_id", name="uq_review_user_work"),
    )

Review.likes_count = column_property(
    select(func.count(ReviewLike.id))
    .where(ReviewLike.review_id == Review.id)
    .correlate_except(ReviewLike)
    .scalar_subquery()
)

Review.username = column_property(
    select(User.username).where(User.id == Review.user_id).correlate_except(User).scalar_subquery()
)
Review.work_title = column_property(
    select(Work.canonical_title).where(Work.id == Review.work_id).correlate_except(Work).scalar_subquery()
)

ReviewComment.username = column_property(
    select(User.username).where(User.id == ReviewComment.user_id).correlate_except(User).scalar_subquery()
)

ReviewLike.username = column_property(
    select(User.username).where(User.id == ReviewLike.user_id).correlate_except(User).scalar_subquery()
)

Review.comments_count = column_property(
    select(func.count(ReviewComment.id))
    .where(ReviewComment.review_id == Review.id)
    .correlate_except(ReviewComment)
    .scalar_subquery()
)

Work.average_rating = column_property(
    select(func.avg(Review.rating))
    .where(Review.work_id == Work.id)
    .correlate_except(Review)
    .scalar_subquery()
)
Work.ratings_count = column_property(
    select(func.count(Review.id))
    .where(Review.work_id == Work.id, Review.rating.is_not(None))
    .correlate_except(Review)
    .scalar_subquery()
)
