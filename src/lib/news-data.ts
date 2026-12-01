/**
 * Editorial content taken from the mock screens in ui-ux-design/.
 * Keeping it in one typed module lets every page reuse the same
 * articles, prices and market figures instead of duplicating JSX text.
 */

export type Direction = "up" | "down" | "flat";

// ---------------------------------------------------------------------------
// Imagery: demo photographs served from public/demo (DEMO CONTENT ONLY).
// Licensed stand-ins from Wikimedia Commons; credits in docs/demo-photo-credits.md.
// ---------------------------------------------------------------------------

export const images = {
  semiconductorCleanroom: "/demo/semiconductor-cleanroom.webp",
  hcmcSkyline: "/demo/hcmc-skyline.webp",
  haiphongPort: "/demo/haiphong-port.webp",
  hanoiAiOffice: "/demo/data-center.webp",
  offshoreWind: "/demo/offshore-wind.webp",
  bankHeadquarters: "/demo/financial-district.webp",
  economicForum: "/demo/convention-center.webp",
} as const;

export type ImageKey = keyof typeof images;

// ---------------------------------------------------------------------------
// Navigation & site chrome
// ---------------------------------------------------------------------------

export const siteName = "Vietnam Today News";


export type MarketQuote = {
  label: string;
  value: string;
  change: string;
  direction: Direction;
  /** Shown in the compact mobile ticker strip */
  compact?: boolean;
};

// Market figures: only live exchange rates are shown (US-69, src/server/fx).
// The sample stock indicators (VN-Index, HNX-Index, VN30, 日経平均, FPT) were
// removed on 2026-12-01 until a real data source is chosen (ASM-14).

export const breakingNews = {
  label: "速報",
  title: "ベトナム国家銀行、政策金利を4.5%に据え置き—為替安定と成長支援を両立",
  time: "15:12",
  href: "#",
};

// ---------------------------------------------------------------------------
// Articles
// ---------------------------------------------------------------------------

export type ArticleSummary = {
  slug: string;
  category: string;
  time: string;
  title: string;
  dek?: string;
  image?: ImageKey;
  imageAlt?: string;
  membersOnly?: boolean;
};

export type Article = ArticleSummary & {
  byline: { name: string; initial: string; role: string; beat: string };
  readingMinutes: number;
  dateline: string;
  figure: { image: ImageKey; alt: string; caption: string };
  metrics: { label: string; value: string; tone?: "primary" | "up" | "default" }[];
  body: { type: "p" | "h2"; text: string }[];
  related: ArticleSummary[];
  comments: number;
};

export const leadArticle = {
  slug: "semiconductor-strategy",
  category: "産業・テクノロジー",
  time: "14:45",
  title: "ベトナム半導体戦略が本格始動、日米韓の投資加速でGDP7.1%成長へ",
  dek: "ハノイ発—ベトナム政府は2030年までの半導体人材5万人育成計画を前倒しし、バクニン省やホーチミン市のハイテク特区で後工程拠点の誘致を拡大している。外資系企業の投資額は前年比34%増に達した。",
  image: "semiconductorCleanroom",
  imageAlt: "ベトナムの半導体クリーンルームでシリコンウエハーを検査する技術者",
  membersOnly: true,
} satisfies ArticleSummary & { image: ImageKey; imageAlt: string };

export const leadRelatedHeadlines = [
  { href: "#", text: "日系半導体製造装置メーカー、北部工業団地に新サービス拠点を開設" },
  { href: "#", text: "電力供給網の増強急ぐ、再エネ直接購入制度（DPPA）が外資の追い風に" },
];

export type NewsItem = {
  href: string;
  category: string;
  time: string;
  title: string;
  image?: ImageKey;
  imageAlt?: string;
};

