"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { deleteAnnouncementAction } from "./actions";
import { AnnouncementForm } from "./AnnouncementForm";

type Props = {
  id: number;
  title: string;
  body: string;
  pinned: boolean;
  unread: boolean;
  meta: string;
  canManage: boolean;
};

export function AnnouncementItem({ id, title, body, pinned, unread, meta, canManage }: Props) {
  const t = useTranslations("Announcements");
  const [editing, setEditing] = useState(false);
  const [pending, startTransition] = useTransition();

  if (editing) {
    return (
      <article className="glass p-5">
        <AnnouncementForm initial={{ id, title, body, pinned }} onDone={() => setEditing(false)} />
      </article>
    );
  }

  return (
    <article className={`glass p-5 ${unread ? "ring-1 ring-accent/50" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold">
            {pinned && <span className="tone tone-amber">{t("pinned")}</span>}
            {unread && <span className="tone tone-sky">{t("new")}</span>}
            <span className="break-words">{title}</span>
          </h2>
          <p className="text-xs text-muted">{meta}</p>
        </div>
        {canManage && (
          <div className="flex gap-2">
            <button type="button" className="btn btn-ghost text-xs" onClick={() => setEditing(true)}>
              {t("edit")}
            </button>
            <button
              type="button"
              className="btn btn-ghost text-xs text-bad"
              disabled={pending}
              onClick={() => {
                if (window.confirm(t("deleteConfirm", { title }))) startTransition(async () => void (await deleteAnnouncementAction(id)));
              }}
            >
              {t("delete")}
            </button>
          </div>
        )}
      </div>
      {body && <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed">{body}</p>}
    </article>
  );
}
