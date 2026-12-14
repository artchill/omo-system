"use client";

import { useEffect } from "react";
import { markAnnouncementsReadAction } from "./actions";

/** Marks announcements read once the page is actually on screen. */
export function MarkRead({ unread }: { unread: number }) {
  useEffect(() => {
    if (unread > 0) void markAnnouncementsReadAction();
  }, [unread]);
  return null;
}
