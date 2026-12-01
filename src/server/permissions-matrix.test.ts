import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { changeRole, createAccount, deleteAccount, getUserDetail, listUsers, setAccountLocked, updateAccount } from "@/server/accounts/accounts";
import {
  createArticle,
  createRevision,
  deleteArticle,
  getArticleForEditor,
  restoreArticle,
  submitForReview,
  updateArticle,
  withdrawToDraft,
} from "@/server/articles/articles";
import { approveArticle, publishArticle, rejectArticle, scheduleArticle, setUnlockWindow, unpublishArticle } from "@/server/articles/publishing";
import { viewAuditLog } from "@/server/audit/audit-view";
import type { Actor } from "@/server/auth/actor";
import { auditLog, users } from "@/server/db/schema";
import { cancelPlan, renewPlan } from "@/server/plans/plans";
import { getArticlePage, setSaved } from "@/server/reading/reading";
import { searchContent, searchTitles } from "@/server/search/search";
import { fullArticleInput, makeArticle, articleRow } from "@/server/testing/article-fixtures";
import { createHarness, type Harness } from "@/server/testing/test-context";

/**
 * Phase 6: the PERM-01…PERM-23 table run for every role at service level, in
 * one place. Each story suite tests its own rules in depth; this matrix makes
 * sure no (permission × role) cell is missing. Allowed calls must succeed;
 * refused ones must fail with 403 (401 for anonymous) and leave an
 * `auth.permission_denied` audit entry — or 404 where the spec hides existence.
 */

const ACTORS = {
  sysadmin: "sysadmin1@test.local",
  admin: "admin1@test.local",
  reviewer: "reviewer1@test.local",
  owner: "reporter1@test.local", // reporter who owns the target article
  reporter: "reporter2@test.local", // another reporter
  premium: "member_active@test.local",
  free: "member_free@test.local",
  anonymous: null,
} as const;
type ActorName = keyof typeof ACTORS;
const ALL = Object.keys(ACTORS) as ActorName[];
const EDITORIAL: ActorName[] = ["sysadmin", "admin", "reviewer", "owner", "reporter"];
const ACCOUNT_ADMINS: ActorName[] = ["sysadmin", "admin"];
const PUBLISHERS: ActorName[] = ["sysadmin", "admin", "reviewer"];
const AUTHORS_OF_OWN: ActorName[] = ["sysadmin", "admin", "owner"];

type Denial = "403" | "404";
type Row = {
  perm: string;
  action: string;
  allowed: ActorName[];
  /** How a refusal looks; "403" also means 401 for anonymous. */
  denial?: Denial;
  /** PERM-02 specifies 403 for every refused caller, anonymous included. */
  anonymousCode?: "forbidden";
  run: (h: Harness, actor: Actor) => Promise<unknown>;
};

const BODY_MARKER = "ロックされた後半の段落マーカー";
let seq = 0;
const next = () => `m${++seq}`;
const article = (h: Harness, status: Parameters<typeof makeArticle>[3]) => makeArticle(h, ACTORS.owner, `perm-${next()}`, status);
const memberId = (h: Harness, email: string) => h.userRow(email).id;
/** A fresh member account to act on, so every cell starts from the same state. */
const freshMember = async (h: Harness) => (await createAccount(h.ctx(), h.as(ACTORS.sysadmin), { email: `target-${next()}@test.local`, role: "member" })).id;

