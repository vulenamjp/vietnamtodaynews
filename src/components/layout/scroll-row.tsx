"use client";

import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

const FADE = "32px";

/**
 * A horizontally scrolling row (category bar, ticker) that fades out at the
 * edge where more content is hidden, so readers can tell it scrolls. The
 * fade only appears while there is something to scroll to on that side, and
 * the current section (aria-current="page") is scrolled into view on load.
 */
export function ScrollRow({
  as: Tag = "div",
  className,
  children,
  ...rest
}: { as?: "div" | "nav"; className?: string; children: React.ReactNode } & React.AriaAttributes) {
  const ref = useRef<HTMLElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const current = el.querySelector<HTMLElement>('[aria-current="page"]');
    if (current && el.scrollWidth > el.clientWidth) {
      const left = current.offsetLeft - el.offsetLeft;
      if (left + current.offsetWidth > el.clientWidth) el.scrollLeft = left - Number.parseInt(FADE, 10);
    }
    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      setEdges({ start: el.scrollLeft > 1, end: max - el.scrollLeft > 1 });
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, []);

  const mask =
    edges.start || edges.end
      ? `linear-gradient(to right, ${edges.start ? "transparent" : "black"}, black ${FADE}, black calc(100% - ${FADE}), ${edges.end ? "transparent" : "black"})`
      : undefined;

  return (
    <Tag
      ref={ref as React.Ref<HTMLDivElement>}
      className={cn("overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", className)}
      style={mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
      {...rest}
    >
      {children}
    </Tag>
  );
}
