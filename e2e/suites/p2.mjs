// Browser smoke suite "p2" — run with: npm run e2e -- p2
export default async function p2Suite({ evaluate, url, bodyText, waitFor, goto, fill, submit, clickText, shot, resetBrowser, login, scenario, expect }) {

  // ---- P2 scenarios: US-61 topics, US-65/66 comments, US-67 digest, US-68 API ----
  const stamp = Date.now().toString(36);
  const TOPIC = `スモーク${stamp}`;
  const COMMENT = `E2Eコメント ${stamp} <b>太字</b> https://example.com`;
  let SLUG;

  await scenario("US-68 public API lists published metadata without body", async () => {
    await goto("/");
    const res = await evaluate(`fetch('/api/v1/articles?pageSize=1&q=半導体').then(async r => ({ status: r.status, cc: r.headers.get('cache-control'), body: await r.json() }))`);
    expect(res.status === 200 && res.cc === "public, max-age=60", `status ${res.status} cc ${res.cc}`);
    SLUG = res.body.items[0].slug;
    expect(SLUG && !("body" in res.body.items[0]), "no item or body present");
    const write = await evaluate(`fetch('/api/v1/articles', { method: 'POST' }).then(r => r.status)`);
    expect(write === 405, `POST gave ${write}`);
  });

  await scenario("US-61 admin adds a sub-topic; the reporter picks it from a select", async () => {
    await login("admin1@test.local", "Admin#1-Test", "/admin/categories/cat-technology");
    await waitFor(async () => (await bodyText()).includes("サブトピック：テクノロジー"), "topic page");
    await fill("#new-topic-name", TOPIC);
    await submit("form:has(#new-topic-name)");
    await waitFor(async () => (await bodyText()).includes(`サブトピック「${TOPIC}」を追加しました`), "topic added");
    await shot("p2-admin-topics");
    await resetBrowser();
    await login("reporter1@test.local", "Reporter#1-Test", "/editor/articles/new");
    await waitFor(async () => (await url()).startsWith("/editor/articles/new"), "editor");
    expect(await evaluate(`document.querySelector('#field-topic').disabled`), "topic select should wait for a category");
    await evaluate(`(() => { const s = document.querySelector('#field-categoryId'); const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; setter.call(s, 'cat-technology'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await waitFor(async () => (await evaluate(`[...document.querySelectorAll('#field-topic option')].map(o => o.value).includes(${JSON.stringify(TOPIC)})`)), "topic offered");
    expect(await evaluate(`document.querySelector('#field-topic').tagName === 'SELECT'`), "topic is not a select");
  });

  await scenario("US-65 member posts; anonymous sees the count only; text is escaped", async () => {
    await login("member_active@test.local", "Member#Active-Test", `/articles/${SLUG}`);
    await waitFor(async () => (await url()).startsWith("/articles/"), "article");
    await fill("#comment-body", COMMENT);
    await submit("form:has(#comment-body)");
    await waitFor(async () => (await bodyText()).includes("コメントを投稿しました"), "posted");
    await waitFor(async () => (await evaluate(`[...document.querySelectorAll('.comment-body')].some(p => p.textContent === ${JSON.stringify(COMMENT)})`)), "comment shown as text");
    expect(!(await evaluate(`!!document.querySelector('.comment-body b')`)), "markup rendered");
    expect(!(await evaluate(`[...document.querySelectorAll('#comments a')].some(a => a.href.startsWith('https://example.com'))`)), "URL linkified");
    expect((await evaluate(`document.querySelector('#comment-body').value`)) === "", "form not reset");
    await shot("p2-comments-member");
    await resetBrowser();
    await goto(`/articles/${SLUG}`);
    const html = await evaluate("document.documentElement.outerHTML");
    expect(!html.includes(stamp), "comment text leaked to anonymous (HTML / RSC payload)");
    expect((await bodyText()).includes("全文でお読みいただける方に表示されます"), "count-only notice missing");
  });

  await scenario("US-66 a reader reports, the reviewer hides it from the queue", async () => {
    await login("reporter2@test.local", "Reporter#2-Test", `/articles/${SLUG}`);
    await waitFor(async () => (await url()).startsWith("/articles/"), "article");
    await evaluate(`(() => { const li = [...document.querySelectorAll('#comments li')].find(l => l.textContent.includes(${JSON.stringify(stamp)})); li.querySelector('details summary').click(); const sel = li.querySelector('select[name=reason]'); sel.value = 'スパム・宣伝'; li.querySelector('details form').requestSubmit(); })()`);
    await waitFor(async () => (await bodyText()).includes("通報を受け付けました"), "reported");
    await resetBrowser();
    await login("reviewer1@test.local", "Reviewer#1-Test", "/review/comments");
    await waitFor(async () => (await url()).startsWith("/review/comments"), "queue");
    await waitFor(async () => (await bodyText()).includes(stamp), "comment in queue");
    await shot("p2-moderation-queue");
    await evaluate(`(() => { const li = [...document.querySelectorAll('main ol > li')].find(l => l.textContent.includes(${JSON.stringify(stamp)})); li.querySelector('input[name=reason]').value = 'E2E: 宣伝のため'; const btn = [...li.querySelectorAll('button')].find(b => b.textContent.trim() === '非表示にする'); btn.form.requestSubmit(btn); })()`);
    await waitFor(async () => (await bodyText()).includes("コメントを非表示にしました"), "hidden");
    await resetBrowser();
    await login("member_active@test.local", "Member#Active-Test", `/articles/${SLUG}`);
    await waitFor(async () => (await url()).startsWith("/articles/"), "article");
    expect(!(await bodyText()).includes(stamp), "hidden comment still visible to members");
  });

  await scenario("US-66 reporters cannot open the moderation queue", async () => {
    await login("reporter1@test.local", "Reporter#1-Test", "/review/comments");
    await waitFor(async () => (await url()).startsWith("/review/comments"), "page");
    expect((await bodyText()).includes("このページを表示する権限がありません"), "no access-denied view");
  });

  await scenario("US-67 member turns the digest on and off; a forged unsubscribe link is refused", async () => {
    await login("member_active@test.local", "Member#Active-Test", "/account");
    await waitFor(async () => (await url()).startsWith("/account"), "account");
    const before = (await bodyText()).includes("現在の設定：受け取る");
    await evaluate(`[...document.querySelectorAll('#digest button')].find(b => b.type === 'submit').click()`);
    await waitFor(async () => (await bodyText()).includes(before ? "配信を停止しました" : "配信を開始しました"), "toggled");
    await waitFor(async () => (await bodyText()).includes(before ? "現在の設定：受け取らない" : "現在の設定：受け取る"), "state shown");
    await shot("p2-digest-account");
    await resetBrowser();
    await goto("/digest/unsubscribe?u=someone&s=forged");
    await clickText("配信を停止する");
    await waitFor(async () => (await bodyText()).includes("リンクが正しくありません"), "forged link refused");
  });

}
