import "./load-env";

import { getConfig } from "@/server/config";
import { sendViaBrevo } from "@/server/mail/brevo";
import { UNDELIVERABLE_DOMAIN } from "@/server/mail/delivery";

/**
 * `npm run check:mail -- you@example.jp` — sends one test mail straight through
 * Brevo with the configured key and sender (D-P3), bypassing the queue, and
 * prints Brevo's answer. Check the inbox (and the spam folder) afterwards.
 */
async function main() {
  const to = process.argv[2];
  const config = getConfig();
  if (config.mail.driver !== "brevo") {
    console.error("MAIL_DRIVER is not brevo; set MAIL_DRIVER=brevo, BREVO_API_KEY and MAIL_FROM_ADDRESS first.");
    process.exitCode = 1;
    return;
  }
  if (!to || !to.includes("@") || UNDELIVERABLE_DOMAIN.test(to.split("@")[1])) {
    console.error("usage: npm run check:mail -- <a real address you can read>");
    process.exitCode = 1;
    return;
  }
  const sentAt = new Date().toISOString();
  const result = await sendViaBrevo(
    {
      to,
      subject: "【Vietnam Today News】送信テスト",
      text: `これは Vietnam Today News からの送信テストです。\n送信日時：${sentAt}\n送信元：${config.mail.fromName} <${config.mail.fromAddress}>\n返信先：${config.supportEmail}\n\nリンクの表示確認：${config.appBaseUrl}/`,
    },
    {
      apiKey: config.mail.brevoApiKey!,
      baseUrl: config.mail.brevoApiBaseUrl,
      from: { email: config.mail.fromAddress!, name: config.mail.fromName },
      replyTo: config.supportEmail,
    }
  );
  if (result.kind === "sent") {
    console.log(`PASS  Brevo accepted the mail (messageId ${result.messageId ?? "—"}). Check the inbox of ${to}, including the spam folder.`);
    process.exitCode = 0;
  } else {
    console.log(`FAIL  ${result.kind}: ${result.error}`);
    if (result.kind === "auth") console.log("      Check BREVO_API_KEY, and in Brevo whether this server's IP must be added under Security → Authorised IPs.");
    if (result.kind === "rejected") console.log("      Check that MAIL_FROM_ADDRESS is a sender on the domain authenticated in Brevo.");
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 2;
});
