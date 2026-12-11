"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Icon } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { deleteSourceAction } from "./actions";

interface Props {
  id: number;
  name: string;
  /** Leads and submissions pointing at this source when the page rendered. */
  usage: number;
}

/**
 * Delete with a confirmation. A source still in use is explained, not offered:
 * the dialog says how many leads use it and points to deactivating instead.
 * The server repeats that check, so a lead added in the meantime still stops
 * the delete — and the dialog then shows the fresh count.
 */
export function DeleteSourceButton({ id, name, usage }: Props) {
  const t = useTranslations("Sources.delete");
  const tc = useTranslations("Common");
  const [open, setOpen] = useState(false);
  const [inUse, setInUse] = useState(usage);
  const [pending, startTransition] = useTransition();

  const confirm = () =>
    startTransition(async () => {
      const result = await deleteSourceAction(id);
      if (result.error === "inUse") setInUse(result.count ?? 1);
      else setOpen(false); // deleted, or already gone: either way, done
    });

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setInUse(usage);
          setOpen(true);
        }}
        className="btn btn-ghost text-xs hover:!text-bad"
        aria-label={t("buttonFor", { name })}
      >
        <Icon name="trash" />
        {t("button")}
      </button>

      <Modal open={open} onClose={() => setOpen(false)} title={t("title")}>
        {inUse > 0 ? (
          <div className="space-y-3 text-sm">
            <p>{t("inUse", { name, count: inUse })}</p>
            <p className="text-muted">{t("deactivateHint")}</p>
          </div>
        ) : (
          <p className="text-sm">{t("confirm", { name })}</p>
        )}

        <div className="mt-6 flex justify-end gap-3">
          <button type="button" onClick={() => setOpen(false)} className="btn btn-ghost">
            {inUse > 0 ? tc("close") : tc("cancel")}
          </button>
          {inUse === 0 && (
            <button
              type="button"
              onClick={confirm}
              disabled={pending}
              className="btn btn-danger"
            >
              <Icon name="trash" />
              {pending ? t("deleting") : t("button")}
            </button>
          )}
        </div>
      </Modal>
    </>
  );
}
