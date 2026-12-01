import "server-only";

import type { OutgoingMail } from "@/server/mail/mailer";

const signature = "\n\n――――――――\nVietnam Today 電子版\nこのメールは送信専用です。";

export const mailTemplates = {
  verifyEmail: (to: string, link: string, hours: number): OutgoingMail => ({
    to,
    subject: "【Vietnam Today】メールアドレスの確認",
    text: `Vietnam Today 電子版へのご登録ありがとうございます。\n\n以下のリンクからメールアドレスの確認を完了してください（有効期限：${hours}時間）。\n${link}\n\nお心当たりのない場合は、このメールを破棄してください。${signature}`,
  }),

  duplicateRegistration: (to: string, loginLink: string, resetLink: string): OutgoingMail => ({
    to,
    subject: "【Vietnam Today】会員登録のお申し込みについて",
    text: `このメールアドレスで新規登録のお申し込みがありましたが、すでにアカウントが登録されています。\n\nログインはこちら：\n${loginLink}\n\nパスワードをお忘れの場合はこちら：\n${resetLink}\n\nお心当たりのない場合は、このメールを破棄してください。アカウントに変更は加えられていません。${signature}`,
  }),

  resetPassword: (to: string, link: string, minutes: number): OutgoingMail => ({
    to,
    subject: "【Vietnam Today】パスワード再設定のご案内",
    text: `パスワード再設定のリクエストを受け付けました。\n\n以下のリンクから新しいパスワードを設定してください（有効期限：${minutes}分、1回のみ使用可能）。\n${link}\n\nお心当たりのない場合は、このメールを破棄してください。パスワードは変更されません。${signature}`,
  }),

  planReminder: (to: string, expiresOn: string, daysLeft: number, link: string): OutgoingMail => ({
    to,
    subject: "【Vietnam Today】プランの有効期限が近づいています",
    text: `ご利用中の電子版スタンダードは ${expiresOn} に有効期限を迎えます（残り${daysLeft}日）。\n\n継続してご利用いただく場合は、プランの更新をお手続きください。\nプランの状況：\n${link}${signature}`,
  }),

  planExpired: (to: string, expiresOn: string, link: string): OutgoingMail => ({
    to,
    subject: "【Vietnam Today】プランの有効期限が終了しました",
    text: `ご利用の電子版スタンダードは ${expiresOn} で有効期限が終了しました。\n\n${expiresOn}までに公開された記事は、引き続き全文でお読みいただけます。それ以降の記事を全文でお読みいただくには、プランを更新してください。\n${link}${signature}`,
  }),

  changeEmailConfirm: (to: string, link: string, hours: number): OutgoingMail => ({
    to,
    subject: "【Vietnam Today】メールアドレス変更の確認",
    text: `メールアドレスの変更を受け付けました。\n\n以下のリンクから変更を完了してください（有効期限：${hours}時間、1回のみ使用可能）。\n${link}\n\nお心当たりのない場合は、このメールを破棄してください。${signature}`,
  }),

  emailChangedNotice: (to: string, newEmailMasked: string, support: string): OutgoingMail => ({
    to,
    subject: "【Vietnam Today】メールアドレスが変更されました",
    text: `お客様のアカウントのメールアドレスが ${newEmailMasked} に変更されました。\n\nお心当たりのない場合は、至急サポートまでご連絡ください：${support}${signature}`,
  }),

  accountDeleted: (to: string): OutgoingMail => ({
    to,
    subject: "【Vietnam Today】退会手続きが完了しました",
    text: `Vietnam Today 電子版の退会手続きが完了しました。これまでのご利用ありがとうございました。${signature}`,
  }),

  accountCreated: (to: string, link: string, hours: number): OutgoingMail => ({
    to,
    subject: "【Vietnam Today】アカウントが作成されました",
    text: `管理者があなたのアカウントを作成しました。\n\n以下のリンクからパスワードを設定してください（有効期限：${hours}時間、1回のみ使用可能）。\n${link}${signature}`,
  }),
};
