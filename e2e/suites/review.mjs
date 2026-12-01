// Browser smoke suite "review" — run with: npm run e2e -- review
export default async function reviewSuite({ send, evaluate, url, bodyText, waitFor, goto, fill, clickText, shot, login, scenario, expect, coverImage }) {

  const COVER = coverImage;
  const stamp = Date.now().toString(36);
  const SLUG = `e2e-review-${stamp}`;
  const SLUG2 = `e2e-sched-${stamp}`;
  let articleId = "";
  let article2Id = "";

  const setSlug = (slug) => evaluate(`(() => { const i = document.querySelector('#field-slug'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ${JSON.stringify(slug)}); i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  async function createAndSubmit(slug) {
    await goto("/editor/articles/new");
    await waitFor(async () => evaluate(`!!document.querySelector('.ProseMirror')`), "editor ready");
    await fill("#field-title", `Thủ đô ${slug}`);
    await setSlug(slug);
    await evaluate(`document.querySelector('#field-categoryId').value = 'cat-economy'`);
    await evaluate(`document.querySelector('.ProseMirror').focus()`);
    await send("Input.insertText", { text: "ハノイで新しい地下鉄路線が開業した。市民の期待は大きい。" + "交通渋滞の緩和が見込まれる。".repeat(20) });
    const doc = await send("DOM.getDocument", { depth: -1 });
    const node = await send("DOM.querySelector", { nodeId: doc.result.root.nodeId, selector: "fieldset input[type=file]" });
    await send("DOM.setFileInputFiles", { nodeId: node.result.nodeId, files: [COVER] });
    await waitFor(async () => evaluate(`!!document.querySelector('fieldset img')`), "cover");
    await fill("#field-coverImageAlt", "開業式");
    await clickText("下書きを作成");
    await waitFor(async () => (await url()).includes("notice=created"), "created");
    const id = (await url()).split("?")[0].split("/").pop();
    await clickText("保存して審査に提出");
    await waitFor(async () => (await url()).includes("notice=submitted"), "submitted");
    return id;
  }

  await scenario("reporter submits two articles", async () => {
    await login("reporter1@test.local", "Reporter#1-Test", "/editor");
    await waitFor(async () => (await url()) === "/editor", "editor");
    articleId = await createAndSubmit(SLUG);
    article2Id = await createAndSubmit(SLUG2);
  });

  await scenario("the owner reporter cannot open the review page", async () => {
    await login("reporter1@test.local", "Reporter#1-Test", `/review/${articleId}`);
    await waitFor(async () => (await bodyText()).includes("権限がありません"), "denied");
  });

  await scenario("reviewer: queue → preview under CSP → approve", async () => {
    await login("reviewer1@test.local", "Reviewer#1-Test", "/review");
    await waitFor(async () => (await bodyText()).includes(SLUG), "queue item");
    await shot("review-queue");
    await goto(`/review/${articleId}`);
    const csp = await evaluate(`fetch(location.href).then(r => r.headers.get('content-security-policy'))`);
    expect(csp && csp.includes("nonce-") && csp.includes("script-src"), `CSP missing: ${csp}`);
    await goto(`/review/${articleId}?view=anonymous`);
    await waitFor(async () => (await bodyText()).includes("この記事は会員限定です"), "paywall in anonymous view");
    expect(!(await bodyText()).includes("交通渋滞の緩和が見込まれる。交通渋滞の緩和が見込まれる。交通渋滞の緩和が見込まれる。交通渋滞の緩和が見込まれる。交通渋滞の緩和が見込まれる。交通渋滞の緩和が見込まれる。交通渋滞の緩和が見込まれる。交通渋滞の緩和が見込まれる。"), "locked text visible in anonymous view");
    await shot("review-anonymous-preview");
    await goto(`/review/${articleId}?device=mobile`);
    await shot("review-mobile-preview");
    await clickText("承認する");
    await waitFor(async () => (await url()).includes("/review?done=approve"), "approved");
    expect(!(await bodyText()).includes(SLUG + "\n"), "still queued");
  });

  await scenario("reviewer publishes, sets and cancels a 12h unlock, unpublishes with a reason", async () => {
    await login("reviewer1@test.local", "Reviewer#1-Test", `/review/${articleId}`);
    await waitFor(async () => (await bodyText()).includes("今すぐ公開"), "publish button");
    await clickText("今すぐ公開");
    await waitFor(async () => (await url()).includes("done=publish"), "published");
    expect((await bodyText()).includes("公開中"), "status not published");
    await clickText("無料公開を設定");
    await waitFor(async () => (await url()).includes("done=setUnlock"), "unlock set");
    await waitFor(async () => (await bodyText()).includes("適用中"), "unlock active");
    await waitFor(async () => (await bodyText()).includes("「期間限定で無料公開中」"), "free badge");
    await shot("review-published-unlocked");
    await clickText("無料公開を取り消す");
    await waitFor(async () => (await url()).includes("done=cancelUnlock"), "unlock cancelled");
    // Empty reason is refused, then a real reason works.
    await clickText("非公開にする");
    await waitFor(async () => (await bodyText()).includes("理由は必須です"), "reason required");
    await fill("#reason-unpublish", "Thông tin sai lệch cần đính chính");
    await clickText("非公開にする");
    await waitFor(async () => (await url()).includes("done=unpublish"), "unpublished");
  });

  await scenario("reviewer schedules the second article two minutes ahead", async () => {
    await login("reviewer1@test.local", "Reviewer#1-Test", `/review/${article2Id}`);
    await waitFor(async () => (await bodyText()).includes("承認する"), "approve button");
    await clickText("承認する");
    await waitFor(async () => (await url()).includes("done=approve"), "approved");
    await goto(`/review/${article2Id}`);
    const jstPlus2 = new Date(Date.now() + 9 * 3600_000 + 2 * 60_000).toISOString().slice(0, 16);
    await fill("#publish-at-schedule", jstPlus2);
    await clickText("公開予約");
    await waitFor(async () => (await url()).includes("done=schedule"), "scheduled");
    await shot("review-scheduled");
  });

}
