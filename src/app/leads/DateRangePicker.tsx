"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { todayISO } from "@/lib/format";

interface Props {
  /** Current range as YYYY-MM-DD, either may be empty. */
  from: string;
  to: string;
  locale: string;
  labels: Record<string, string>;
  onClose: () => void;
  onApply: (from: string, to: string) => void;
}

/** How far the calendar reaches, in months either side of today. */
const MONTHS_BACK = 18;
const MONTHS_FORWARD = 3;

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

/** Days in a month, and the weekday its 1st falls on (0 = Sunday). */
function monthShape(year: number, month: number) {
  return {
    days: new Date(Date.UTC(year, month + 1, 0)).getUTCDate(),
    firstWeekday: new Date(Date.UTC(year, month, 1)).getUTCDay(),
  };
}

/**
 * A calendar range picker: tap a start date, tap an end date, Save.
 *
 * Replaces a pair of native date inputs, which made the person type or spin
 * through two dates with no sense of how far apart they were. Here the span
 * is visible as a band across the weeks it covers.
 */
export function DateRangePicker({
  from,
  to,
  locale,
  labels,
  onClose,
  onApply,
}: Props) {
  const [start, setStart] = useState(from);
  const [end, setEnd] = useState(to);
  const scrollRef = useRef<HTMLDivElement>(null);
  const currentMonthRef = useRef<HTMLDivElement>(null);
  const today = todayISO();

  // Open on the month the person is most likely to want: the start of the
  // current range, else today.
  useEffect(() => {
    const t = setTimeout(() => {
      const target = currentMonthRef.current;
      const scroller = scrollRef.current;
      if (!target || !scroller) return;
      // Setting scrollTop directly rather than scrollIntoView, which also
      // scrolls the page behind the dialog and can land on the wrong
      // ancestor when the target sits inside a nested scroll container.
      scroller.scrollTop = target.offsetTop - scroller.offsetTop;
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const months = useMemo(() => {
    const [ty, tm] = today.split("-").map(Number);
    const out: { year: number; month: number }[] = [];
    for (let i = -MONTHS_BACK; i <= MONTHS_FORWARD; i++) {
      const d = new Date(Date.UTC(ty, tm - 1 + i, 1));
      out.push({ year: d.getUTCFullYear(), month: d.getUTCMonth() });
    }
    return out;
  }, [today]);

  const anchorMonth = (start || today).slice(0, 7);

  const monthLabel = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, { year: "numeric", month: "long" }),
    [locale],
  );

  const weekdays = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(locale, { weekday: "narrow" });
    // 2026-11-01 is a Sunday, so this walks Sunday through Saturday.
    return Array.from({ length: 7 }, (_, i) =>
      fmt.format(new Date(Date.UTC(2026, 10, 1 + i))),
    );
  }, [locale]);

  const rangeLabel = useMemo(() => {
    if (!start) return labels.pickStart;
    const fmt = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" });
    const d = (s: string) => {
      const [y, m, day] = s.split("-").map(Number);
      return fmt.format(new Date(Date.UTC(y, m - 1, day)));
    };
    return end ? `${d(start)} – ${d(end)}` : `${d(start)} – …`;
  }, [start, end, locale, labels.pickStart]);

  function pick(day: string) {
    // First tap sets the start; a tap before it restarts rather than making
    // an impossible backwards range.
    if (!start || end || day < start) {
      setStart(day);
      setEnd("");
      return;
    }
    setEnd(day);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-scrim p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={labels.selectedRange}
        className="flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-edge bg-popover shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header: what is selected so far */}
        <div className="bg-gradient-to-br from-blue-600 to-cyan-500 px-5 py-4 text-white">
          <div className="mb-3 flex items-center justify-between">
            <button
              onClick={onClose}
              aria-label={labels.cancel}
              className="rounded-lg p-1 text-white/90 transition-colors hover:bg-surface-strong"
            >
              ✕
            </button>
            <button
              onClick={() => onApply(start, end || start)}
              disabled={!start}
              className="rounded-lg px-3 py-1 text-sm font-semibold tracking-wide transition-colors hover:bg-surface-strong disabled:opacity-50"
            >
              {labels.save}
            </button>
          </div>
          <p className="text-[0.7rem] uppercase tracking-wider text-white/75">
            {labels.selectedRange}
          </p>
          <p className="mt-0.5 text-2xl font-semibold">{rangeLabel}</p>
          {start && !end && (
            <p className="mt-1 text-xs text-white/80">{labels.pickEnd}</p>
          )}
        </div>

        {/* Weekday rail stays put while the months scroll under it */}
        <div className="grid grid-cols-7 border-b border-edge px-3 py-2 text-center text-xs text-muted">
          {weekdays.map((w, i) => (
            <span key={i}>{w}</span>
          ))}
        </div>

        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
          {months.map(({ year, month }) => {
            const { days, firstWeekday } = monthShape(year, month);
            const key = `${year}-${pad(month + 1)}`;
            return (
              <div
                key={key}
                ref={key === anchorMonth ? currentMonthRef : undefined}
                className="pt-4"
              >
                <p className="mb-2 px-1 text-sm text-muted">
                  {monthLabel.format(new Date(Date.UTC(year, month, 1)))}
                </p>
                <div className="grid grid-cols-7">
                  {Array.from({ length: firstWeekday }, (_, i) => (
                    <span key={`blank-${i}`} />
                  ))}
                  {Array.from({ length: days }, (_, i) => {
                    const day = iso(year, month, i + 1);
                    const isStart = day === start;
                    const isEnd = day === end;
                    const inRange = !!end && day > start && day < end;
                    const isToday = day === today;
                    const weekday = (firstWeekday + i) % 7;

                    return (
                      <div
                        key={day}
                        // The band is painted on the cell so it joins up
                        // across the week; the endpoints round it off.
                        className={[
                          "flex justify-center py-0.5",
                          inRange ? "bg-accent/10" : "",
                          isStart && end ? "rounded-l-full bg-accent/10" : "",
                          isEnd ? "rounded-r-full bg-accent/10" : "",
                          weekday === 0 ? "rounded-l-full" : "",
                          weekday === 6 ? "rounded-r-full" : "",
                        ].join(" ")}
                      >
                        <button
                          type="button"
                          onClick={() => pick(day)}
                          aria-pressed={isStart || isEnd}
                          className={[
                            "flex size-9 items-center justify-center rounded-full text-sm transition-colors",
                            isStart || isEnd
                              ? "bg-accent font-semibold text-white"
                              : "hover:bg-surface-strong",
                            isToday && !isStart && !isEnd
                              ? "ring-1 ring-inset ring-accent/70"
                              : "",
                          ].join(" ")}
                        >
                          {i + 1}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between border-t border-edge px-4 py-3">
          <button
            className="btn btn-ghost text-sm"
            onClick={() => {
              setStart("");
              setEnd("");
            }}
          >
            {labels.clearRange}
          </button>
          <div className="flex gap-2">
            <button className="btn btn-ghost" onClick={onClose}>
              {labels.cancel}
            </button>
            <button
              className="btn btn-primary"
              disabled={!start}
              onClick={() => onApply(start, end || start)}
            >
              {labels.save}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
