// Browser smoke suite "fx" (US-69) — run with: npm run e2e -- fx
// Needs the exchange-rates job to have run once (the dev server's job runner, or `npm run jobs:once`).
export default async function fxSuite({ evaluate, bodyText, goto, scenario, expect, articleSlug }) {
  const SAMPLE = { "USD/VND": "25,340", "JPY/VND": "167.45" };
  const figures = async () => {
    const text = await bodyText();
    const usd = /USD\/VND\s*([\d,]+)\s*([+-]?\d+\.\d{2}%|—)/.exec(text);
    const jpy = /JPY\/VND\s*([\d.]+)\s*([+-]?\d+\.\d{2}%|—)/.exec(text);
    const note = /為替：Frankfurter（参考中値）[\d月日・]+/.exec(text)?.[0];
    return { usd: usd?.[1], jpy: jpy?.[1], note, text };
  };

  let home;
  await scenario("top page: live USD/VND and JPY/VND with source and date, not the sample figures", async () => {
    await goto("/");
    home = await figures();
    expect(home.usd && home.jpy, "exchange-rate rows missing in the ticker — has the exchange-rates job run?");
    expect(home.usd !== SAMPLE["USD/VND"] && home.jpy !== SAMPLE["JPY/VND"], `sample figures still shown: ${home.usd} / ${home.jpy}`);
    expect(home.note, "source/date line 為替：Frankfurter（参考中値）… missing");
    for (const label of ["EUR/VND", "EUR/JPY"]) {
      expect(new RegExp(`${label}\\s*[\\d,.]+\\s*([+-]?\\d+\\.\\d{2}%|—)`).test(home.text), `${label} missing in the ticker`);
    }
    // ASM-14: stock indicators are hidden until a real source exists.
    const stocks = ["VN-Index", "HNX-Index", "VN30", "日経平均", "FPT (HOSE)"].filter((label) => home.text.includes(label));
    expect(stocks.length === 0, `sample stock indicators still shown: ${stocks.join(", ")}`);
  });

  await scenario("the browser never contacts Frankfurter; the page carries no API URL", async () => {
    await goto("/");
    const calls = await evaluate("performance.getEntriesByType('resource').filter((e) => /frankfurter/i.test(e.name)).length");
    expect(calls === 0, `${calls} request(s) from the browser to Frankfurter`);
    const html = await evaluate("document.documentElement.outerHTML");
    expect(!/api\.frankfurter\.dev/.test(html), "the Frankfurter API URL appears in the page");
  });

  await scenario("US-70: comparison table on /markets/fx, reached from the panel, agrees with the ticker", async () => {
    await goto("/");
    const href = await evaluate("[...document.querySelectorAll('a')].find((a) => a.textContent.trim() === '一覧を見る' && a.getAttribute('href') === '/markets/fx')?.getAttribute('href') ?? null");
    expect(href === "/markets/fx", "為替レート panel has no 一覧を見る link to /markets/fx");

    await goto("/markets/fx");
    const table = await evaluate(`(() => {
      const rows = [...document.querySelectorAll("main table tbody tr")];
      return rows.map((tr) => ({
        from: tr.querySelector("th").textContent,
        cells: [...tr.querySelectorAll("td")].map((td) => td.querySelector("span")?.textContent ?? td.textContent.trim()),
      }));
    })()`);
    expect(table.length === 4, `expected 4 rows, got ${table.length}`);
    expect(table.map((r) => r.from.match(/[A-Z]{3}/)?.[0]).join(",") === "JPY,USD,EUR,VND", `row order ${table.map((r) => r.from).join(" | ")}`);
    expect(table.every((r, i) => r.cells[i] === "—"), "diagonal is not —");
    expect(table[1].cells[3] === home.usd, `USD→VND ${table[1].cells[3]} ≠ ticker ${home.usd}`);
    expect(table[0].cells[3] === home.jpy, `JPY→VND ${table[0].cells[3]} ≠ ticker ${home.jpy}`);
    const text = await bodyText();
    expect(text.includes("左の通貨1単位あたりの、上の通貨の金額"), "reading direction not explained");
    expect(text.includes("金融機関の売買レートとは異なります"), "reference-rate disclaimer missing");
    expect(home.note && text.includes(home.note), "source/date line missing on the table page");

    const sitemap = await (await fetch(new URL("/sitemap.xml", await evaluate("location.origin")))).text();
    expect(sitemap.includes("/markets/fx"), "sitemap.xml does not list /markets/fx");
  });

  await scenario("category and article pages show the same figures and date", async () => {
    const slug = await articleSlug("semiconductor-strategy");
    for (const path of ["/category/economy", `/articles/${slug}`]) {
      await goto(path);
      const page = await figures();
      expect(page.usd === home.usd && page.note === home.note, `${path}: ${page.usd} ${page.note} ≠ ${home.usd} ${home.note}`);
    }
  });
}
