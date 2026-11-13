"use client";

import { useEffect, useEffectEvent } from "react";

const EVENT = "kd:notifications-changed";

/** Tells the header bell to refetch the unread count (after reading notifications). */
export function notifyNotificationsChanged() {
  window.dispatchEvent(new Event(EVENT));
}

export function useNotificationsChanged(callback: () => void) {
  const run = useEffectEvent(callback);
  useEffect(() => {
    const handler = () => run();
    window.addEventListener(EVENT, handler);
    return () => window.removeEventListener(EVENT, handler);
  }, []);
}