const ROWS: Row[] = [
  { perm: "PERM-01", action: "search titles", allowed: ALL, run: async (h) => searchTitles(h.ctx(), { q: "記事" }) },
  {
    perm: "PERM-02",
    action: "search article content",
    allowed: [...EDITORIAL, "premium"],
    anonymousCode: "forbidden",
    run: async (h, actor) => searchContent(h.ctx(), actor, { q: "段落" }),
  },
  {
    perm: "PERM-04",
    action: "save an article",
    allowed: [...EDITORIAL, "premium", "free"],
    run: async (h, actor) => setSaved(h.ctx(), actor, await article(h, "published"), true),
  },
  {
    perm: "PERM-05",
    action: "view an unpublished article in the editor",
    allowed: [...PUBLISHERS, "owner"],
    denial: "404",
    run: async (h, actor) => getArticleForEditor(h.ctx(), actor, await article(h, "draft")),
  },
  {
    perm: "PERM-06",
    action: "create an article",
    allowed: AUTHORS_OF_OWN.concat("reporter"),
    run: async (h, actor) => createArticle(h.ctx(), actor, await fullArticleInput(h, `perm-${next()}`)),
  },
  {
    perm: "PERM-07",
    action: "edit a draft",
    allowed: AUTHORS_OF_OWN,
    run: async (h, actor) => updateArticle(h.ctx(), actor, await article(h, "draft"), await fullArticleInput(h, `perm-${next()}`)),
  },
  { perm: "PERM-08", action: "withdraw an in-review article", allowed: AUTHORS_OF_OWN, run: async (h, actor) => withdrawToDraft(h.ctx(), actor, await article(h, "in_review")) },
  { perm: "PERM-09", action: "open a revision of a published article", allowed: AUTHORS_OF_OWN, run: async (h, actor) => createRevision(h.ctx(), actor, await article(h, "published")) },
  { perm: "PERM-10", action: "delete a draft", allowed: AUTHORS_OF_OWN, run: async (h, actor) => deleteArticle(h.ctx(), actor, await article(h, "draft")) },
  { perm: "PERM-11", action: "delete a published article", allowed: ACCOUNT_ADMINS, run: async (h, actor) => deleteArticle(h.ctx(), actor, await article(h, "published")) },
  {
    perm: "PERM-12",
    action: "restore from the holding table",
    allowed: ACCOUNT_ADMINS,
    run: async (h, actor) => {
      const id = await article(h, "draft");
      deleteArticle(h.ctx(), h.as(ACTORS.admin), id);
      return restoreArticle(h.ctx(), actor, id);
    },
  },
  { perm: "PERM-13", action: "submit for review", allowed: AUTHORS_OF_OWN, run: async (h, actor) => submitForReview(h.ctx(), actor, await article(h, "draft")) },
  { perm: "PERM-14", action: "approve", allowed: PUBLISHERS, run: async (h, actor) => approveArticle(h.ctx(), actor, await article(h, "in_review")) },
  { perm: "PERM-14", action: "reject", allowed: PUBLISHERS, run: async (h, actor) => rejectArticle(h.ctx(), actor, await article(h, "in_review"), "理由") },
  { perm: "PERM-15", action: "publish", allowed: PUBLISHERS, run: async (h, actor) => publishArticle(h.ctx(), actor, await article(h, "approved")) },
  { perm: "PERM-15", action: "schedule", allowed: PUBLISHERS, run: async (h, actor) => scheduleArticle(h.ctx(), actor, await article(h, "approved"), new Date(h.now.getTime() + 3600_000)) },
  { perm: "PERM-15", action: "unpublish", allowed: PUBLISHERS, run: async (h, actor) => unpublishArticle(h.ctx(), actor, await article(h, "published"), "理由") },
  { perm: "PERM-16", action: "set an unlock window", allowed: PUBLISHERS, run: async (h, actor) => setUnlockWindow(h.ctx(), actor, await article(h, "published"), { duration: "12h" }) },
  { perm: "PERM-17", action: "create a member account", allowed: ACCOUNT_ADMINS, run: async (h, actor) => createAccount(h.ctx(), actor, { email: `new-${next()}@test.local`, role: "member" }) },
  { perm: "PERM-17", action: "edit a member account", allowed: ACCOUNT_ADMINS, run: async (h, actor) => updateAccount(h.ctx(), actor, await freshMember(h), { displayName: "変更" }) },
  { perm: "PERM-17", action: "lock a member account", allowed: ACCOUNT_ADMINS, run: async (h, actor) => setAccountLocked(h.ctx(), actor, await freshMember(h), true) },
  { perm: "PERM-17", action: "delete a member account", allowed: ACCOUNT_ADMINS, run: async (h, actor) => deleteAccount(h.ctx(), actor, await freshMember(h)) },
  { perm: "PERM-18", action: "renew a plan", allowed: ACCOUNT_ADMINS, run: async (h, actor) => renewPlan(h.ctx(), actor, memberId(h, ACTORS.premium), { cycle: "monthly" }) },
  {
    perm: "PERM-18",
    action: "cancel a plan",
    allowed: ACCOUNT_ADMINS,
    run: async (h, actor) => {
      // Re-activate first so every cell cancels an active plan.
      renewPlan(h.ctx(), h.as(ACTORS.sysadmin), memberId(h, ACTORS.premium), { cycle: "monthly" });
      return cancelPlan(h.ctx(), actor, memberId(h, ACTORS.premium), { reason: "理由" });
    },
  },
  { perm: "PERM-19", action: "list accounts", allowed: ACCOUNT_ADMINS, run: async (h, actor) => listUsers(h.ctx(), actor) },
  { perm: "PERM-19", action: "view an admin account", allowed: ACCOUNT_ADMINS, run: async (h, actor) => getUserDetail(h.ctx(), actor, memberId(h, "admin2@test.local")) },
  { perm: "PERM-20", action: "lock an admin account", allowed: ["sysadmin"], run: async (h, actor) => setAccountLocked(h.ctx(), actor, memberId(h, "admin2@test.local"), false) },
  { perm: "PERM-21", action: "edit a system-admin account", allowed: ["sysadmin"], run: async (h, actor) => updateAccount(h.ctx(), actor, memberId(h, "sysadmin2@test.local"), { displayName: "変更" }) },
  {
    perm: "PERM-22",
    action: "change one's own role",
    // sysadmin1 may (sysadmin2 remains); it is restored afterwards.
    allowed: ["sysadmin"],
    run: async (h, actor) => {
      if (actor.kind !== "user") return changeRole(h.ctx(), actor, memberId(h, ACTORS.sysadmin), "admin");
      changeRole(h.ctx(), actor, actor.user.id, actor.user.role === "member" ? "reporter" : "member");
      if (actor.user.role === "system-admin") h.db.update(users).set({ role: "system-admin" }).where(eq(users.id, actor.user.id)).run();
    },
  },
  { perm: "PERM-23", action: "view the audit log", allowed: ACCOUNT_ADMINS, run: async (h, actor) => viewAuditLog(h.ctx(), actor, {}) },
];

