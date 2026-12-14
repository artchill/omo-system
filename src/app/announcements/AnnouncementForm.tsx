"use client";

import { useTranslations } from "next-intl";
import { useActionState, useEffect, useRef } from "react";
import type { FormState } from "@/lib/errors";
import { editAnnouncementAction, postAnnouncementAction } from "./actions";

type Props = {
  /** Given when editing an existing announcement. */
  initial?: { id: number; title: string; body: string; pinned: boolean };
  onDone?: () => void;
};

export function AnnouncementForm({ initial, onDone }: Props) {
  const t = useTranslations("Announcements");
  const te = useTranslations("Errors");
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    initial ? editAnnouncementAction : postAnnouncementAction,
    {},
  );
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!state.saved) return;
    if (!initial) form.current?.reset();
    onDone?.();
  }, [state, initial, onDone]);

  return (
    <form ref={form} action={formAction} className="space-y-4">
      {initial && <input type="hidden" name="id" value={initial.id} />}
      <label className="block text-sm font-medium">
        {t("titleLabel")}
        <input name="title" required maxLength={120} defaultValue={initial?.title} className="field mt-1.5" />
      </label>
      <label className="block text-sm font-medium">
        {t("bodyLabel")}
        <textarea name="body" rows={5} maxLength={5000} defaultValue={initial?.body} className="field mt-1.5 resize-y" />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="pinned" defaultChecked={initial?.pinned} className="size-4" />
        {t("pinLabel")}
      </label>
      {state.error && (
        <p role="alert" className="text-sm text-bad">
          {te(state.error)}
        </p>
      )}
      <div className="flex items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={pending}>
          {initial ? t("save") : t("post")}
        </button>
        {initial && onDone && (
          <button type="button" className="btn btn-ghost" onClick={onDone}>
            {t("cancel")}
          </button>
        )}
        {state.saved && !initial && !pending && (
          <span className="text-sm text-good" aria-live="polite">
            {t("posted")}
          </span>
        )}
      </div>
    </form>
  );
}
