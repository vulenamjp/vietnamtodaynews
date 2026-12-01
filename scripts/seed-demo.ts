import "./load-env";

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

import { and, eq, inArray } from "drizzle-orm";

import { categorySlugOf, composeSlug, newPublicId } from "@/server/articles/slugs";
import { writeBodyVersion } from "@/server/content/article-content";
import { estimateReadingMinutes } from "@/server/content/html-text";
import { processIndexQueue, queueIndexing } from "@/server/search/index-events";
import { getConfig } from "@/server/config";
import { closeDb, openDb } from "@/server/db/client";
import { articleImages, articles, mediaAssets, topics, users } from "@/server/db/schema";
import { getContentStore, getMediaStore } from "@/server/storage";
import { sniffImageType, type MediaStore } from "@/server/storage/media-store";
import { images, semiconductorArticle, type ImageKey } from "@/lib/news-data";

/**
 * `npm run db:seed:demo` — DEMO CONTENT ONLY. Publishes a set of sample
 * articles (based on the mock screens) so the home and category pages have
 * something to show in development. Refuses to run in production; skips
 * slugs that already exist.
 */

type Demo = { slug: string; title: string; sapo: string; category: string; topic: string; image: ImageKey; alt: string; hoursAgo: number };

const demos: Demo[] = [
  { slug: "semiconductor-strategy", title: "ベトナム半導体戦略が本格始動、日米韓の投資加速でGDP7.1%成長へ", sapo: "ベトナム政府は2030年までの半導体人材5万人育成計画を前倒しし、ハイテク特区で後工程拠点の誘致を拡大している。", category: "cat-technology", topic: "半導体", image: "semiconductorCleanroom", alt: "半導体クリーンルームで検査する技術者", hoursAgo: 1 },
  { slug: "hcmc-financial-center", title: "ホーチミン金融特区、法整備へ", sapo: "国際金融センター構想の法的枠組みが固まり、外資系金融機関の進出準備が加速している。", category: "cat-economy", topic: "金融", image: "hcmcSkyline", alt: "ホーチミン市金融街の夜景", hoursAgo: 2 },
  { slug: "haiphong-port-volume", title: "ハイフォン港取扱量、18%増", sapo: "大水深バースの稼働で大型コンテナ船の直接寄港が増え、北部の物流網が拡大している。", category: "cat-industry", topic: "物流・貿易", image: "haiphongPort", alt: "ハイフォン港のコンテナターミナル", hoursAgo: 3 },
  { slug: "fpt-genai-japan", title: "FPT、日本向け生成AI支援で増収見込む", sapo: "日本企業の業務改革需要を取り込み、生成AI関連の受注が伸びている。", category: "cat-technology", topic: "生成AI", image: "hanoiAiOffice", alt: "AI開発拠点のサーバールーム", hoursAgo: 4 },
  { slug: "north-south-railway", title: "南北高速鉄道、国会が670億ドル方針を承認", sapo: "2027年の着工を目指し、国際入札と技術移転の枠組みづくりが始まる。", category: "cat-politics", topic: "インフラ政策", image: "economicForum", alt: "ハノイの国際会議場", hoursAgo: 5 },
  { slug: "aeon-north-malls", title: "イオン、北部で大型商業施設を2店新設", sapo: "中間層の拡大を背景に、北部の地方都市で消費の受け皿づくりが進む。", category: "cat-industry", topic: "小売・消費", image: "hcmcSkyline", alt: "商業エリアの街並み", hoursAgo: 6 },
  { slug: "vinfast-charging", title: "ビンファスト、東南アジアで充電網を拡大", sapo: "EVの普及に向け、近隣国で急速充電拠点の整備を急ぐ。", category: "cat-industry", topic: "自動車・EV", image: "offshoreWind", alt: "再生可能エネルギー設備", hoursAgo: 8 },
  { slug: "land-law-housing", title: "改正土地法の施行で住宅供給に回復の兆し", sapo: "用地取得手続きの明確化で、止まっていた住宅開発が動き始めた。", category: "cat-economy", topic: "不動産", image: "hcmcSkyline", alt: "ホーチミン市の住宅街", hoursAgo: 10 },
  { slug: "sbv-rate-hold", title: "ベトナム中銀、金利4.5%据え置き", sapo: "ドン相場の安定と国内企業の資金繰り支援を両立させる方針だ。", category: "cat-economy", topic: "金融政策", image: "bankHeadquarters", alt: "高層ビルが並ぶ金融街", hoursAgo: 12 },
  { slug: "dppa-launch", title: "再エネ直接購入制度が本格稼働", sapo: "外資系製造業の脱炭素調達を後押しし、洋上風力投資が加速する。", category: "cat-economy", topic: "エネルギー", image: "offshoreWind", alt: "南部沿岸の洋上風力発電設備", hoursAgo: 20 },
  { slug: "hanoi-ai-hub", title: "ハノイにAI研究拠点、日越企業が共同で人材500人育成へ", sapo: "産業向け生成AIとエッジコンピューティングの実用化を加速する。", category: "cat-technology", topic: "生成AI", image: "hanoiAiOffice", alt: "AI開発拠点のサーバールーム", hoursAgo: 26 },
  { slug: "fpt-japan-erp", title: "FPT、日本企業向け基幹システム刷新で売上高4割増見込む", sapo: "品質検査の自動化やクラウド移行案件の受注が好調だ。", category: "cat-technology", topic: "DX・IT", image: "hcmcSkyline", alt: "ホーチミン市のオフィス街", hoursAgo: 30 },
  { slug: "north-equipment-service", title: "日系半導体製造装置メーカー、北部工業団地に新サービス拠点", sapo: "バクニン省周辺の後工程工場向けに保守・部材供給の即応体制を整える。", category: "cat-technology", topic: "半導体", image: "haiphongPort", alt: "北部の物流拠点", hoursAgo: 40 },
  { slug: "japan-vietnam-dialogue", title: "日越経済対話、脱炭素で新合意", sapo: "重要鉱物と次世代インフラ分野での官民協力を拡大する。", category: "cat-politics", topic: "日越関係", image: "economicForum", alt: "国際経済フォーラムの会場", hoursAgo: 48 },
  { slug: "chip-talent-partnership", title: "半導体人材育成で日米と連携強化", sapo: "国立大学への先端設計ラボ開設に向けた支援策がまとまった。", category: "cat-politics", topic: "通商・外交", image: "semiconductorCleanroom", alt: "先端半導体製造拠点の内部", hoursAgo: 60 },
  { slug: "vn-index-outlook", title: "ベトナム株、新興国指数への格上げ視野", sapo: "事前資金規制の緩和を受け、機関投資家の評価が高まっている。", category: "cat-markets", topic: "株式", image: "bankHeadquarters", alt: "証券取引所のある金融街", hoursAgo: 70 },
];