const deniedCount = (h: Harness) =>
  h.db.select({ n: sql<number>`count(*)` }).from(auditLog).where(eq(auditLog.action, "auth.permission_denied")).get()!.n;

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h.close());

const actorFor = (name: ActorName): Actor => (ACTORS[name] ? h.as(ACTORS[name]) : h.anonymous);

describe.each(ROWS)("$perm $action", (row) => {
  it.each(ALL)("%s", async (name) => {
    const actor = actorFor(name);
    const before = deniedCount(h);
    let caught: unknown;
    try {
      await row.run(h, actor);
    } catch (error) {
      caught = error;
    }
    if (row.allowed.includes(name)) {
      expect(caught, `${name} should be allowed`).toBeUndefined();
      return;
    }
    if (row.denial === "404" && name !== "anonymous") {
      expect(caught).toMatchObject({ code: "not_found" });
      return;
    }
    expect(caught).toMatchObject({ code: name === "anonymous" ? (row.anonymousCode ?? "unauthenticated") : "forbidden" });
    expect(deniedCount(h), "refusal not audited").toBe(before + 1);
  });
});

describe("PERM-03 read a published article in full", () => {
  const FULL: ActorName[] = [...EDITORIAL, "premium"];
  it.each(ALL)("%s", async (name) => {
    const long = `<p>${"前半の文章。".repeat(200)}</p><p>${BODY_MARKER}</p>`;
    const id = await makeArticle(h, ACTORS.owner, `perm-read-${next()}`, "published", { body: long });
    const page = await getArticlePage(h.ctx(), actorFor(name), articleRow(h, id).slug);
    expect(page, "published article must render for everyone").not.toBeNull();
    expect(page!.html.includes(BODY_MARKER), `${name}: locked part ${FULL.includes(name) ? "missing" : "leaked"}`).toBe(FULL.includes(name));
  });
});
