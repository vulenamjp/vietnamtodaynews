/**
 * Facts the legal pages need (利用規約・個人情報保護方針・特定商取引法に基づく表記・媒体概要).
 *
 * EDIT THIS FILE before launch. Every value still written with `fill(…)`
 * shows on the pages as a highlighted ［要記入：…］ marker, keeps the pages
 * out of search engines, and is reported as a blocker by `npm run check:prod`.
 * Replace `fill("…")` with the real text — do not just delete the marker.
 */

export const FILL_MARK = "要記入";
export const CONFIRM_MARK = "要確認";
/** A fact that must be supplied by the operator. */
export const fill = (what: string) => `［${FILL_MARK}：${what}］`;
/** A sentence describing current system behaviour that needs a policy / legal decision. */
export const confirm = (what: string) => `［${CONFIRM_MARK}：${what}］`;

/**
 * Version of 利用規約 + 個人情報保護方針 that new members agree to. Stored on
 * the account at registration (users.terms_version). Change it whenever
 * either text changes in substance, e.g. to the effective date "2027-01-01".
 */
export const TERMS_VERSION = "draft-2026-12-01";

/**
 * What changed in TERMS_VERSION, shown on the re-consent screen
 * (/terms/accept) to members who agreed to an older version. Update it
 * together with TERMS_VERSION; leave it empty for a first version.
 */
export const TERMS_CHANGES: string[] = [];

export const company = {
  /** 販売事業者（法人名） */
  legalName: fill("販売事業者の正式名称（法人名）"),
  /** 運営統括責任者 */
  representative: fill("運営統括責任者の氏名"),
  postalAddress: fill("所在地（郵便番号・住所）"),
  phone: fill("電話番号（受付時間を含む）"),
  /** Contact address shown on the legal pages (may differ from SUPPORT_EMAIL). */
  contactEmail: fill("問い合わせ用メールアドレス"),
  /** 媒体概要 */
  established: fill("創刊・サービス開始年月"),
  bureaus: fill("取材拠点（例：ハノイ支局、ホーチミン支局、東京編集部）"),
  editorInChief: fill("編集長の氏名"),
  /** 個人情報保護方針: 個人情報取扱責任者 */
  privacyOfficer: fill("個人情報取扱責任者（役職・氏名）"),
  /** Hosting / mail / CDN providers that receive personal data (D-P1, D-P3). */
  processors: fill("委託先（ホスティング、メール配信、CDN 事業者名） — D-P1・D-P3 の決定後に記入"),
  /** 準拠法・管轄裁判所 */
  court: fill("合意管轄裁判所（例：東京地方裁判所）"),
  /** Date the current versions take effect. */
  effectiveDate: fill("施行日（例：2027年1月1日）"),
};

/** Policy points that follow how the system works today but need a business / legal decision. */
export const policy = {
  refund: confirm("返金方針。現状のシステムは返金処理を持たず、期間途中の解約・退会でも残り期間の料金は返金されない前提です"),
  bankFee: fill("振込手数料の負担者（例：お客様のご負担となります）"),
  paymentDeadline: fill("お支払い期限（例：お申し込みから7日以内）"),
  withdrawal: `プランの有効化前であれば、マイページまたはお申し込み完了画面の「お申し込みを取り消す」からいつでも取り消せます（手数料はかかりません）。すでにお振込済みの場合は、取り消さずにお問い合わせ窓口までご連絡ください。${confirm("お振込後・有効化前に取り消された場合の返金方法（返金の有無、振込手数料の負担）")}`,
  minimumAge: confirm("未成年の利用条件（例：未成年者は法定代理人の同意を得て利用）"),
  retention: fill("退会後・解約後の個人情報の保存期間"),
};