const paragraphs = [
  "現地の業界関係者によると、今回の動きは中長期の成長戦略に沿ったもので、日系企業にとっても新たな事業機会が広がる。各社は投資判断の前提となる制度や人材の確保状況を注視している。",
  "一方で、電力供給や物流コスト、熟練人材の不足といった課題も残る。政府は年内に追加の支援策を示す方針で、地方省も独自の優遇措置を打ち出し始めた。",
  "専門家は「規制の予見可能性が高まれば、外国からの直接投資はさらに増える」と指摘する。今後は実際の案件化のスピードが問われることになりそうだ。",
  "ハノイ支局の取材では、現場の企業から前向きな声が多く聞かれた。ただし、手続きの運用が地域によって異なる点を懸念する意見もあり、今後の動向が注目される。",
];

type Db = ReturnType<typeof openDb>;

/**
 * Demo photographs live in public/demo (see docs/demo-photo-credits.md). They
 * are put into the media store like any upload, so demo articles carry real
 * media URLs: the editor accepts them, and purge tracks them like other images.
 */
async function uploadDemoImages(db: Db, media: MediaStore, authorId: string): Promise<Record<ImageKey, string>> {
  const urls = {} as Record<ImageKey, string>;
  for (const [name, publicPath] of Object.entries(images) as [ImageKey, string][]) {
    const bytes = new Uint8Array(readFileSync(path.join(process.cwd(), "public", ...publicPath.split("/").filter(Boolean))));
    const type = sniffImageType(bytes);
    if (!type) throw new Error(`Not an image: public${publicPath}`);
    const key = await media.put(bytes, type);
    db.insert(mediaAssets).values({ key, contentType: type, size: bytes.byteLength, uploadedBy: authorId, createdAt: new Date() }).onConflictDoNothing().run();
    urls[name] = media.urlFor(key);
  }
  return urls;
}

