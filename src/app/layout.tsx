import type { Metadata } from "next";
import { Noto_Sans_JP, Noto_Serif_JP, Source_Code_Pro } from "next/font/google";
import "./globals.css";

// Brand typography: Serif for headlines, Sans for UI/body, Mono for market figures.
const notoSansJP = Noto_Sans_JP({
  variable: "--font-noto-sans-jp",
  weight: ["400", "600", "700"],
  preload: false,
  display: "swap",
});

const notoSerifJP = Noto_Serif_JP({
  variable: "--font-noto-serif-jp",
  weight: ["700"],
  preload: false,
  display: "swap",
});

const sourceCodePro = Source_Code_Pro({
  variable: "--font-source-code-pro",
  weight: ["600"],
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  // Absolute URLs for canonical / OG tags (US-44).
  metadataBase: new URL(process.env.APP_BASE_URL ?? "http://localhost:3000"),
  title: {
    default: "Vietnam Today News",
    template: "%s | Vietnam Today News",
  },
  description:
    "ハノイ・ホーチミン・東京を拠点とするベトナム経済情報メディア。産業・金融・法改正ニュースとマーケット分析を毎日お届けします。",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ja"
      className={`${notoSansJP.variable} ${notoSerifJP.variable} ${sourceCodePro.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-background text-foreground">
        {children}
      </body>
    </html>
  );
}