export const topNews: NewsItem[] = [
  { href: "#", category: "経済・金融", time: "13:50", title: "ホーチミン金融特区、法整備へ", image: "hcmcSkyline", imageAlt: "ホーチミン市金融街の夜景" },
  { href: "#", category: "物流・貿易", time: "12:15", title: "ハイフォン港取扱量、18%増", image: "haiphongPort", imageAlt: "ハイフォン港のコンテナターミナル" },
  { href: "#", category: "テクノロジー", time: "11:05", title: "FPT、日本向け生成AI支援で増収見込む", image: "hanoiAiOffice", imageAlt: "ハノイのAI開発拠点" },
  { href: "#", category: "政治・外交", time: "09:40", title: "南北高速鉄道、国会が670億ドル方針を承認" },
  { href: "#", category: "小売・消費", time: "08:55", title: "イオン、北部で大型商業施設を2店新設" },
  { href: "#", category: "自動車・EV", time: "08:10", title: "ビンファスト、東南アジアで充電網を拡大" },
  { href: "#", category: "不動産", time: "07:30", title: "改正土地法の施行で住宅供給に回復の兆し" },
];

export type RankedItem = { href: string; title: string };

export const accessRanking: Record<"24h" | "week", { label: string; items: RankedItem[] }> = {
  "24h": {
    label: "24時間",
    items: [
      { href: "#", title: "ベトナム半導体戦略が本格始動、日米韓の投資加速" },
      { href: "#", title: "南北高速鉄道計画、国会が基本方針を承認" },
      { href: "#", title: "イオン、ベトナム北部で大型商業施設を2店舗新設" },
      { href: "#", title: "ホーチミン都市鉄道1号線、全線開業に向けた最終試運転" },
    ],
  },
  week: {
    label: "週間",
    items: [
      { href: "#", title: "日越経済連携の新たな柱—脱炭素とデジタル人材" },
      { href: "#", title: "ビンファスト、東南アジアでのEV充電網拡大を発表" },
      { href: "#", title: "ベトナム不動産市場、改正土地法施行で回復の兆し" },
    ],
  },
};

export type SpotlightCard = {
  href: string;
  category: string;
  date: string;
  title: string;
  excerpt: string;
  image: ImageKey | string;
  imageAlt: string;
  badge?: "members" | "unlocked";
};

export const spotlightSections: {
  id: string;
  title: string;
  href: string;
  linkLabel: string;
  cards: SpotlightCard[];
}[] = [
  {
    id: "technology",
    title: "産業・テクノロジー特集",
    href: "/category/technology",
    linkLabel: "テクノロジー一覧へ",
    cards: [
      { href: "#", category: "テクノロジー", date: "11月30日", title: "ハノイAI研究拠点、500人育成へ", excerpt: "産業向け生成AIとエッジコンピューティングの実用化を加速します。", image: "hanoiAiOffice", imageAlt: "ハノイのITオフィスで開発を行う若手エンジニア" },
      { href: "#", category: "サプライチェーン", date: "11月29日", title: "北部港湾の自動化投資が急拡大", excerpt: "大水深バースの増設により大型コンテナ船の直接寄港が増加しています。", image: "haiphongPort", imageAlt: "ハイフォン港でのコンテナ船積載作業" },
      { href: "#", category: "金融・資本市場", date: "11月29日", title: "ベトナム株、新興国指数へ格上げ視野", excerpt: "事前資金規制の緩和を受け、機関投資家の評価が高まっています。", image: "hcmcSkyline", imageAlt: "ホーチミン市中心部の商業エリア" },
    ],
  },
  {
    id: "economy",
    title: "経済・金融",
    href: "/category/economy",
    linkLabel: "経済・金融一覧へ",
    cards: [
      { href: "#", category: "金融政策", date: "11月30日", title: "ベトナム中銀、金利4.5%据え置き", excerpt: "ドン相場の安定と国内企業の資金繰り支援を両立させる方針です。", image: "bankHeadquarters", imageAlt: "ハノイの商業銀行本店ビル" },
      { href: "#", category: "エネルギー", date: "11月29日", title: "再エネ直接購入制度が本格稼働", excerpt: "外資系製造業の脱炭素調達を後押しし、洋上風力投資が加速します。", image: "offshoreWind", imageAlt: "ベトナム南部沿岸の洋上風力発電設備" },
      { href: "#", category: "マクロ経済", date: "11月28日", title: "個人消費が回復、年末商戦に活気", excerpt: "付加価値税の減税延長が小売売上高の押し上げに寄与しています。", image: "hcmcSkyline", imageAlt: "ホーチミン市中心部の商業エリア" },
    ],
  },
  {
    id: "politics",
    title: "政治・アジア外交",
    href: "/category/politics",
    linkLabel: "政治・外交一覧へ",
    cards: [
      { href: "#", category: "日越関係", date: "11月30日", title: "日越経済対話、脱炭素で新合意", excerpt: "重要鉱物と次世代インフラ分野での官民協力を拡大します。", image: "economicForum", imageAlt: "ハノイで開催された国際経済フォーラム" },
      { href: "#", category: "インフラ政策", date: "11月29日", title: "南北高速鉄道、国際入札の準備加速", excerpt: "2027年の着工を目指し、技術移転の枠組みを検討しています。", image: "haiphongPort", imageAlt: "物流インフラ整備が進む港湾施設" },
      { href: "#", category: "通商・外交", date: "11月28日", title: "半導体人材育成で日米と連携強化", excerpt: "国立大学への先端設計ラボ開設に向けた支援策がまとまりました。", image: "semiconductorCleanroom", imageAlt: "先端半導体製造拠点の内部" },
    ],
  },
];

