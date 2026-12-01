import "server-only";

import { eq } from "drizzle-orm";

import { TERMS_VERSION } from "@/content/legal/company";
import { recordAudit } from "@/server/audit/audit-log";
import { requireUser, toAuditActor, type Actor } from "@/server/auth/actor";
import type { ServiceContext } from "@/server/context";
import { users, type User } from "@/server/db/schema";
import { AppError } from "@/server/errors";

/**
 * Re-consent to 利用規約 + 個人情報保護方針 when TERMS_VERSION changes.
 *
 * Applies to members only: their contract is the reader terms. Editorial
 * staff work under their employment terms and are never asked. A member
 * with no recorded consent (account from before the checkbox, or created by
 * an admin) is asked too, which records their first consent.
 */
export function needsTermsConsent(user: Pick<User, "role" | "termsVersion" | "deletedAt">): boolean {
  return user.role === "member" && !user.deletedAt && user.termsVersion !== TERMS_VERSION;
}

/** Thrown by member actions that start a new contract while consent is outdated. */
export function assertCurrentTerms(user: Pick<User, "role" | "termsVersion" | "deletedAt">) {
  if (needsTermsConsent(user)) {
    throw new AppError("validation", "利用規約・個人情報保護方針が改定されました。続行する前に、改定後の内容への同意をお願いします。", "terms_outdated");
  }
}

/** Records consent to the current version; a repeat call is a no-op (no second audit entry). */
export function acceptCurrentTerms(ctx: ServiceContext, actor: Actor, accepted: boolean): void {
  const self = requireUser(ctx, actor, "account.terms_accept", { type: "user" }, { allowPasswordChangeRequired: true });
  if (accepted !== true) {
    throw new AppError("validation", "入力内容を確認してください。", "terms_not_accepted", { acceptTerms: "同意いただける場合はチェックを入れてください。" });
  }
  if (self.user.termsVersion === TERMS_VERSION) return;
  ctx.db.transaction((tx) => {
    tx.update(users).set({ termsVersion: TERMS_VERSION, termsAcceptedAt: ctx.now, updatedAt: ctx.now }).where(eq(users.id, self.user.id)).run();
    recordAudit(tx, {
      actor: toAuditActor(self),
      action: "account.terms_accepted",
      target: { type: "user", id: self.user.id, label: self.user.email },
      result: "success",
      note: `${self.user.termsVersion ?? "none"} → ${TERMS_VERSION}`,
      ip: ctx.ip,
      at: ctx.now,
    });
  });
}
