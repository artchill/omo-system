"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Icon } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { SOURCE_GRADES } from "@/domain/enums";
import { createSourceAction, updateSourceAction } from "./actions";

type Sub = { id?: number; name: string; key: string };

interface Props {
  /** The source to edit; omitted when adding one. */
  source?: {
    id: number;
    name: string;
    grade: string;
    active: number;
    subs: { id: number; name: string; usage: number }[];
  };
}

let nextKey = 0;
const freshKey = () => `new-${nextKey++}`;

/**
 * Adds or edits a source and its sub-sources.
 *
 * Sub-sources are edited in place: renaming one keeps it the same entry, so
 * the leads that have it follow the new name. Removing one that leads use
 * hides it from the pickers instead of deleting it, and the row says so
 * before you save.
 */
export function SourceModal({ source }: Props) {
  const t = useTranslations("Sources");
  const tc = useTranslations("Common");
  const te = useTranslations("Errors");
  const isEdit = !!source;

  const initial = (): Sub[] =>
    source?.subs.map((s) => ({ id: s.id, name: s.name, key: `id-${s.id}` })) ?? [];
  const usage = new Map(source?.subs.map((s) => [s.id, s.usage]) ?? []);

  const [open, setOpen] = useState(false);
  const [subs, setSubs] = useState<Sub[]>(initial);
  const [error, setError] = useState<"name" | "sourceNameTaken" | "notFound" | null>(null);
  const [pending, startTransition] = useTransition();

  const show = () => {
    setSubs(initial());
    setError(null);
    setOpen(true);
  };
  const removed = (source?.subs ?? []).filter((s) => !subs.some((x) => x.id === s.id));
  const hiddenOnSave = removed.filter((s) => s.usage > 0);

  const submit = (fd: FormData) => {
    fd.set("subs", JSON.stringify(subs.map(({ id, name }) => ({ id, name }))));
    startTransition(async () => {
      const result = isEdit ? await updateSourceAction(fd) : await createSourceAction(fd);
      if (result?.error) setError(result.error);
      else setOpen(false);
    });
  };

  return (
    <>
      {isEdit ? (
        <button type="button" onClick={show} className="btn btn-ghost text-xs">
          <Icon name="edit" />
          {t("edit")}
        </button>
      ) : (
        <button type="button" onClick={show} className="btn btn-primary text-sm">
          <Icon name="plus" />
          {t("add")}
        </button>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={isEdit ? `${t("edit")} — ${source.name}` : t("add")}
      >
        <form action={submit}>
          {isEdit && <input type="hidden" name="id" value={source.id} />}

          {error && (
            <p role="alert" className="mb-4 rounded-lg border border-bad/40 bg-bad/10 px-3 py-2 text-sm text-bad">
              {te(error === "notFound" ? "generic" : error)}
            </p>
          )}

          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_9rem]">
            <div className="min-w-0">
              <label htmlFor="source-name" className="mb-1.5 block text-xs font-medium text-muted">
                {t("name")}
              </label>
              <input
                id="source-name"
                name="name"
                required
                maxLength={50}
                defaultValue={source?.name ?? ""}
                className="field"
              />
            </div>
            <div>
              <label htmlFor="source-grade" className="mb-1.5 block text-xs font-medium text-muted">
                {t("grade")}
              </label>
              <select
                id="source-grade"
                name="grade"
                defaultValue={source?.grade ?? ""}
                className="field"
              >
                <option value="">{t("gradeUnset")}</option>
                {SOURCE_GRADES.map((g) => (
                  <option key={g} value={g}>
                    {g === "-" ? t("gradeNone") : g}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* ── Sub-sources ── */}
          <fieldset className="mt-5">
            <legend className="mb-2 text-xs font-medium text-muted">{t("subSources")}</legend>
            <ul className="space-y-2">
              {subs.map((s, i) => (
                <li key={s.key} className="flex items-center gap-2">
                  <input
                    value={s.name}
                    maxLength={50}
                    aria-label={`${t("subSources")} ${i + 1}`}
                    placeholder={t("subPlaceholder")}
                    onChange={(e) =>
                      setSubs((list) =>
                        list.map((x) => (x.key === s.key ? { ...x, name: e.target.value } : x)),
                      )
                    }
                    className="field"
                  />
                  {s.id !== undefined && (usage.get(s.id) ?? 0) > 0 && (
                    <span className="shrink-0 text-xs tabular-nums text-muted" title={t("subUsage", { count: usage.get(s.id) ?? 0 })}>
                      {usage.get(s.id)}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setSubs((list) => list.filter((x) => x.key !== s.key))}
                    aria-label={t("removeSub", { name: s.name || "—" })}
                    className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-strong hover:text-bad"
                  >
                    <Icon name="x" />
                  </button>
                </li>
              ))}
            </ul>
            {subs.length === 0 && <p className="text-sm text-muted">{t("noSubs")}</p>}
            <button
              type="button"
              onClick={() => setSubs((list) => [...list, { name: "", key: freshKey() }])}
              className="btn btn-ghost mt-3 text-xs"
            >
              <Icon name="plus" />
              {t("addSub")}
            </button>

            {hiddenOnSave.length > 0 && (
              <p className="mt-3 text-xs text-warn">
                {t("subsHiddenNote", { names: hiddenOnSave.map((s) => s.name).join("、") })}
              </p>
            )}
          </fieldset>

          {isEdit && (
            <label className="mt-5 flex cursor-pointer select-none items-center gap-2.5 text-sm">
              <input
                type="checkbox"
                className="size-4 rounded accent-[var(--accent-to)]"
                name="active"
                defaultChecked={source.active === 1}
              />
              {t("active")}
            </label>
          )}

          <div className="mt-6 flex justify-end gap-3">
            <button type="button" onClick={() => setOpen(false)} className="btn btn-ghost">
              {tc("cancel")}
            </button>
            <button type="submit" disabled={pending} className="btn btn-primary">
              {tc("save")}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
