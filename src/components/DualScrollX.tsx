"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A horizontal scroller with a second scrollbar above its content, kept in
 * step with the one below. A wide table with many rows puts its only
 * scrollbar a page away from the columns you are looking at; this one sits
 * right under the header.
 *
 * The top bar is an empty strip as wide as the content, so the browser draws
 * a real scrollbar for it — dragging, clicking the track and keyboard all
 * behave natively. It only appears when there is something to scroll.
 */
export function DualScrollX({ children, label }: { children: React.ReactNode; label?: string }) {
  const top = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const el = body.current;
    if (!el) return;
    const measure = () => {
      setWidth(el.scrollWidth);
      setOverflows(el.scrollWidth > el.clientWidth + 1);
    };
    measure();
    // Content width changes with the data, the window, and the sidebar.
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, []);

  // Each side copies the other's position. Setting scrollLeft to the value it
  // already has fires no scroll event, so the two cannot loop.
  const follow = (from: HTMLDivElement | null, to: HTMLDivElement | null) => {
    if (from && to && to.scrollLeft !== from.scrollLeft) to.scrollLeft = from.scrollLeft;
  };

  return (
    <>
      <div
        ref={top}
        onScroll={() => follow(top.current, body.current)}
        aria-hidden="true"
        className={`overflow-x-auto overflow-y-hidden border-b border-edge ${overflows ? "" : "hidden"}`}
      >
        <div style={{ width, height: 1 }} />
      </div>
      {/*
        `relative` so absolutely positioned descendants — the sr-only label
        in the last header cell — resolve against this scroller instead of
        the viewport. Without it that 1px span sat past the right edge of
        the page and gave the whole document a horizontal scrollbar.
      */}
      <div
        ref={body}
        onScroll={() => follow(body.current, top.current)}
        role="region"
        aria-label={label}
        tabIndex={overflows ? 0 : undefined}
        className="relative overflow-x-auto"
      >
        {children}
      </div>
    </>
  );
}
