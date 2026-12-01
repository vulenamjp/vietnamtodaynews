# US-74 — Editor API and MCP server for AI writing tools: status and how to use it

Added and implemented on 2026-12-02 at the product owner's request. The story is in `vietnam-today-news-user-stories-part4-additions-en.md` (US-74, AC-74.01…12, PERM-31/32).

## Decisions (product owner, 2026-12-02)

- Tokens are issued by an admin **to reporters only**. They last 90 days (default) and can be revoked at any time.
- Articles created or edited through the API carry an **「AI支援」 flag**. Editorial staff see it; readers never do.
- The byline is the reporter who owns the token.
- The API can create, edit and submit drafts. It **cannot publish**: reviewers keep that step.

## What exists

| Item | Where | Notes |
|---|---|---|
| Data | migration 0021 | `api_tokens` (SHA-256 of the token, prefix, owner, issuer, expiry, last use, revocation); `articles.ai_assisted`. |
| Token service | `src/server/api-tokens/api-tokens.ts` | `issueApiToken`, `listApiTokens`, `revokeApiToken` (admins), `resolveApiToken` (valid only for an active, undeleted reporter). |
| API service | `src/server/api/editor-api.ts` | Draft create / update / status / submit, own-article list, categories with sub-topics. Uses the same services as `/editor`, so every rule (validation, sanitizing, slugs, transitions, audit) is identical. |
| Routes | `src/app/api/v1/editor/…` | Bearer auth, per-token rate limit, JSON errors `{ error, code, fields }`. |
| Admin screen | `/admin/users/{reporter}` → 「APIトークン（AI執筆ツール用）」 | Issue (token shown once, copy button), list, revoke. |
| Flag on screens | review queue, `/review/{id}`, `/editor/articles/{id}` | 「AI支援」 badge. |
| MCP server | `mcp/vtn-editor.mjs`, `.mcp.json` | Tools: `list_categories`, `list_my_articles`, `get_article`, `create_draft`, `update_draft`, `upload_image`, `submit_for_review`. |
| Config | `API_TOKEN_DAYS` (90), `EDITOR_API_RATE_PER_MINUTE` (60) | |
| Audit | `api_token.issue`, `api_token.revoke`; article actions as in the editor, under the reporter | |
| Tests | `src/server/api/editor-api.test.ts` | Tokens, permissions, flag, ownership, input checks. Checked live on 2026-12-02: admin issues a token in the UI → MCP tools create, upload, update, submit → the reviewer queue shows 「AI支援」; a bad token gets 401; the public API has no flag. |

## How to use it with Claude Code

1. **Get a token.** An admin opens `/admin/users`, opens the reporter, and under 「APIトークン（AI執筆ツール用）」 enters a purpose (e.g. `Claude Code`) and clicks 「トークンを発行」. Copy the `vtn_…` value at once; it is never shown again.
2. **Give it to Claude Code** as an environment variable. Never put it in a file in the repository.
   - Windows (PowerShell, once): `setx VTN_API_TOKEN "vtn_…"`, then open a new terminal.
   - For a site other than the local dev server: `setx VTN_API_BASE_URL "https://…"`.
3. **Start Claude Code in the `vietnam-today-news` folder.** It reads `.mcp.json` and asks once whether to allow the `vtn-editor` server. `/mcp` shows whether it is connected.
4. **Ask for an article**, for example: 「この資料（press.pdf）から経済カテゴリの記事を書いて、下書きを作って審査に出して」. Claude Code will call `list_categories`, write the text, `create_draft`, `upload_image` for a picture you provide, `update_draft`, then `submit_for_review`.
5. **Review on the site.** The article is in `/review` with 「AI支援」. The reviewer checks facts, sources and wording, and approves or rejects it as usual. A rejected article comes back as a draft; `get_article` shows the reason.

## Notes

- `slug` (the URL words, ASCII) is required when the title is Japanese only. Claude Code should pick a short English phrase.
- A cover image and its alt text are required before submitting. Use only images you have the rights to.
- To change an article that is in review or published, the reporter withdraws it or creates a revision in `/editor`. The API only edits drafts.
- Lost or leaked token: revoke it on the reporter's page and issue a new one.
