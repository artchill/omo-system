"use client";

import { useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { LEAD_PAGE_SIZES } from "@/domain/enums";
import { setLeadPageSize } from "./actions";

/**
 * "Leads per page". A new size starts again at page 1: page 4 of 20-row
 * pages is a different set of leads from page 4 of 100-row pages, and may
 * not exist at all. The size goes into the address, so paging, back and
 * forward keep it, and into a cookie, so it is still chosen next visit.
 */
export function PageSizeSelect({ value }: { value: number }) {
  const t = useTranslations("Leads");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  const change = (next: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("size", next);
    params.delete("page");
    startTransition(async () => {
      await setLeadPageSize(Number(next));
      router.push(`${pathname}?${params.toString()}`);
    });
  };

  return (
    <label className="flex items-center gap-2 text-xs text-muted">
      {t("perPage")}
      <select
        value={String(value)}
        onChange={(e) => change(e.target.value)}
        disabled={pending}
        className="rounded-md border border-edge bg-surface px-2 py-1 text-xs text-foreground focus:border-accent focus:outline-none disabled:opacity-60"
      >
        {LEAD_PAGE_SIZES.map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
    </label>
  );
}
