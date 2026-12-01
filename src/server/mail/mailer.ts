import "server-only";

import { desc } from "drizzle-orm";

import { getConfig } from "@/server/config";
import type { Db } from "@/server/db/client";
import { emailOutbox, type mailCategories } from "@/server/db/schema";

export type MailCategory = (typeof mailCategories)[number];

export type OutgoingMail = {
  to: string;
  subject: string;
  text: string;
  headers?: Record<string, string>;
  /** Delivery priority: transactional (default) > notification > digest. */
  category?: MailCategory;
};

/** Transport-agnostic mail sender. */
export interface Mailer {
  send(mail: OutgoingMail): void | Promise<void>;
}

/**
 * Stores every mail in `email_outbox`. With `deliver: false` (development,
 * tests) rows are "dev": they are only read at /dev/mailbox and in tests
 * ("test mailbox" in the stories). With `deliver: true` (MAIL_DRIVER=brevo)
 * rows are "pending" and the mail-delivery job sends them (D-P3).
 */
export class OutboxMailer implements Mailer {
  constructor(
    private readonly db: Db,
    private readonly now: () => Date = () => new Date(),
    private readonly options: { deliver?: boolean } = {}
  ) {}

  send(mail: OutgoingMail) {
    const { headers, category, ...rest } = mail;
    this.db
      .insert(emailOutbox)
      .values({
        ...rest,
        headers: headers ? JSON.stringify(headers) : null,
        category: category ?? "transactional",
        status: this.options.deliver ? "pending" : "dev",
        createdAt: this.now(),
      })
      .run();
  }
}

/** The mailer for the configured driver. */
export function createMailer(db: Db, now: () => Date = () => new Date()): OutboxMailer {
  return new OutboxMailer(db, now, { deliver: getConfig().mail.driver === "brevo" });
}

export function listOutbox(db: Db, limit = 100) {
  return db.select().from(emailOutbox).orderBy(desc(emailOutbox.id)).limit(limit).all();
}
