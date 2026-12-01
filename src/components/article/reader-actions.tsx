"use client";

import { Button } from "@/components/ui/button";
import { Eyebrow } from "@/components/news/typography";
import { cn } from "@/lib/utils";
import { useReader, type FontSize } from "@/components/article/reader-context";

const sizeOptions: { value: FontSize; label: string }[] = [
  { value: "md", label: "標準" },
  { value: "lg", label: "大" },
];

/** 文字サイズ: 標準 / 大 segmented control (AC-43.05/06). Changes presentation only, never rights. */
export function FontSizeToggle({ className }: { className?: string }) {
  const { fontSize, setFontSize } = useReader();

  return (
    <div role="group" aria-label="文字サイズ" className={cn("flex items-center gap-gutter-xs", className)}>
      <Eyebrow tone="muted" className="hidden lg:inline">
        文字サイズ
      </Eyebrow>
      {sizeOptions.map((option) => {
        const active = fontSize === option.value;
        return (
          <Button
            key={option.value}
            type="button"
            size="sm"
            variant={active ? "default" : "outline"}
            aria-pressed={active}
            onClick={() => setFontSize(option.value)}
            className="h-8 px-gutter-sm font-label text-label-md"
          >
            {option.label}
          </Button>
        );
      })}
    </div>
  );
}