// ---------------------------------------------------------------------------
// Article detail
// ---------------------------------------------------------------------------

export const semiconductorArticle: Article = {
  slug: "semiconductor-strategy",
  category: "産業・テクノロジー",
  time: "14:45",
  dateline: "2026年11月30日 14:45 JST",
  readingMinutes: 4,
  title: leadArticle.title,
  membersOnly: true,
  comments: 18,
  figure: {
    image: "semiconductorCleanroom",
    alt: "ベトナムの半導体クリーンルームでシリコンウエハーを検査する技術者",
    caption: "バクニン省の半導体後工程拠点で品質検査を行う技術者（2026年11月、ハノイ支局撮影）",
  },
  metrics: [
    { label: "実質GDP成長見通し", value: "7.1%", tone: "primary" },
    { label: "外資半導体投資（前年比）", value: "+34.2%", tone: "up" },
    { label: "2030年人材育成目標", value: "50,000人", tone: "default" },
  ],
  body: [
    {
      type: "p",
      text: "【ハノイ＝佐藤健太】ベトナム政府が掲げる「2030年半導体産業発展戦略」が実装段階に入った。計画投資省によると、今年1〜11月のハイテク・半導体関連の直接投資（FDI）認可額は前年同期比34.2%増となり、第3四半期の実質国内総生産（GDP）成長率7.1%達成を力強く牽引している。",
    },
    { type: "h2", text: "北部バクニン省とホーチミンに後工程が集積" },
    {
      type: "p",
      text: "米国や韓国、日本の半導体関連企業が相次いで組み立て・検査（後工程）や設計拠点の拡張に動いている。特に首都ハノイ近郊のバクニン省やバクザン省では、既存の電子機器サプライチェーンを活用した迅速な工場立ち上げが可能で、日系製造装置メーカーによる保守サービス拠点の開設も続く。",
    },
    { type: "h2", text: "電力安定と5万人人材育成が次の焦点" },
    {
      type: "p",
      text: "一方で、先端工場の稼働に不可欠な安定した電力供給が課題となってきた。政府は今年導入した再生可能エネルギーの直接電力購入制度（DPPA）の適用枠を拡大し、外資系工場の脱炭素調達と電力確保を同時に支援する構えだ。また国立ハノイ工科大学などを中心に、日米の大学と連携した回路設計ラボの新設も進む。",
    },
  ],
  byline: {
    name: "佐藤 健太（ハノイ支局長）",
    initial: "佐",
    role: "ハノイ支局長",
    beat: "東南アジア産業・半導体サプライチェーン担当",
  },
  related: [
    { slug: "hanoi-ai-hub", category: "テクノロジー", time: "11:05", title: "ハノイAI研究拠点、500人育成へ", image: "hanoiAiOffice", imageAlt: "ハノイのAI開発拠点" },
    { slug: "renewable-dppa", category: "エネルギー", time: "11月29日", title: "再エネ直接購入制度が本格稼働", image: "offshoreWind", imageAlt: "ベトナム沿岸の洋上風力発電" },
    { slug: "north-port-automation", category: "サプライチェーン", time: "11月29日", title: "北部港湾の自動化投資が急拡大", image: "haiphongPort", imageAlt: "ハイフォン港のコンテナターミナル" },
  ],
};

