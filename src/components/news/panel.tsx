import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/**
 * Hairline-bordered surface used for every content block.
 * Built on shadcn Card; its ring and default radius are swapped for the
 * 1px outline-variant border and 2px corner from the design system.
 */
export function Panel({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <Card
      className={cn(
        "gap-0 rounded-sm border border-border bg-surface-lowest p-gutter-md ring-0 shadow-none",
        className
      )}
    >
      {children}
    </Card>
  );
}
