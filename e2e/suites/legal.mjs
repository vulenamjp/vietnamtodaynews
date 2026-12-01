// Browser smoke suite "legal" — run with: npm run e2e -- legal
export default async function legalSuite({ sleep, evaluate, bodyText, url, waitFor, goto, fill, submit, clickText, shot, login, scenario, expect }) {
  const pages = [
    ["/legal/terms", "利用規約"],
    ["/legal/privacy", "個人情報保護方針"],
    ["/legal/tokushoho", "特定商取引法に基づく表記"],
    ["/about", "媒体概要"],
  ];

  await scenario("footer links reach the four legal pages", async () => {
    await goto("/");
    const hrefs = await evaluate(`[...document.querySelectorAll('footer a')].map(a => a.getAttribute('href'))`);
    for (const [path] of pages) expect(hrefs.includes(path), `footer has no link to ${path}`);
  });

  await scenario("each page renders; open placeholders are highlighted and keep it out of search", async () => {
    for (const [path, title] of pages) {
      await goto(path);
      expect((await evaluate(`document.querySelector('h1')?.textContent`)) === title, `${path}: h1`);
      const marks = await evaluate(`document.querySelectorAll('mark.legal-placeholder').length`);
      const robots = await evaluate(`document.querySelector('meta[name=robots]')?.content ?? ''`);
      const draft = (await bodyText()).includes("草案：");
      // Either still a draft (marked, banner, noindex) or finished (none of those).
      expect(marks > 0 ? draft && robots.includes("noindex") : !draft, `${path}: marks=${marks} draft=${draft} robots=${robots}`);
      await shot(`legal-${path.split("/").pop()}`);
    }
  });

  await scenario("特商法 final confirmation: plan → confirm screen with all terms → request placed", async () => {
    // A fresh member each run: register, verify through the dev mailbox, sign in.
    const email = `e2e-confirm-${Date.now().toString(36)}@example.test`;
    const password = "Confirm#Test-2026";
    await goto("/register");
    // The form refuses a send within REGISTER_MIN_FILL_SECONDS of being shown (bot check), as a person would wait.
    await sleep(3200);
    await fill("input[name=email]", email);
    await fill("input[name=password]", password);
    // Without the consent box the server refuses (the form is noValidate, so this is the server check).
    expect(!(await evaluate(`document.querySelector('#field-acceptTerms').checked`)), "consent box is pre-checked");
    await submit("form");
    await waitFor(async () => (await bodyText()).includes("利用規約と個人情報保護方針への同意が必要です"), "consent required");
    await shot("register-consent-required");
    await fill("input[name=password]", password);
    await evaluate(`document.querySelector('#field-acceptTerms').checked = true`);
    await submit("form");
    await sleep(1500);
    // Same lookup as the p1 suite: the mail to this address with the verification subject.
    const mailbox = await evaluate(`fetch('/dev/mailbox').then(r => r.text())`);
    const mail = mailbox.split("宛先：").find((part) => part.slice(0, 200).includes(email) && part.includes("メールアドレスの確認"));
    const token = mail?.match(/token=([A-Za-z0-9_-]+)/)?.[1];
    expect(token, `no verification mail for ${email}`);
    await goto(`/verify-email?token=${token}`);
    await submit("form");
    await waitFor(async () => !(await bodyText()).includes("下のボタンを押して") || (await bodyText()).includes("完了"), "email verified");
    await sleep(800);
    await login(email, password, "/subscribe");
    await waitFor(async () => (await url()).startsWith("/subscribe"), "subscribe");

    // Step 1: the plan card no longer places the request itself.
    expect(!(await evaluate(`!!document.querySelector('main form button[type=submit]')`)), "a request button is still on /subscribe");
    await evaluate(`[...document.querySelectorAll('a')].find(a => a.getAttribute('href') === '/subscribe/confirm?cycle=monthly').click()`);
    await waitFor(async () => (await url()).startsWith("/subscribe/confirm"), "confirm screen");

    // Step 2: every required item is on the same screen as the button.
    const text = await bodyText();
    for (const item of ["お申し込み内容", "契約期間", "お支払い金額", "お支払い方法", "お支払い時期", "ご利用開始時期", "自動更新", "申込みの撤回", "解約・返金"]) {
      expect(text.includes(item), `confirm screen lacks ${item}`);
    }
    const shownTotal = await evaluate(`document.querySelector('[data-testid=confirm-total]').textContent`);
    expect(/3,800円/.test(shownTotal), `total ${shownTotal}`);
    await shot("subscribe-confirm");

    // A request posted without the confirmation fields is refused by the server action.
    await evaluate(`document.querySelectorAll('main form input[name=finalConfirmation], main form input[name=shownPriceYen]').forEach(i => i.remove())`);
    await submit("main form");
    await waitFor(async () => (await bodyText()).includes("お申し込み内容の確認画面からお手続きください"), "bypass refused");
    await goto("/subscribe/confirm?cycle=monthly");
    expect((await url()).startsWith("/subscribe/confirm"), "refused request still created a pending request");

    // A tampered amount is refused too (price_changed).
    await evaluate(`document.querySelector('main form input[name=shownPriceYen]').value = '100'`);
    await submit("main form");
    await waitFor(async () => (await bodyText()).includes("料金が変更されました"), "stale price refused");
    await goto("/subscribe/confirm?cycle=monthly");

    await submit("main form");
    await waitFor(async () => (await bodyText()).includes("お申し込みを受け付けました"), "request placed");
    await shot("subscribe-confirm-done");
    // Revisiting shows the completion step, never a second submit button.
    await goto("/subscribe/confirm?cycle=yearly");
    expect(!(await evaluate(`!!document.querySelector('main form')`)), "a pending member is offered another request");

    // 申込みの撤回: two-step button on the completion screen → back on /subscribe with a notice.
    await clickText("お申し込みを取り消す");
    await waitFor(async () => (await bodyText()).includes("取り消しを確定する"), "withdraw confirmation step");
    await shot("subscribe-withdraw-confirm");
    await clickText("取り消しを確定する");
    await waitFor(async () => (await url()).startsWith("/subscribe?withdrawn=1"), "redirect after withdrawal");
    await waitFor(async () => (await bodyText()).includes("お申し込みを取り消しました"), "withdrawn notice");
    expect(await evaluate(`!!document.querySelector('a[href="/subscribe/confirm?cycle=monthly"]')`), "cannot apply again after withdrawing");

    // Apply again, then withdraw from マイページ.
    await goto("/subscribe/confirm?cycle=yearly");
    await submit("main form");
    await waitFor(async () => (await bodyText()).includes("お申し込みを受け付けました"), "second request placed");
    await goto("/account#plan");
    await clickText("お申し込みを取り消す");
    await waitFor(async () => (await bodyText()).includes("取り消しを確定する"), "account withdraw step");
    await clickText("取り消しを確定する");
    await waitFor(async () => (await url()).startsWith("/account?withdrawn=1"), "redirect to account");
    await waitFor(async () => (await bodyText()).includes("お申し込みを取り消しました"), "account withdrawn notice");
    expect((await bodyText()).includes("プランなし"), "plan status not back to none");
  });

  await scenario("subscribe and register pages point to the terms before signing up", async () => {
    for (const [path, links] of [
      ["/subscribe", ["/legal/terms", "/legal/tokushoho"]],
      ["/register", ["/legal/terms", "/legal/privacy"]],
    ]) {
      await goto(path);
      const hrefs = await evaluate(`[...document.querySelectorAll('main a, form ~ p a, p a')].map(a => a.getAttribute('href'))`);
      for (const href of links) expect(hrefs.includes(href), `${path} has no link to ${href}`);
    }
  });
}