export const articleTopics = {
  "semiconductor-strategy": semiconductorArticle,
} as const;

// ---------------------------------------------------------------------------
// Category: テクノロジー
// ---------------------------------------------------------------------------

export type TopicId = "all" | "semi" | "ai" | "dx";

export type CategoryArticle = ArticleSummary & { topic: Exclude<TopicId, "all">; dateLabel: string };

export const technologyCategory = {
  slug: "technology",
  title: "テクノロジー",
  description: "ベトナムの半導体・生成AI・DX・デジタル人材育成の最新動向をお届けします。",
  totalCount: 128,
  breadcrumb: "産業・テクノロジー",
  topics: [
    { id: "all", label: "すべて" },
    { id: "semi", label: "半導体" },
    { id: "ai", label: "生成AI" },
    { id: "dx", label: "DX・IT" },
  ] as { id: TopicId; label: string }[],
  featured: {
    slug: "semiconductor-strategy",
    category: "半導体",
    time: "11月30日 14:45",
    title: leadArticle.title,
    dek: "2030年までの技術者5万人育成計画を前倒しし、バクニン省やホーチミン市のハイテク特区で後工程拠点の誘致を拡大しています。",
    image: "semiconductorCleanroom" as ImageKey,
    imageAlt: "ベトナムの半導体クリーンルーム",
    membersOnly: true,
  },
  articles: [
    { slug: "hanoi-ai-hub", topic: "ai", category: "生成AI", dateLabel: "11月30日 11:05", time: "11月30日 11:05", title: "ハノイにAI研究拠点、日越企業が共同で人材500人育成へ", dek: "産業向け生成AIとエッジコンピューティングの実用化を加速し、日本企業向けの開発体制を強化します。", image: "hanoiAiOffice", imageAlt: "ハノイのAI開発拠点" },
    { slug: "fpt-japan-erp", topic: "dx", category: "DX・IT", dateLabel: "11月29日 16:20", time: "11月29日 16:20", title: "FPT、日本企業向け基幹システム刷新で売上高4割増見込む", dek: "製造業の品質検査自動化やクラウド移行案件の受注が好調に推移しています。", image: "hcmcSkyline", imageAlt: "ホーチミン市のオフィス街" },
    { slug: "north-equipment-service", topic: "semi", category: "半導体", dateLabel: "11月29日 09:30", time: "11月29日 09:30", title: "日系半導体製造装置メーカー、北部工業団地に新サービス拠点", dek: "バクニン省周辺の後工程工場向けに保守・部材供給の即応体制を整えます。", image: "haiphongPort", imageAlt: "北部港湾の物流拠点" },
    { slug: "dppa-datacenter", topic: "dx", category: "DX・IT", dateLabel: "11月28日 15:10", time: "11月28日 15:10", title: "再エネ直接購入制度（DPPA）、データセンター誘致の呼び水に", dek: "外資系クラウド事業者が求めるグリーン電力の安定調達が容易になります。", image: "offshoreWind", imageAlt: "ベトナム南部の洋上風力発電" },
    { slug: "hanoi-university-lab", topic: "ai", category: "生成AI", dateLabel: "11月27日 13:00", time: "11月27日 13:00", title: "国立ハノイ工科大、日米大学と連携し先端回路設計ラボ開設", dek: "実践的なチップ設計カリキュラムを導入し、即戦力エンジニアを輩出します。", image: "economicForum", imageAlt: "ハノイの国際連携フォーラム" },
  ] as CategoryArticle[],
  popular: [
    { href: "#", title: "ベトナム半導体戦略が本格始動、日米韓の投資加速" },
    { href: "#", title: "ハノイにAI研究拠点、日越企業が共同で人材育成" },
    { href: "#", title: "FPT、日本企業向け生成AI支援で増収見込む" },
    { href: "#", title: "再エネ直接購入制度、データセンター誘致に追い風" },
  ] as RankedItem[],
  keywords: ["#半導体戦略", "#ハノイAI", "#FPT", "#DPPA再エネ", "#オフショア開発"],
};

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

