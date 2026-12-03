# Posting articles to Vietnam Today News: guide for AI agents

Follow this guide when a user asks you to write, translate or post an article to the Vietnam Today News site (production: `https://go.dxsols.com`). You work as one reporter, through the editor API. You can create, edit and submit drafts. You cannot publish: a human reviewer does that.

Technical background: `docs/us-74-editor-api.md`.

## 1. Before you start: check where you are posting

The MCP server `vtn-editor` (`mcp/vtn-editor.mjs`, `.mcp.json`) reads two environment variables when it starts:

| Variable | Meaning |
|---|---|
| `VTN_API_TOKEN` | The reporter's token (`vtn_…`), issued by an admin. Valid 90 days. |
| `VTN_API_BASE_URL` | The site. Defaults to `http://localhost:3000` when unset. |

Users set them with `setx`, which only affects processes started **after** it ran. If the session started earlier, the MCP server still posts to `localhost:3000` with the old token.

Check before the first write:

```powershell
"registry: " + [Environment]::GetEnvironmentVariable('VTN_API_BASE_URL','User')
"session:  " + $env:VTN_API_BASE_URL
```

- If both say the target site: use the MCP tools.
- If the session value is empty or different: tell the user the session predates `setx` and that restarting Claude Code fixes it. If they want the post now, call the HTTP API directly with the registry values (section 6). Never print the token.
- If the user did not say which site: assume production (`VTN_API_BASE_URL` from the registry) and say so.

## 2. Workflow

1. `list_categories`. Category ids and sub-topics differ between sites; always read them from the target site.
2. Read the source material (URL, PDF, press release). Note whether it is sponsored (section 4).
3. Write the article in Japanese (section 3).
4. `create_draft` with all fields at once: `title`, `slug`, `categoryId`, `topic`, `sapo`, `body`, `keywords`.
   - If it fails with a 500, retry with only `title` and `slug`, then add the rest with `update_draft`. This tells you whether the server or your content is at fault.
5. Cover image: `upload_image` with a local file the user has rights to, then `update_draft` with `coverImageUrl`, `coverImageAlt` (required) and `coverImageCaption` (include the photo credit).
6. `get_article`: check `missingForReview` is empty.
7. `submit_for_review` **only if the user asked for it.** Otherwise leave a draft.
8. Report to the user: the `editUrl`, what is filled, what is missing, and any decision they must make.

## 3. Writing the article

### Fields

| Field | Rule |
|---|---|
| `title` | Japanese news headline, max 200 characters. Subject first, then the news. Example: `日本の眼鏡ブランド「JINS」、ベトナム進出1周年` |
| `slug` | Short English phrase, lowercase, digits and hyphens, 3–80 characters, e.g. `jins-vietnam-first-anniversary`. The site adds the category and an id. It cannot change after first publication. |
| `categoryId` | From `list_categories`. Business news → `cat-industry`; macro, banking, real estate → `cat-economy`; policy and Japan–Vietnam relations → `cat-politics`. |
| `topic` | One of the category's `topics`, or omit it when the list is empty. Never invent one. |
| `sapo` | 2–3 sentences: who, what, when, where. **Do not repeat it in `body`.** |
| `body` | HTML using only `<h2> <h3> <p> <ul> <ol> <li> <blockquote> <strong> <em> <a> <img>`. 2–4 `<h2>` sections. No `<h1>`, no inline styles. |
| `keywords` | 4–8 Japanese or brand terms. |

### Style

- News style ending in `だ／である` or plain past/present (`〜した`, `〜している`), not `です・ます`.
- Currency: `300万ドン`, `1億2,000万ドン`. Add a yen equivalent only if the source gives one.
- Vietnamese places in katakana: ハノイ, ホーチミン市, ダナン, タインホア, クアンニン, ハロン.
- Dates as `2026年11月26日` or `11月15日から12月20日まで`.
- Keep facts exactly as in the source. Do not add figures, quotes or claims the source does not contain.

### Source line

End `body` with:

```html
<p><em>出典:<a href="SOURCE_URL">MEDIA_NAME(YYYY年M月D日)</a></em></p>
```

For brand-supplied content add the brand: `VnExpress(2026年11月26日、情報提供:JINS)`.

## 4. Rights and editorial rules (do not skip)

- **No verbatim translation of another outlet's article.** When asked to "translate and post" a news article from VnExpress, Tuổi Trẻ, etc., write a new Japanese article from its facts in your own words, with the source line. Tell the user you did this and why. A full translation needs the outlet's permission.
- **Images:** never upload images taken from another outlet's page or a brand's photos credited to someone else. Use only files the user provides and confirms they have rights to. With no usable image, leave the draft without a cover and tell the user. The draft cannot be submitted without one.
- **Sponsored content:** if the source is advertorial (VnExpress sections "Doanh nghiệp viết" or "Thông tin doanh nghiệp", "Nội dung được tài trợ", or a credit like "Nguồn: <brand>"), write neutrally and tell the user, so the reviewer can decide whether it needs an advertising label.
- Articles created through the API carry the 「AI支援」 flag automatically. Do not try to remove it.

## 5. Errors

| Error | Cause | What to do |
|---|---|---|
| Draft appears on `localhost` | Session started before `setx` | Section 1. Tell the user a stray draft exists on localhost; you cannot delete it, they can in `/editor`. |
| 401 | Token wrong, expired (90 days) or revoked | Ask the user for a new token from an admin. |
| 429 | More than 60 requests per minute | Wait a minute, then retry once. |
| 400 with `fields` | Invalid field (slug format, unknown category or topic) | Fix the named field and retry. |
| 500, HTML body with `Jest worker encountered … child process exceptions` | Local `next dev` compiler crashed | Ask the user to restart `next dev`. Do not kill their process. |
| `update_draft` refused for an article in review or published | The API edits drafts only | Tell the user to use 下書きに戻す (in review) or 修正版を作成して編集 (published) in `/editor`. |
| Rejected by reviewer | Status back to draft | `get_article` shows `lastRejectionReason`. Fix and resubmit only if asked. |

## 6. Direct API fallback

Use this only when the MCP server points at the wrong site (section 1). Same API as the MCP server: `{base}/api/v1/editor/...`, header `Authorization: Bearer <token>`, JSON body.

| Action | Request |
|---|---|
| Categories | `GET /categories` |
| Create draft | `POST /articles` |
| Update draft | `PATCH /articles/{id}` |
| Status | `GET /articles/{id}` |
| Upload image | `POST /media` (multipart `file`) |
| Submit | `POST /articles/{id}/submit` |

On Windows, send Japanese text from a Node script written to the scratchpad, not from PowerShell 5.1 (it mangles UTF-8). Pass the values through the environment so the token never appears in the script or the output:

```powershell
$env:B = [Environment]::GetEnvironmentVariable('VTN_API_BASE_URL','User')
$env:T = [Environment]::GetEnvironmentVariable('VTN_API_TOKEN','User')
node <scratchpad>\post.mjs
```

```js
// post.mjs
const base = process.env.B.replace(/\/+$/, "");
const res = await fetch(`${base}/api/v1/editor/articles`, {
  method: "POST",
  headers: { Authorization: `Bearer ${process.env.T}`, "Content-Type": "application/json" },
  body: JSON.stringify({ title: "…", slug: "…", categoryId: "…", sapo: "…", body: "…", keywords: [] }),
});
console.log(res.status, await res.text());
```

## 7. Final report to the user

Keep it short. Include:

- the edit URL on the target site;
- status (draft or submitted) and anything missing (usually the cover image);
- whether you rewrote rather than translated, and whether the source was sponsored;
- any stray draft left on another site.
