import { plans, type BillingCycle } from "@/lib/news-data";

/**
 * Prices of the individual plan as charged, in one place: the subscribe page,
 * the final confirmation screen, the 特商法 page and the server-side check of
 * a request all read from here.
 */

export type RequestCycle = "monthly" | "yearly";

export const toBillingCycle: Record<RequestCycle, BillingCycle> = { monthly: "monthly", yearly: "annual" };

const yen = (s: string) => Number(s.replace(/,/g, ""));
export const formatYen = (n: number) => `${n.toLocaleString("ja-JP")}円`;

export type PlanPrice = {
  cycle: RequestCycle;
  planName: string;
  cycleLabel: string;
  /** Amount to pay for one period, tax included. */
  totalYen: number;
  period: string;
  /** e.g. "3,800円（税込）／1か月" */
  line: string;
};

export function planPrice(cycle: RequestCycle): PlanPrice {
  const standard = plans.find((p) => p.id === "standard")!;
  const perMonth = yen(standard.price[toBillingCycle[cycle]]);
  if (cycle === "monthly") {
    return { cycle, planName: standard.name, cycleLabel: "月額プラン", totalYen: perMonth, period: "1か月", line: `${formatYen(perMonth)}（税込）／1か月` };
  }
  const total = perMonth * 12;
  return { cycle, planName: standard.name, cycleLabel: "年額プラン", totalYen: total, period: "1年", line: `${formatYen(total)}（税込）／1年（月あたり${formatYen(perMonth)}）` };
}

export function parseRequestCycle(value: unknown): RequestCycle | null {
  return value === "monthly" || value === "yearly" ? value : null;
}
