"use client";

import { useTranslations } from "next-intl";
import { useActionState, useEffect, useRef } from "react";
import type { FormState } from "@/lib/errors";
import { changeMyPasswordAction } from "./actions";

export function PasswordForm() {
  const t = useTranslations("Account");
  const te = useTranslations("Errors");
  const [state, formAction, pending] = useActionState<FormState, FormData>(changeMyPasswordAction, {});
  const form = useRef<HTMLFormElement>(null);

  // Clear the fields once the change has gone through.
  useEffect(() => {
    if (state.saved) form.current?.reset();
  }, [state]);

  return (
    <form ref={form} action={formAction} className="space-y-4">
      <label className="block text-sm font-medium sm:max-w-sm">
        {t("currentPassword")}
        <input name="currentPassword" type="password" required maxLength={200} autoComplete="current-password" className="field mt-1.5" />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          {t("newPassword")}
          <input name="newPassword" type="password" required minLength={10} maxLength={200} autoComplete="new-password" className="field mt-1.5" />
          <span className="mt-1 block text-xs font-normal text-muted">{t("passwordHint")}</span>
        </label>
        <label className="block text-sm font-medium">
          {t("confirmPassword")}
          <input name="confirmPassword" type="password" required minLength={10} maxLength={200} autoComplete="new-password" className="field mt-1.5" />
        </label>
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-bad">
          {te(state.error)}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={pending}>
          {t("changePassword")}
        </button>
        {state.saved && !pending && (
          <span className="text-sm text-good" aria-live="polite">
            {t("passwordChanged")}
          </span>
        )}
      </div>
    </form>
  );
}
