"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import type { FormState } from "@/lib/errors";
import { updateMyContactAction } from "./actions";

type Props = { phone: string; lineId: string; editable: readonly ("phone" | "line_id")[] };

export function ContactForm({ phone, lineId, editable }: Props) {
  const t = useTranslations("Account");
  const tu = useTranslations("Users");
  const te = useTranslations("Errors");
  const [state, formAction, pending] = useActionState<FormState, FormData>(updateMyContactAction, {});

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          {tu("phone")}
          <input
            name="phone"
            defaultValue={phone}
            maxLength={30}
            autoComplete="tel"
            inputMode="tel"
            disabled={!editable.includes("phone")}
            className="field mt-1.5"
          />
        </label>
        <label className="block text-sm font-medium">
          {tu("lineId")}
          <input
            name="line_id"
            defaultValue={lineId}
            maxLength={60}
            autoComplete="off"
            disabled={!editable.includes("line_id")}
            className="field mt-1.5"
          />
        </label>
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-bad">
          {te(state.error)}
        </p>
      )}
      <div className="flex items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={pending}>
          {t("saveContact")}
        </button>
        {state.saved && !pending && (
          <span className="text-sm text-good" aria-live="polite">
            {t("saved")}
          </span>
        )}
      </div>
    </form>
  );
}
