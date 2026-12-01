// Browser smoke suite "discovery" — run with: npm run e2e -- discovery
export default async function discoverySuite({ sleep, send, evaluate, url, bodyText, waitFor, goto, shot, login, scenario, expect, articleSlug }) {

  const SLUG = await articleSlug("semiconductor-strategy");
  const BODY_ONLY = "予見可能性"; // appears in demo article bodies, never in a title
  const LOCKED = "国立ハノイ工科大学などを中心に"; // late in the semiconductor article body
  const enc = encodeURIComponent;

  await scenario("anonymous: title search works, no content option, content API refused", async () => {
    await goto(`/search?q=${enc("半導体")}`);
    await waitFor(async () => (await bodyText()).includes("タイトル検索結果"), "results");
    expect((await bodyText()).includes("ベトナム半導体戦略"), "title hit missing");
    expect(!(await evaluate(`!!document.querySelector('input[name=mode][value=content]')`)), "content option shown to anonymous");
    await goto(`/search?q=${enc(BODY_ONLY)}`);
    expect((await bodyText()).includes("：0件"), "title search matched body text");
    await goto(`/search?q=${enc(LOCKED)}&mode=content`);
    const text = await bodyText();
    expect(text.includes("本文検索は電子版スタンダード"), "no refusal message");
    expect(!(await evaluate(`!!document.querySelector('.search-excerpt')`)), "excerpt leaked");
    await shot("search-anonymous");
  });

  await scenario("premium member: content search finds body text with a highlighted excerpt", async () => {
    await login("member_active@test.local", "Member#Active-Test", `/search?q=${enc(BODY_ONLY)}&mode=content`);
    await waitFor(async () => (await url()).startsWith("/search"), "search page");
    await waitFor(async () => (await evaluate(`document.querySelectorAll('.search-excerpt mark').length`)) > 0, "highlighted excerpt");
    expect(await evaluate(`!!document.querySelector('input[name=mode][value=content]')`), "content option missing for premium");
    await shot("search-content-premium");
  });

  await scenario("article <head>: JSON-LD without body, paywall part, canonical and OG", async () => {
    await goto(`/articles/${SLUG}`);
    const ld = JSON.parse(await evaluate(`document.querySelector('script[type="application/ld+json"]').textContent`));
    expect(ld["@type"] === "NewsArticle" && ld.headline && ld.datePublished && ld.dateModified && ld.author && ld.image && ld.articleSection, "JSON-LD fields missing");
    expect(ld.isAccessibleForFree === false && ld.hasPart?.cssSelector === ".article-paywall", "paywall flags wrong");
    expect(!JSON.stringify(ld).includes(LOCKED) && !("articleBody" in ld), "body in JSON-LD");
    expect(await evaluate(`!!document.querySelector('.article-paywall')`), "cssSelector target missing on page");
    const canonical = await evaluate(`document.querySelector('link[rel=canonical]')?.href`);
    expect(canonical && canonical.endsWith(`/articles/${SLUG}`), `canonical ${canonical}`);
    expect(await evaluate(`!!document.querySelector('meta[property="og:title"]') && !!document.querySelector('meta[name="twitter:card"]') && !!document.querySelector('meta[name="description"]')`), "OG / twitter / description missing");
  });

  await scenario("a view by a reader shows up in the home ranking; sitemap lists the article", async () => {
    await send("Network.setUserAgentOverride", { userAgent: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/142.0 E2E-${Date.now()}` });
    await goto(`/articles/${SLUG}`);
    await sleep(1500);
    await goto("/");
    await waitFor(async () => (await evaluate(`[...document.querySelectorAll('ol a')].some(a => a.getAttribute('href') === '/articles/${SLUG}')`)), "ranked on home");
    await shot("home-ranking");
    const xml = await evaluate(`fetch('/sitemap.xml').then(r => r.text())`);
    expect(xml.includes(`/articles/${SLUG}`), "article not in sitemap");
    const news = await evaluate(`fetch('/news-sitemap.xml').then(r => r.text())`);
    expect(news.includes("<news:news>"), "news sitemap malformed");
  });

}
