import { Eyebrow } from "@/components/news/typography";
import { cn } from "@/lib/utils";

type Metric = { label: string; value: string; tone?: "primary" | "up" | "default" };

const valueTone = {
  primary: "text-primary",
  up: "text-market-up",
  default: "text-foreground",
} as const;

/**
 * Three-up key figures callout inside an article. Values use title-lg on
 * mobile and headline-md (serif) from lg up, matching the two mock screens.
 */
export function KeyMetrics({ metrics, className }: { metrics: Metric[]; className?: string }) {
  return (
    <dl
      className={cn(
        "grid grid-cols-3 gap-gutter-sm rounded-sm border border-border bg-surface-low p-gutter-sm lg:gap-gutter-md lg:p-gutter-md",
        className
      )}
    >
      {metrics.map((metric) => (
        <div key={metric.label} className="flex min-w-0 flex-col gap-gutter-xs">
          <dt>
            <Eyebrow tone="muted">{metric.label}</Eyebrow>
          </dt>
          <dd
            className={cn(
              "m-0 font-title text-title-lg tabular-nums lg:font-headline lg:text-headline-md",
              valueTone[metric.tone ?? "default"]
            )}
          >
            {metric.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