export const loginCopy = {
  title: "電子版ログイン",
  description: "ご登録のメールアドレスとパスワードでログインしてください。",
  emailPlaceholder: "sato@company.co.jp",
  remember: "次回から自動的にログインする",
  submit: "ログインして記事を読む",
  success: "ログインに成功しました。記事ページへ移動します。",
  orLabel: "または",
  sso: ["Googleアカウントでログイン", "法人ID（SSO）でログイン"],
  noAccount: "まだ電子版会員ではありませんか？",
  register: "新規会員登録",
};

// ---------------------------------------------------------------------------
// Subscription
// ---------------------------------------------------------------------------

export type BillingCycle = "monthly" | "annual";

export type Plan = {
  id: "free" | "standard" | "corporate";
  eyebrow: string;
  name: string;
  price: Record<BillingCycle, string>;
  suffix: string;
  features: string[];
  cta: string;
  featured?: boolean;
};

export const subscriptionCopy = {
  badge: "個人向けプラン",
  title: "ベトナム経済の「今」を、日本語で最速キャッチ。",
  lead: "ハノイ・ホーチミン支局の独自取材による産業・金融・法改正ニュースとマーケット分析を毎日お届けします。",
  billing: { monthly: "月額プラン", annual: "年額プラン（2ヶ月分お得）" },
  trust: "お支払いは銀行振込で承ります。お振込の確認後、担当者がプランを有効化します（オンライン決済は現在ご利用いただけません）。",
  faq: "よくある質問を見る",
};

/**
 * DEC-07: only the individual plan (電子版スタンダード, monthly or yearly) is
 * offered. The 無料会員 and 法人・チームプラン cards from the mock are out of scope.
 */
export const plans: Plan[] = [
  {
    id: "standard",
    eyebrow: "個人向け",
    name: "電子版スタンダード",
    price: { monthly: "3,800", annual: "3,160" },
    suffix: "/ 月（税込）",
    features: [
      "すべての有料記事・特集が読み放題",
      "過去記事の全文検索",
      "毎朝7時のベトナム経済ブリーフィング",
      "記事の保存",
    ],
    cta: "このプランを申し込む",
    featured: true,
  },
];
export const footerLinks = {
  about: { label: "媒体概要", href: "/about" },
  terms: { label: "利用規約", href: "/legal/terms" },
  privacy: { label: "個人情報保護方針", href: "/legal/privacy" },
  tokusho: { label: "特定商取引法に基づく表記", href: "/legal/tokushoho" },
};

export const footerTagline = "ハノイ・ホーチミン・東京を拠点とするベトナム経済情報メディア";
export const copyright = `© 2026 ${siteName}`;
