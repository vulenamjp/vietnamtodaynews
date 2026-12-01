#!/usr/bin/env node
// MCP server for the Vietnam Today News editor API (US-74).
//
// Lets an AI writing tool (Claude Code, …) work as one reporter: read the
// categories, create and update drafts, upload images, submit for review and
// follow the status. It cannot publish — reviewers do that on the site.
//
// Configuration (environment):
//   VTN_API_TOKEN     required — a token issued by an admin on /admin/users/{reporter}
//   VTN_API_BASE_URL  the site origin, default http://localhost:3000
//
// Claude Code: see .mcp.json in the project root and docs/us-74-editor-api.md.

import { readFile } from "node:fs/promises";
import path from "node:path";

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";

const base = (process.env.VTN_API_BASE_URL || "http://localhost:3000").replace(/\/+$/, "");
const token = process.env.VTN_API_TOKEN;

async function api(method, route, { json, form } = {}) {
  if (!token) throw new Error("VTN_API_TOKEN is not set. Ask an admin to issue an editor API token for your reporter account.");
  const res = await fetch(`${base}/api/v1/editor${route}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(json ? { "Content-Type": "application/json" } : {}) },
    body: json ? JSON.stringify(json) : form,
  });
  const text = await res.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { error: text.slice(0, 500) };
  }
  if (!res.ok) {
    const fields = body?.fields ? `\n${Object.entries(body.fields).map(([k, v]) => `- ${k}: ${v}`).join("\n")}` : "";
    throw new Error(`${res.status} ${body?.code ?? ""} ${body?.error ?? res.statusText}${fields}`.trim());
  }
  return body;
}

const articleFields = {
  title: { type: "string", description: "見出し（日本語、200文字以内）" },
  slug: {
    type: "string",
    description: "URLの英字部分（半角英小文字・数字・ハイフン、3〜80文字。例: hanoi-metro-ridership）。カテゴリと記事IDは自動で付く。初回公開後は変更不可。",
  },
  categoryId: { type: "string", description: "カテゴリID（list_categories の id）" },
  topic: { type: ["string", "null"], description: "サブトピック名（そのカテゴリの topics から選ぶ）" },
  sapo: { type: ["string", "null"], description: "リード文（記事冒頭の要約）" },
  body: { type: "string", description: "本文HTML。<h2> <h3> <p> <ul> <ol> <li> <blockquote> <strong> <em> <a> <img> を使う。リード文は含めない。" },
  coverImageUrl: { type: ["string", "null"], description: "メイン画像のURL（upload_image の結果）" },
  coverImageAlt: { type: ["string", "null"], description: "メイン画像の代替テキスト（必須）" },
  coverImageCaption: { type: ["string", "null"], description: "画像キャプション（任意）" },
  keywords: { type: "array", items: { type: "string" }, description: "キーワード" },
};

const tools = [
  {
    name: "list_categories",
    description: "記事に使えるカテゴリと、それぞれのサブトピックの一覧。",
    inputSchema: { type: "object", properties: {} },
    run: () => api("GET", "/categories"),
  },
  {
    name: "list_my_articles",
    description: "この記者の記事一覧（新しい更新順、20件ずつ）。status: draft / in_review / approved / scheduled / published / unpublished で絞り込める。",
    inputSchema: { type: "object", properties: { status: { type: "string" }, page: { type: "integer", minimum: 1 } } },
    run: ({ status, page }) => api("GET", `/articles?${new URLSearchParams({ ...(status ? { status } : {}), ...(page ? { page: String(page) } : {}) })}`),
  },
  {
    name: "get_article",
    description: "記事の状態、審査提出に足りない項目（missingForReview）、差し戻し理由、編集画面のURL。",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
    run: ({ id }) => api("GET", `/articles/${encodeURIComponent(id)}`),
  },
  {
    name: "create_draft",
    description:
      "下書きを作成する（AI支援の印が付く）。title と slug は必須。審査提出には categoryId・body・メイン画像（URL と alt）も必要。公開はできない。",
    inputSchema: { type: "object", properties: articleFields, required: ["title", "slug"] },
    run: (args) => api("POST", "/articles", { json: args }),
  },
  {
    name: "update_draft",
    description: "下書きを更新する。送った項目だけが変わる。審査中・公開中の記事は更新できない（編集画面で下書きに戻す必要がある）。",
    inputSchema: { type: "object", properties: { id: { type: "string" }, ...articleFields }, required: ["id"] },
    run: ({ id, ...fields }) => api("PATCH", `/articles/${encodeURIComponent(id)}`, { json: fields }),
  },
  {
    name: "upload_image",
    description: "ローカルの画像ファイル（JPEG / PNG / WebP / GIF）をアップロードし、記事で使える公開URLを返す。権利のある画像だけを使うこと。",
    inputSchema: { type: "object", properties: { path: { type: "string", description: "画像ファイルのパス" } }, required: ["path"] },
    run: async ({ path: file }) => {
      const bytes = await readFile(file);
      const form = new FormData();
      form.append("file", new Blob([bytes]), path.basename(file));
      return api("POST", "/media", { form });
    },
  },
  {
    name: "submit_for_review",
    description: "下書きを審査に提出する。公開するかどうかは審査担当者が決める。",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
    run: ({ id }) => api("POST", `/articles/${encodeURIComponent(id)}/submit`),
  },
];

const server = new Server({ name: "vtn-editor", version: "1.0.0" }, { capabilities: { tools: {} } });

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const tool = tools.find((t) => t.name === request.params.name);
  if (!tool) return { isError: true, content: [{ type: "text", text: `Unknown tool: ${request.params.name}` }] };
  try {
    const result = await tool.run(request.params.arguments ?? {});
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
  } catch (error) {
    return { isError: true, content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }] };
  }
});

await server.connect(new StdioServerTransport());
