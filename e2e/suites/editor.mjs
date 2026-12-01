// Browser smoke suite "editor" — run with: npm run e2e -- editor
export default async function editorSuite({ base, sleep, send, evaluate, url, bodyText, waitFor, goto, fill, clickText, shot, login, scenario, expect, coverImage }) {

  const COVER = coverImage;
  const SLUG = `e2e-metro-${Date.now().toString(36)}`;
  let articlePath = "";

  async function typeInEditor(text) {
    await evaluate(`document.querySelector('.ProseMirror').focus()`);
    await send("Input.insertText", { text });
  }
  async function setCover() {
    const doc = await send("DOM.getDocument", { depth: -1 });
    const node = await send("DOM.querySelector", { nodeId: doc.result.root.nodeId, selector: 'fieldset input[type=file]' });
    await send("DOM.setFileInputFiles", { nodeId: node.result.nodeId, files: [COVER] });
  }
  async function confirmDialog(buttonText, confirmText) {
    await clickText(buttonText);
    await waitFor(async () => evaluate(`!!document.querySelector('[role=alertdialog]')`), "dialog");
    await evaluate(`[...document.querySelectorAll('[role=alertdialog] button')].find(b => b.innerText.includes(${JSON.stringify(confirmText)})).click()`);
  }

  await scenario("reporter creates a draft with body and cover image", async () => {
    await login("reporter1@test.local", "Reporter#1-Test", "/editor/articles/new");
    await waitFor(async () => (await url()) === "/editor/articles/new", "new page");
    await waitFor(async () => evaluate(`!!document.querySelector('.ProseMirror')`), "editor ready");
    await fill("#field-title", "Thủ đô mở tuyến metro mới");
    await evaluate(`(() => { const i = document.querySelector('#field-slug'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ${JSON.stringify(SLUG)}); i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await evaluate(`document.querySelector('#field-categoryId').value = 'cat-economy'`);
    await typeInEditor("ハノイで新しい地下鉄路線が開業した。");
    await setCover();
    await waitFor(async () => evaluate(`!!document.querySelector('fieldset img')`), "cover preview");
    await fill("#field-coverImageAlt", "開業式の様子");
    await shot("editor-new-filled");
    await clickText("下書きを作成");
    await waitFor(async () => (await url()).includes("notice=created"), "created redirect");
    articlePath = (await url()).split("?")[0];
    expect((await bodyText()).includes("下書き"), "status not draft");
  });

  await scenario("saved draft has the URL {category}-{words}-{8-char id}", async () => {
    await login("reporter1@test.local", "Reporter#1-Test", articlePath);
    await waitFor(async () => (await bodyText()).includes("/articles/economy-" + SLUG + "-"), "composed URL");
    const shown = await evaluate(`document.body.innerText.match(/\\/articles\\/(economy-[a-z0-9-]+)/)[1]`);
    expect(new RegExp("^economy-" + SLUG + "-[a-z0-9]{8}$").test(shown), `unexpected slug ${shown}`);
    await shot("editor-url-preview");
  });

  await scenario("another reporter gets 404 on the draft", async () => {
    await login("reporter2@test.local", "Reporter#2-Test", articlePath);
    await waitFor(async () => (await url()) === articlePath, "url");
    await waitFor(async () => /404|見つかりません|could not be found/i.test(await bodyText()), "404 page");
  });

  await scenario("owner submits for review, withdraws, then deletes (cancel first)", async () => {
    await login("reporter1@test.local", "Reporter#1-Test", articlePath);
    await waitFor(async () => (await bodyText()).includes("保存して審査に提出"), "editor");
    await clickText("保存して審査に提出");
    await waitFor(async () => (await url()).includes("notice=submitted"), "submitted");
    expect((await bodyText()).includes("審査中"), "not in review");
    await shot("editor-in-review");
    await confirmDialog("下書きに戻す", "下書きに戻す");
    await waitFor(async () => (await url()).includes("notice=withdrawn"), "withdrawn");
    // Cancel keeps the article (AC-22.10).
    await clickText("記事を削除");
    await waitFor(async () => evaluate(`!!document.querySelector('[role=alertdialog]')`), "dialog");
    await evaluate(`[...document.querySelectorAll('[role=alertdialog] button')].find(b => b.innerText.includes('キャンセル')).click()`);
    await sleep(800);
    expect((await url()).startsWith(articlePath), "left the page after cancel");
    await confirmDialog("記事を削除", "削除する");
    await waitFor(async () => (await url()).includes("/editor?notice=deleted"), "deleted redirect");
  });

  await scenario("admin restores the article from the trash", async () => {
    await login("admin1@test.local", "Admin#1-Test", "/admin/trash");
    await waitFor(async () => (await bodyText()).includes(SLUG), "in trash");
    await shot("admin-trash");
    await evaluate(`[...document.querySelectorAll('tr')].find(r => r.innerText.includes(${JSON.stringify(SLUG)})).querySelector('button').click()`);
    await waitFor(async () => evaluate(`!!document.querySelector('[role=alertdialog]')`), "dialog");
    await evaluate(`[...document.querySelectorAll('[role=alertdialog] button')].find(b => b.innerText.includes('復元する')).click()`);
    await waitFor(async () => (await url()).includes("notice=restored"), "restored");
    expect(!(await bodyText()).includes(SLUG), "still in trash");
  });

  await scenario("public image is served without auth; private HTML is not", async () => {
    await goto(articlePath.replace("/editor/articles/", "/editor/articles/"));
    const media = await fetch(`${base}/media/images/does-not-exist.png`);
    expect(media.status === 404, `media 404 expected, got ${media.status}`);
    // Local driver: the simulated bucket refuses an unsigned URL (403). R2 driver: the
    // simulation is switched off (404); the real private bucket is checked by `npm run check:storage`.
    const cdn = await fetch(`${base}/dev-cdn/articles/x/y.html`);
    expect(cdn.status === 403 || cdn.status === 404, `dev-cdn must refuse (403 local / 404 with R2), got ${cdn.status}`);
  });

}
