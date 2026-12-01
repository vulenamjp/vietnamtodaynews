// Browser smoke suite "p1" — run with: npm run e2e -- p1
export default async function p1Suite({ sleep, evaluate, url, bodyText, waitFor, goto, fill, submit, clickText, shot, resetBrowser, login, scenario, expect }) {

  // ---- P1 scenarios: US-60 categories, US-63 change email, US-64 self-delete ----
  const stamp = Date.now().toString(36);
  const OLD = `p1-${stamp}@example.test`;
  const NEW = `p1-new-${stamp}@example.test`;
  const PW = "P1-Smoke-Pass-9";
  const CAT_SLUG = `smoke-${stamp}`.slice(0, 30);

  async function tokenFor(to, subject) {
    const text = await evaluate(`fetch('/dev/mailbox').then(r => r.text())`);
    const html = text.split("宛先：").find((part) => part.slice(0, 200).includes(to) && part.includes(subject));
    const m = html?.match(/token=([A-Za-z0-9_-]+)/);
    if (!m) throw new Error(`no ${subject} link for ${to}`);
    return m[1];
  }

  await scenario("US-60 admin creates, reorders, hides and deletes a category; nav follows", async () => {
    await login("admin1@test.local", "Admin#1-Test", "/admin/categories");
    await waitFor(async () => (await url()).startsWith("/admin/categories"), "categories page");
    await fill("#new-category-name", `スモーク${stamp}`);
    await fill("#new-category-slug", CAT_SLUG);
    await submit("form:has(#new-category-name)");
    await waitFor(async () => (await bodyText()).includes(`カテゴリ「スモーク${stamp}」を追加しました`), "created");
    await goto("/");
    expect(await evaluate(`[...document.querySelectorAll('header a')].some(a => a.getAttribute('href') === '/category/${CAT_SLUG}')`), "not in nav");
    await goto(`/category/${CAT_SLUG}`);
    expect((await bodyText()).includes(`スモーク${stamp}`), "category page missing");

    await goto("/admin/categories");

    const pos = () => evaluate(`[...document.querySelectorAll('li input[name=slug], li input[name=slug-display]')].map(i => i.value).indexOf('${CAT_SLUG}')`);
    const before = await pos();
    await evaluate(`document.querySelector('button[aria-label="スモーク${stamp}を上へ"]').click()`);
    await waitFor(async () => (await pos()) === before - 1, "moved");
    await evaluate(`document.querySelector('button[aria-label="スモーク${stamp}を非表示にする"]').click()`);
    await waitFor(async () => await evaluate(`!!document.querySelector('button[aria-label="スモーク${stamp}を表示する"]')`), "hidden");
    await goto("/");
    expect(!(await evaluate(`[...document.querySelectorAll('header a')].some(a => a.getAttribute('href') === '/category/${CAT_SLUG}')`)), "hidden category still in nav");
    const status = await evaluate(`fetch('/category/${CAT_SLUG}').then(r => r.status)`);
    expect(status === 404, `hidden category page status ${status}`);

    await goto("/admin/categories");
    expect((await bodyText()).includes("記事が"), "in-use explanation missing for categories with articles");
    await shot("p1-admin-categories");
    // Delete the empty one through the confirmation dialog.
    await evaluate(`(() => { const li = [...document.querySelectorAll('li')].find(l => l.querySelector('input[value="${CAT_SLUG}"]')); [...li.querySelectorAll('button')].find(b => b.innerText.trim() === '削除').click(); })()`);
    await waitFor(async () => (await evaluate(`!!document.querySelector('[role=alertdialog]')`)), "dialog");
    await clickText("削除する");
    await waitFor(async () => !(await evaluate(`!!document.querySelector('input[value="${CAT_SLUG}"]')`)), "deleted");
  });

  await scenario("US-60 a reporter is refused on /admin/categories", async () => {
    await login("reporter1@test.local", "Reporter#1-Test", "/admin/categories");
    await waitFor(async () => (await url()).startsWith("/admin/categories"), "page");
    expect((await bodyText()).includes("このページを表示する権限がありません"), "no access-denied view");
  });

  await scenario("US-63 change email: link to new address, confirm, sign in with new", async () => {
    await goto("/register");
    // The form refuses a send within REGISTER_MIN_FILL_SECONDS of being shown (bot check), as a person would wait.
    await sleep(3200);
    await fill("#field-email", OLD);
    await fill("#field-password", PW);
    await evaluate(`document.querySelector("#field-acceptTerms").checked = true`);
    await submit("form");
    await waitFor(async () => (await bodyText()).includes("メール"), "registered");
    await login(OLD, PW, "/account");
    await waitFor(async () => (await url()).startsWith("/account"), "account");
    await fill("#field-newEmail", NEW);
    await fill("#field-currentPassword", "wrong-password");
    await submit("form:has(#field-newEmail)");
    await waitFor(async () => (await bodyText()).includes("現在のパスワードが正しくありません"), "wrong password refused");
    await fill("#field-newEmail", NEW);
    await fill("#field-currentPassword", PW);
    await submit("form:has(#field-newEmail)");
    await waitFor(async () => (await bodyText()).includes("確認メールをお送りしました"), "request sent");
    await shot("p1-change-email-requested");
    const token = await tokenFor(NEW, "メールアドレス変更の確認");
    await goto(`/account/email/confirm?token=${token}`);
    await clickText("メールアドレスを変更する");
    await waitFor(async () => (await bodyText()).includes(`${NEW} に変更しました`), "confirmed");
    await shot("p1-change-email-confirmed");
    await resetBrowser();
    await login(OLD, PW, "/account");
    await waitFor(async () => (await bodyText()).includes("メールアドレスまたはパスワード"), "old address rejected");
    await login(NEW, PW, "/account");
    await waitFor(async () => (await url()).startsWith("/account") && (await bodyText()).includes(NEW), "signed in with new");
  });

  await scenario("US-64 member deletes the account; sign-in then fails", async () => {
    await login(NEW, PW, "/account/delete");
    await waitFor(async () => (await url()).startsWith("/account/delete"), "delete page");
    await fill("#field-password", PW);
    await submit("form:has(#field-password)");
    await waitFor(async () => (await bodyText()).includes("退会の確認にチェックしてください"), "confirmation required");
    await shot("p1-delete-account");
    await fill("#field-password", PW);
    await evaluate(`document.querySelector('input[name=confirm]').checked = true`);
    await submit("form:has(#field-password)");
    await waitFor(async () => (await url()).startsWith("/account/deleted"), "farewell page");
    await goto("/account");
    await waitFor(async () => (await url()).startsWith("/login"), "signed out");
    await login(NEW, PW, "/account");
    await waitFor(async () => (await bodyText()).includes("メールアドレスまたはパスワード"), "deleted account cannot sign in");
  });

  await scenario("US-64 editorial account sees no self-delete", async () => {
    await login("reporter1@test.local", "Reporter#1-Test", "/account/delete");
    await waitFor(async () => (await url()).startsWith("/account/delete"), "page");
    expect((await bodyText()).includes("編集部のアカウントはご自身で削除できません"), "editorial notice missing");
    expect(!(await evaluate(`!!document.querySelector('input[name=confirm]')`)), "delete form shown to editorial");
  });

}
