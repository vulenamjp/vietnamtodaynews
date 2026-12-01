// Browser smoke suite "points" (US-71) — run with: npm run e2e -- points
// Needs the dev server with the default POINTS_SIGNUP_BONUS=100 and POINTS_PER_PREMIUM_MONTH=90.
export default async function pointsSuite({ sleep, evaluate, bodyText, url, waitFor, goto, fill, submit, clickText, shot, login, scenario, expect }) {
  const email = `e2e-points-${Date.now().toString(36)}@example.test`;
  const password = "Points#Test-2026";

  await scenario("register page announces the bonus; points arrive only after email verification", async () => {
    await goto("/register");
    const text = await bodyText();
    expect(text.includes("新規登録特典") && text.includes("100ポイント") && text.includes("90ポイントで有料会員1か月分"), "campaign notice missing on /register");
    // The form refuses a send within REGISTER_MIN_FILL_SECONDS of being shown (bot check), as a person would wait.
    await sleep(3200);
    await fill("input[name=email]", email);
    await fill("input[name=password]", password);
    await evaluate(`document.querySelector('#field-acceptTerms').checked = true`);
    await submit("form");
    await sleep(1500);

    // Not verified yet: signed in, the balance is 0.
    await login(email, password, "/account");
    await waitFor(async () => (await url()).startsWith("/account"), "account");
    expect(/保有ポイント：\s*0\s*ポイント/.test(await bodyText()), "points credited before verification");

    const mailbox = await evaluate(`fetch('/dev/mailbox').then(r => r.text())`);
    const mail = mailbox.split("宛先：").find((part) => part.slice(0, 200).includes(email) && part.includes("メールアドレスの確認"));
    const token = mail?.match(/token=([A-Za-z0-9_-]+)/)?.[1];
    expect(token, `no verification mail for ${email}`);
    await goto(`/verify-email?token=${token}`);
    await submit("form");
    await waitFor(async () => (await bodyText()).includes("100ポイントを付与しました"), "bonus message after verification");
    await shot("points-verified");
  });

  await scenario("My Page: balance 100 and history; redeem 90 points in two steps → premium now, 10 left", async () => {
    // Each scenario starts signed out.
    await login(email, password, "/account");
    await waitFor(async () => (await url()).startsWith("/account"), "account");
    let text = await bodyText();
    expect(/保有ポイント：\s*100\s*ポイント/.test(text), "balance is not 100");
    expect(text.includes("新規登録特典") && text.includes("+100"), "history row for the bonus missing");

    await clickText("90ポイントで有料会員1か月分と交換する");
    await waitFor(async () => (await bodyText()).includes("交換を確定する"), "confirmation step");
    text = await bodyText();
    expect(text.includes("90ポイント（交換後の残高：10ポイント）") && text.includes("お支払い") && text.includes("なし"), "confirmation does not state cost, balance and payment");
    await shot("points-confirm");
    await clickText("交換を確定する");
    await waitFor(async () => (await bodyText()).includes("ポイントを有料会員1か月分と交換しました"), "redeemed notice");

    text = await bodyText();
    expect(/保有ポイント：\s*10\s*ポイント/.test(text), "balance after redemption is not 10");
    expect(text.includes("有料会員1か月分と交換") && text.includes("-90"), "history row for the redemption missing");
    expect(text.includes("有効"), "plan is not shown as active");
    expect(text.includes("あと80ポイント"), "the not-enough-points guidance is missing");
    await shot("points-redeemed");
  });

  await scenario("the delete page warns that the remaining points are forfeited", async () => {
    await login(email, password, "/account/delete");
    await waitFor(async () => (await url()).startsWith("/account/delete"), "delete page");
    expect((await bodyText()).includes("保有している 10 ポイントは、退会すると失効"), "forfeiture warning missing");
  });
}
