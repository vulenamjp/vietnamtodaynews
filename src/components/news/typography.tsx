import { cn } from "@/lib/utils";

type Tone = "primary" | "muted" | "default" | "up" | "down" | "premium";

const toneClass: Record<Tone, string> = {
  primary: "text-primary",
  muted: "text-on-surface-variant",
  default: "text-foreground",
  up: "text-market-up",
  down: "text-market-down",
  premium: "text-premium",
};

/** label-md category / kicker text */
export function Eyebrow({
  children,
  tone = "primary",
  className,
}: {
  children: React.ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <span className={cn("font-label text-label-md", toneClass[tone], className)}>{children}</span>
  );
}

/** mono-md tabular figures for timestamps and market data */
export function Figure({
  children,
  tone = "default",
  className,
}: {
  children: React.ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <span className={cn("font-mono text-mono-md tabular-nums", toneClass[tone], className)}>
      {children}
    </span>
  );
}

/**
 * Display headline. Uses display-lg on desktop and display-lg-mobile below lg,
 * matching the "-mobile" counterpart rule in the design system.
 */
export function DisplayHeading({
  as: Tag = "h1",
  children,
  className,
}: {
  as?: "h1" | "h2";
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Tag
      className={cn(
        "font-display text-display-lg-mobile text-balance text-foreground lg:text-display-lg",
        className
      )}
    >
      {children}
    </Tag>
  );
}

/** headline-md section title, e.g. "主要ニュース" */
export function SectionTitle({
  as: Tag = "h2",
  children,
  className,
}: {
  as?: "h1" | "h2" | "h3";
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Tag className={cn("font-headline text-headline-md text-foreground", className)}>{children}</Tag>
  );
}
