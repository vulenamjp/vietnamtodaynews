import { MarketTicker } from "@/components/layout/market-ticker";
import { RenewalReminder } from "@/components/layout/renewal-reminder";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { TermsReminder } from "@/components/layout/terms-reminder";

type SiteFrameProps = {
  children: React.ReactNode;
  /** Section to underline in the navigation, e.g. "/category/technology" */
  activeHref?: string;
  /** Pass `null` to hide the market ticker, or a custom node (e.g. responsive variant) */
  ticker?: React.ReactNode | null;
  /** Pass a custom header (e.g. a responsive pair) instead of the default SiteHeader */
  header?: React.ReactNode;
  footer?: "full" | "minimal" | "none";
  /** Set false on the re-consent page itself. */
  termsReminder?: boolean;
};

/** Page chrome shared by every route: ticker, masthead, content, footer. */
export function SiteFrame({ children, activeHref, ticker, header, footer = "full", termsReminder = true }: SiteFrameProps) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      {ticker === undefined ? <MarketTicker /> : ticker}
      {header ?? <SiteHeader activeHref={activeHref} />}
      {termsReminder ? <TermsReminder /> : null}
      <RenewalReminder />
      {children}
      {footer === "none" ? null : <SiteFooter variant={footer} />}
    </div>
  );
}
