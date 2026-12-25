"use client";
import { useEffect } from "react";
import { currentSubscription, pushSupported, saveSubscription } from "@/lib/push/client";

/**
 * Keeps an existing, already-consented subscription in step with the server, which links it to the
 * reader after sign-in and unlinks it after sign-out. Never prompts and never subscribes anyone.
 */
export function PushSync({ viewerId }: { viewerId: string | null }) {
  useEffect(() => {
    if (!pushSupported() || Notification.permission !== "granted") return;
    currentSubscription().then((s) => (s ? saveSubscription(s) : null)).catch(() => { /* retried on the next visit */ });
  }, [viewerId]);
  return null;
}
