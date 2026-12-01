import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Panel } from "@/components/news/panel";
import { cn } from "@/lib/utils";

type SubscribeCtaProps = {
  title: string;
  body: string;
  cta: string;
  href?: string;
  className?: string;
};

/** Subscription call-to-action panel, shown in article rails and on the magazine pages. */
export function SubscribeCta({ title, body, cta, href = "/subscribe", className }: SubscribeCtaProps) {
  return (
    <Panel className={cn("flex flex-col gap-gutter-sm bg-surface-low", className)}>
      <h2 className="font-title text-title-lg text-primary">{title}</h2>
      <p className="font-body text-body-md text-on-surface-variant">{body}</p>
      <Button nativeButton={false} className="mt-gutter-xs h-auto w-full py-gutter-sm font-label text-label-lg" render={<Link href={href} />}>
        {cta}
      </Button>
    </Panel>
  );
}
