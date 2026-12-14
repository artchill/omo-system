"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { createIngestKeyAction } from "./actions";

/**
 * Creates the key the GitLab schedule uses. The key is shown once, here, and
 * only its hash is kept on the server, so a lost key is replaced, not shown.
 */
export function IngestKey({ isSet }: { isSet: boolean }) {
  const t = useTranslations("Wplus.gitlab");
  const [key, setKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();

  const create = () => {
    if (isSet && !key && !window.confirm(t("replaceConfirm"))) return;
    startTransition(async () => {
      const result = await createIngestKeyAction();
      setKey(result.key);
      setCopied(false);
    });
  };

  return (
    <div className="space-y-3">
      <button type="button" className="btn" disabled={pending} onClick={create}>
        {isSet || key ? t("replace") : t("create")}
      </button>
      {key && (
        <div className="space-y-2">
          <p className="text-sm text-bad">{t("copyNow")}</p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="glass break-all px-3 py-2 text-xs">{key}</code>
            <button
              type="button"
              className="btn"
              onClick={async () => {
                await navigator.clipboard.writeText(key);
                setCopied(true);
              }}
            >
              {copied ? t("copied") : t("copy")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
