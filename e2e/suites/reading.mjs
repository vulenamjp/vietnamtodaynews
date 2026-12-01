// Browser smoke suite "reading" — run with: npm run e2e -- reading
export default async function readingSuite({ sleep, send, evaluate, url, bodyText, waitFor, goto, fill, clickText, shot, resetBrowser, login, scenario, expect, articleSlug }) {

  const SLUG = await articleSlug("semiconductor-strategy");
  // A sentence from the last paragraph of the demo body: far past the 300-character preview.
  const MARKER = "国立ハノイ工科大学などを中心に";
  const OPENING = "【ハノイ＝佐藤健太】";

  /** Raw HTML and RSC payload as the current browser session sees them. */
  async function raw(path) {
    return evaluate(`Promise.all([
      fetch(${JSON.stringify(path)}).then(r => r.text()),
      fetch(${JSON.stringify(path)}, { headers: { RSC: "1" } }).then(r => r.text()),
    ])`);
  }

  await scenario("anonymous: preview only, locked text absent from HTML and RSC payload", async () => {
    await goto(`/articles/${SLUG}`);
    const [html, rsc] = await raw(`/articles/${SLUG}`);
    expect(html.includes(OPENING), "preview opening missing");
    expect(!html.includes(MARKER), "locked text in HTML");
    expect(!rsc.includes(MARKER), "locked text in RSC payload");
    const links = await evaluate(`[...document.querySelectorAll('.article-paywall a')].map(a => new URL(a.href).pathname)`);
    expect(links.includes("/login") && links.includes("/subscribe"), `paywall links: ${links}`);
    await shot("article-anonymous");
  });

  await scenario("a crawler user agent gets exactly the anonymous preview", async () => {
    await send("Network.setUserAgentOverride", { userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" });
    const [html] = await raw(`/articles/${SLUG}`);
    expect(!html.includes(MARKER) && html.includes(OPENING), "crawler response differs from anonymous");
    await send("Network.setUserAgentOverride", { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0 Safari/537.36" });
  });

  await scenario("anonymous save goes to /login", async () => {
    await goto(`/articles/${SLUG}`);
    await clickText("記事を保存");
    await waitFor(async () => (await url()).startsWith("/login"), "redirect to login");
  });

  await scenario("active member: full text, no paywall, save, font size, saved list", async () => {
    await login("member_active@test.local", "Member#Active-Test", `/articles/${SLUG}`);
    await waitFor(async () => (await url()) === `/articles/${SLUG}`, "article");
    const [html] = await raw(`/articles/${SLUG}`);
    expect(html.includes(MARKER), "full text missing for premium");
    expect(!(await evaluate(`!!document.querySelector('.article-paywall')`)), "paywall shown to premium");
    const before = await evaluate(`getComputedStyle(document.querySelector('.article-prose')).fontSize`);
    await clickText("大");
    const after = await evaluate(`getComputedStyle(document.querySelector('.article-prose')).fontSize`);
    expect(parseFloat(after) > parseFloat(before), `font size ${before} → ${after}`);
    // Re-runnable: a previous run may have left the article saved.
    if ((await bodyText()).includes("保存済み")) {
      await clickText("保存済み");
      await waitFor(async () => !(await bodyText()).includes("保存済み"), "unsaved");
      // Let the action and its refresh settle; a click while pending is ignored.
      await waitFor(async () => !(await evaluate(`[...document.querySelectorAll('button')].some(b => b.disabled && b.innerText.includes("記事を保存"))`)), "save button enabled");
      await sleep(1500);
    }
    await clickText("記事を保存");
    await waitFor(async () => (await bodyText()).includes("保存済み"), "saved");
    await sleep(800);
    await goto("/account/saved");
    await waitFor(async () => (await bodyText()).includes("ベトナム半導体戦略"), "in saved list");
    await shot("saved-list");
  });

  await scenario("cancelled member (ASM-03): article after the cancel date → preview with a renewal invitation", async () => {
    await login("member_cancelled@test.local", "Member#Cancelled-Test", `/articles/${SLUG}`);
    await waitFor(async () => (await url()) === `/articles/${SLUG}`, "article");
    const text = await bodyText();
    expect(text.includes("プランを更新する"), "renewal CTA missing");
    expect(!text.includes(MARKER), "locked text shown to expired member");
    await shot("article-expired-member");
  });

  await scenario("home and category pages list published articles with badges", async () => {
    await goto("/");
    await waitFor(async () => (await bodyText()).includes("会員限定"), "badge on home");
    await shot("home-db");
    await goto("/category/technology");
    const text = await bodyText();
    expect(text.includes("ハノイにAI研究拠点") && !text.includes("ホーチミン金融特区"), "category contents wrong");
    await clickText("半導体", "a");
    await waitFor(async () => (await url()).includes("topic="), "topic filter");
    expect(!(await bodyText()).includes("ハノイにAI研究拠点"), "topic filter leaked another topic");
    await shot("category-topic");
  });

  await scenario("unlock window: anonymous reads in full and sees the label", async () => {
    await login("reviewer1@test.local", "Reviewer#1-Test", "/editor?scope=all&q=semiconductor");
    await waitFor(async () => (await bodyText()).includes("ベトナム半導体戦略"), "article in list");
    const id = await evaluate(`[...document.querySelectorAll('a[href^="/editor/articles/"]')].map(a => a.getAttribute('href')).find(Boolean).split('/').pop()`);
    await goto(`/review/${id}`);
    await waitFor(async () => (await bodyText()).includes("期間限定の無料公開"), "unlock section");
    if ((await bodyText()).includes("無料公開を取り消す")) {
      await clickText("無料公開を取り消す");
      await waitFor(async () => (await url()).includes("done=cancelUnlock"), "reset");
    }
    await fill("#unlock-start-set", new Date(Date.now() + 9 * 3600_000 - 60_000).toISOString().slice(0, 16));
    await clickText("無料公開を設定");
    await waitFor(async () => (await url()).includes("done=setUnlock"), "unlock set");
    await resetBrowser();
    await goto(`/articles/${SLUG}`);
    const [html] = await raw(`/articles/${SLUG}`);
    expect(html.includes(MARKER), "unlocked article not full for anonymous");
    expect((await bodyText()).includes("「期間限定で無料公開中」"), "unlock label missing");
    expect(!(await evaluate(`!!document.querySelector('.article-paywall')`)), "paywall still shown");
    await shot("article-unlocked");
    // Clean up: re-lock.
    await login("reviewer1@test.local", "Reviewer#1-Test", `/review/${id}`);
    await waitFor(async () => (await bodyText()).includes("無料公開を取り消す"), "cancel button");
    await clickText("無料公開を取り消す");
    await waitFor(async () => (await url()).includes("done=cancelUnlock"), "re-locked");
  });

}
