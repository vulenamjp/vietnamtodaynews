import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { SiteFrame } from "@/components/layout/site-frame";
import { getConfig } from "@/server/config";
import { getDb } from "@/server/db/client";
import { listOutbox } from "@/server/mail/mailer";

export const metadata: Metadata = { title: "開発用メールボックス", robots: { index: false } };

const dateTime = new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", dateStyle: "short", timeStyle: "medium" });

/** Development "test mailbox": shows mail the app would have sent. Not available in production. */
export default async function DevMailboxPage() {
  await connection(); // always read the outbox at request time, never at build time
  if (getConfig().env === "production") notFound();
  const mails = listOutbox(getDb(), 50);

  return (
    <SiteFrame ticker={null} footer="none">
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-gutter-md px-page-margin py-gutter-lg">
        <h1 className="font-headline text-headline-md">開発用メールボックス</h1>
        <p className="font-body text-body-md text-on-surface-variant">
          送信されるはずのメール（最新50件）。本番環境では表示されません。
        </p>
        {mails.length === 0 ? <p className="font-body text-body-md">メールはまだありません。</p> : null}
        {mails.map((mail) => (
          <article key={mail.id} className="flex flex-col gap-gutter-xs rounded-sm border border-border bg-card p-gutter-md">
            <div className="flex flex-wrap justify-between gap-gutter-sm font-label text-label-md text-on-surface-variant">
              <span>宛先：{mail.to}</span>
              <span className="font-mono">{dateTime.format(mail.createdAt)}</span>
            </div>
            <h2 className="font-title text-title-md">{mail.subject}</h2>
            <pre className="whitespace-pre-wrap break-all font-body text-body-md">{autoLink(mail.text)}</pre>
          </article>
        ))}
      </main>
    </SiteFrame>
  );
}

function autoLink(text: string) {
  return text.split(/(https?:\/\/\S+)/g).map((part, index) =>
    part.startsWith("http") ? (
      <a key={index} href={part} className="text-primary underline">
        {part}
      </a>
    ) : (
      part
    )
  );
}
