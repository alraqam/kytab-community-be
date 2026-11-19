import asyncio
import json
import logging

from pywebpush import webpush, WebPushException
from requests import RequestException

from src.backend.celery_app import celery_app
from src.backend.core.settings import settings
from src.backend.core.task import DELIVERY_RETRY, TransientDeliveryError

logger = logging.getLogger(__name__)

@celery_app.task(**DELIVERY_RETRY)
def send_notification_push(endpoint: str, p256dh: str, auth: str, title: str, body: str | None) -> None:
    """Celery task that delivers a notification to a single Web Push subscription.

    Args:
        endpoint: Push service endpoint URL for the subscription.
        p256dh: Subscription's p256dh public key, used to encrypt the payload.
        auth: Subscription's auth secret, used to encrypt the payload.
        title: Notification title, used as the push message title.
        body: Optional notification body.
    """
    try:
        webpush(
            subscription_info={
                "endpoint": endpoint,
                "keys": {"p256dh": p256dh, "auth": auth},
            },
            data=json.dumps({"title": title, "body": body or ""}),
            vapid_private_key=settings.VAPID_PRIVATE_KEY,
            vapid_claims={"sub": f"mailto:{settings.VAPID_CLAIM_EMAIL}"},
        )
    except RequestException as exc:
        raise TransientDeliveryError(f"Push service unreachable: {exc}") from exc
    except WebPushException as exc:
        status = exc.response.status_code if exc.response is not None else None
        if status in (404, 410):
            # The browser unsubscribed: forget the endpoint.
            asyncio.run(_remove_stale_subscription(endpoint))
        elif status is None or status == 429 or status >= 500:
            raise TransientDeliveryError(f"Push service error {status}") from exc
        else:
            logger.warning("Push rejected with status %s for %s", status, endpoint)

async def _remove_stale_subscription(endpoint: str) -> None:
    """Deletes a push subscription that the push service reports as no longer valid.

    Args:
        endpoint: Push service endpoint URL to remove.
    """
    from src.backend.core.task import task_session
    from src.backend.notifications.repository.push_subscription import PushSubscriptionRepository

    async with task_session() as session:
        await PushSubscriptionRepository(session).delete_by_endpoint(endpoint)
        await session.commit()
