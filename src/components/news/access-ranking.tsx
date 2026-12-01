"use client";

import Link from "next/link";

import { Panel } from "@/components/news/panel";
import { RankBadge } from "@/components/news/members-badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { RankedItem } from "@/lib/news-data";

type AccessRankingProps = {
  title?: string;
  periods: Record<string, { label: string; items: RankedItem[] }>;
  defaultPeriod?: string;
};

/** Ranked story list with a period switch (24時間 / 週間). */
export function AccessRanking({ title = "アクセスランキング", periods, defaultPeriod }: AccessRankingProps) {
  const keys = Object.keys(periods);
  const initial = defaultPeriod ?? keys[0];

  return (
    <Panel className="gap-gutter-sm">
      <h2 className="font-title text-title-lg text-foreground">{title}</h2>
      <Tabs defaultValue={initial} className="gap-gutter-sm">
        <TabsList
          variant="line"
          aria-label="ランキング期間"
          className="h-auto w-full justify-start gap-gutter-lg rounded-none border-b border-border bg-transparent p-0"
        >
          {keys.map((key) => (
            <TabsTrigger
              key={key}
              value={key}
              className="-mb-px h-auto flex-none rounded-none border-0 border-b-2 border-transparent px-0 pb-gutter-sm font-label after:hidden text-label-lg text-on-surface-variant shadow-none data-active:border-primary data-active:text-primary hover:text-foreground"
            >
              {periods[key].label}
            </TabsTrigger>
          ))}
        </TabsList>

        {keys.map((key) => (
          <TabsContent key={key} value={key} className="pt-gutter-xs">
            {periods[key].items.length === 0 ? (
              <p className="py-gutter-sm font-body text-body-md text-on-surface-variant">まだ集計できる閲覧データがありません。</p>
            ) : null}
            <ol className="flex flex-col divide-y divide-border">
              {periods[key].items.map((item, index) => (
                <li key={item.href}>
                  <Link href={item.href} className="group flex items-start gap-gutter-sm py-gutter-sm max-lg:min-h-11">
                    <RankBadge rank={index + 1} />
                    <span className="font-body text-body-md text-foreground transition-colors duration-state-change ease-state-change group-hover:text-primary">
                      {item.title}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </TabsContent>
        ))}
      </Tabs>
    </Panel>
  );
}
