"use client";

import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { setTheme } from "@/app/actions";
import { THEMES, type Theme } from "@/domain/theme";
import { Icon, type IconName } from "./Icon";

const ICONS: Record<Theme, IconName> = {
  dark: "moon",
  light: "sun",
};

export function ThemeSwitcher({ current }: { current: Theme }) {
  const t = useTranslations("ThemeSwitcher");
  const [pending, startTransition] = useTransition();

  function choose(next: Theme) {
    // Flip the attribute first so the change is instant; the server render
    // that follows writes the same value, so the two agree.
    globalThis.document?.documentElement.setAttribute("data-theme", next);
    startTransition(() => void setTheme(next));
  }

  return (
    <div
      role="group"
      aria-label={t("label")}
      className="inline-flex rounded-xl border border-edge bg-surface p-1"
    >
      {THEMES.map((theme) => {
        const active = theme === current;
        return (
          <button
            key={theme}
            type="button"
            aria-pressed={active}
            disabled={pending || active}
            title={t(theme)}
            onClick={() => choose(theme)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
              active
                ? "bg-gradient-to-r from-blue-500 to-cyan-400 text-on-accent"
                : "text-muted hover:text-foreground"
            }`}
          >
            <Icon name={ICONS[theme]} className="size-3.5" />
            {t(theme)}
          </button>
        );
      })}
    </div>
  );
}