function setCover(db: Pick<Db, "insert" | "delete">, articleId: string, media: MediaStore, url: string) {
  db.delete(articleImages).where(and(eq(articleImages.ownerType, "article"), eq(articleImages.ownerId, articleId))).run();
  const key = media.keyFromUrl(url);
  if (key) db.insert(articleImages).values({ ownerType: "article", ownerId: articleId, articleId, imageKey: key }).run();
}

function bodyFor(demo: Demo): string {
  if (demo.slug === "semiconductor-strategy") {
    return semiconductorArticle.body.map((b) => (b.type === "h2" ? `<h2>${b.text}</h2>` : `<p>${b.text}</p>`)).join("");
  }
  return [`<p>${demo.sapo}</p>`, "<h2>背景と今後の焦点</h2>", ...paragraphs.map((p) => `<p>${p}</p>`)].join("");
}

async function main() {
  const config = getConfig();
  if (config.env === "production") {
    console.error("Refusing to load demo content with NODE_ENV=production.");
    process.exitCode = 1;
    return;
  }
  const db = openDb(config.database.file);
  try {
    const author =
      db.select().from(users).where(eq(users.email, "reporter1@test.local")).get() ??
      db.select().from(users).where(eq(users.role, "system-admin")).get();
    if (!author) throw new Error("No author found. Run `npm run db:seed` (and optionally `db:seed:fixtures`) first.");

    // Demo entries are matched on the words part of the slug.
    const existing = new Set(
      db.select({ base: articles.slugBase }).from(articles).where(inArray(articles.slugBase, demos.map((d) => d.slug))).all().map((r) => r.base)
    );
    const store = getContentStore();
    const media = getMediaStore();
    const coverUrls = await uploadDemoImages(db, media, author.id);

    // Demo articles seeded before the photographs moved into the media store
    // still point at the old mock image host: give them the uploaded photograph.
    let repaired = 0;
    for (const demo of demos) {
      const rows = db
        .select({ id: articles.id, cover: articles.coverImageUrl })
        .from(articles)
        .where(eq(articles.slugBase, demo.slug))
        .all();
      for (const row of rows) {
        if (row.cover && media.keyFromUrl(row.cover)) continue;
        db.update(articles).set({ coverImageUrl: coverUrls[demo.image], coverImageAlt: demo.alt }).where(eq(articles.id, row.id)).run();
        setCover(db, row.id, media, coverUrls[demo.image]);
        repaired++;
      }
    }

    // US-61: demo topics must exist in the managed list of their category.
    for (const demo of demos) {
      db.insert(topics)
        .values({ id: `top-${randomUUID().slice(0, 8)}`, categoryId: demo.category, name: demo.topic, position: 100 })
        .onConflictDoNothing()
        .run();
    }

    let created = 0;
    for (const demo of demos) {
      if (existing.has(demo.slug)) continue;
      const id = randomUUID();
      const at = new Date(Date.now() - demo.hoursAgo * 60 * 60 * 1000);
      const body = bodyFor(demo);
      const publicId = newPublicId(db);
      await writeBodyVersion(db, store, {
        articleId: id,
        html: body,
        actorId: author.id,
        now: at,
        commit: (tx, contentKey) => {
          tx.insert(articles)
            .values({
              id,
              publicId,
              slugBase: demo.slug,
              slug: composeSlug(categorySlugOf(db, demo.category), demo.slug, publicId),
              slugLocked: true,
              title: demo.title,
              categoryId: demo.category,
              topic: demo.topic,
              sapo: demo.sapo,
              coverImageUrl: coverUrls[demo.image],
              coverImageAlt: demo.alt,
              coverImageCaption: null,
              authorId: author.id,
              keywords: [demo.topic],
              readingTimeMinutes: estimateReadingMinutes(body),
              status: "published",
              contentKey,
              originalPublishedAt: at,
              publishedAt: at,
              publishedBy: author.id,
              lastEditorId: author.id,
              createdAt: at,
              updatedAt: at,
            })
            .run();
          setCover(tx, id, media, coverUrls[demo.image]);
          queueIndexing(tx, id, at);
        },
      });
      created++;
    }
    // Index existing published articles as well (e.g. a database created before full-text search existed).
    for (const row of db.select({ id: articles.id }).from(articles).where(eq(articles.status, "published")).all()) queueIndexing(db, row.id, new Date());
    console.log(`Indexed ${await processIndexQueue({ db, contentStore: store })} article(s) for full-text search.`);
    console.log(`Published ${created} demo article(s); ${existing.size} already existed; ${repaired} cover image(s) moved to the media store.`);
  } finally {
    closeDb(db);
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 2;
});
