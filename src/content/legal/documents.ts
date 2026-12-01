import { plans, siteName } from "@/lib/news-data";
import { formatYen, planPrice, type RequestCycle } from "@/lib/plan-pricing";

import { company, confirm, policy } from "./company";

/**
 * DRAFT legal texts. Written from how the service works today (manual bank
 * transfer, admin activation, no auto-renewal, comments, digest, audit log),
 * NOT reviewed by a lawyer. Company facts come from ./company.ts.
 */

export type LegalBlock = string | { list: string[] } | { table: [string, string][] };
export type LegalSection = { heading: string; blocks: LegalBlock[] };
export type LegalDocument = { slug: string; title: string; description: string; intro?: string; sections: LegalSection[] };

const standard = plans.find((p) => p.id === "standard")!;
const monthly = `月額プラン：${planPrice("monthly").line}`;
const annual = `年額プラン：${planPrice("yearly").line}`;

/** Sales terms shown both on the 特商法 page and on the final confirmation screen. */
export const ORDER = {
  payment: "銀行振込",
  delivery: "お振込の確認後、1〜2営業日以内にプランを有効化し、有効化した時点からご利用いただけます。",
  renewal: "自動更新はありません。期間満了後も継続する場合は、更新のお申し込みが必要です。",
  cancellation: `デジタルコンテンツの性質上、提供開始後の返品はお受けできません。${policy.refund}`,
};

/**
 * The items 特定商取引法 第12条の6 requires on the final confirmation screen
 * of an online order (分量・対価・支払時期と方法・提供時期・申込みの撤回と解除),
 * plus renewal terms because this is a time-limited subscription.
 */
export function orderConfirmationRows(cycle: RequestCycle): [string, string][] {
  const price = planPrice(cycle);
  return [
    ["お申し込み内容", `${price.planName}（${price.cycleLabel}）`],
    ["契約期間（分量）", `${price.period}（プランの有効化日から）`],
    ["お支払い金額", `${formatYen(price.totalYen)}（税込）`],
    ["その他の費用", `銀行振込手数料：${policy.bankFee}`],
    ["お支払い方法", ORDER.payment],
    ["お支払い時期", policy.paymentDeadline],
    ["ご利用開始時期", ORDER.delivery],
    ["自動更新", ORDER.renewal],
    ["申込みの撤回", policy.withdrawal],
    ["解約・返金", ORDER.cancellation],
  ];
}

export const terms: LegalDocument = {
  slug: "terms",
  title: "利用規約",
  description: `${siteName}の利用規約`,
  intro: `この利用規約（以下「本規約」）は、${company.legalName}（以下「当社」）が提供するニュースサービス「${siteName}」（以下「本サービス」）の利用条件を定めるものです。利用者は、本規約に同意したうえで本サービスを利用するものとします。`,
  sections: [
    {
      heading: "第1条（適用）",
      blocks: ["本規約は、本サービスの利用に関する当社と利用者との間の一切の関係に適用されます。当社が本サービス上で別途定めるルールは、本規約の一部を構成します。"],
    },
    {
      heading: "第2条（会員登録）",
      blocks: [
        "利用者は、当社所定の方法でメールアドレス等を登録し、メールアドレスの確認を完了することで会員となります。",
        "会員は、登録情報を正確かつ最新に保ち、パスワードを自己の責任で管理するものとします。第三者による利用について、当社に故意または重大な過失がある場合を除き、当社は責任を負いません。",
        policy.minimumAge,
      ],
    },
    {
      heading: "第3条（有料プラン）",
      blocks: [
        `有料プラン「${standard.name}」の料金は次のとおりです。`,
        { list: [monthly, annual] },
        `お支払いは銀行振込に限ります。お申し込み後、当社からお振込先をメールでご案内し、当社がお振込を確認したのちにプランを有効化します。有効化日からプラン期間が始まります。お支払い期限：${policy.paymentDeadline}`,
        "プランは自動更新されません。継続をご希望の場合は、期間満了前に更新をお申し込みください。期間満了日の7日前を目安に、サイト上およびメールでお知らせします。",
        "プラン期間が終了した後も、期間中（終了日まで）に公開された記事は引き続き全文をお読みいただけます。終了日より後に公開された記事は、プレビューのみの表示となります。",
      ],
    },
    {
      heading: "第4条（解約・返金）",
      blocks: [
        "有料プランの解約をご希望の場合は、お問い合わせ窓口までご連絡ください。",
        policy.refund,
        "会員が自ら退会した場合、残りのプラン期間は失効します。",
      ],
    },
    {
      // US-71. The numbers live in the configuration and are announced on the site, not fixed here.
      heading: "第4条の2（ポイント）",
      blocks: [
        "当社は、当社が定める条件（新規登録特典など）を満たした会員に、本サービスで利用できるポイント（以下「ポイント」）を無償で付与します。付与の条件および数は本サービス上で告知し、当社はこれをいつでも変更または終了できます。",
        "新規登録特典のポイントは、特典の提供期間中に会員登録し、かつ提供期間中にメールアドレスの確認を完了した会員に、確認が完了した時点で付与します。付与は同一のメールアドレスにつき1回限りとします。",
        "会員は、本サービス上で定める数のポイントと引き換えに、有料プランを1か月分ご利用いただけます。交換したプランは交換と同時に有効となり、ご利用中のプランがある場合はその期間に続けて延長されます。",
        "ポイントは、現金その他の財産と交換すること、払い戻すこと、第三者に譲渡または貸与することはできません。交換に使用したポイントは戻りません。",
        "ポイントに有効期限はありません。ただし、退会または登録抹消により、保有するポイントはすべて失効します。",
        "不正な方法により取得されたポイントは、当社が取り消すことがあります。",
      ],
    },
    {
      heading: "第5条（コメント）",
      blocks: [
        "有料プランが有効な会員は、記事にコメントを投稿できます。コメントは表示名とともに、記事を全文で読める他の利用者に表示されます。",
        "当社は、第6条に該当するおそれがあるコメント、または通報を受けたコメントを、事前の通知なく非表示または削除することがあります。記事ごとにコメントの受付を終了することがあります。",
        "コメントの著作権は投稿者に帰属します。投稿者は、当社が本サービスの提供・運営に必要な範囲で当該コメントを無償で利用（表示、保存、複製）することを許諾するものとします。",
      ],
    },
    {
      heading: "第6条（禁止事項）",
      blocks: [
        "利用者は、次の行為をしてはなりません。",
        {
          list: [
            "法令または公序良俗に違反する行為",
            "他人を誹謗中傷し、名誉・信用・プライバシーを侵害する行為",
            "スパム、宣伝、営利目的の勧誘を行う行為",
            "有料記事の本文を、当社の許諾なく複製・転載・公衆送信する行為（私的使用の範囲を超える利用）",
            "アカウントを第三者と共有し、または第三者に利用させる行為",
            "本サービスのサーバー・ネットワークに過度の負荷をかける行為、自動的な手段による大量アクセス・収集（当社が公開する API の利用条件の範囲内を除く）",
            "その他、当社が不適切と判断する行為",
          ],
        },
      ],
    },
    {
      heading: "第7条（知的財産権）",
      blocks: ["本サービスに掲載される記事、写真、図表その他のコンテンツの著作権その他の権利は、当社または正当な権利者に帰属します。"],
    },
    {
      heading: "第8条（利用停止・登録抹消）",
      blocks: ["当社は、利用者が本規約に違反した場合、事前の通知なくアカウントの利用停止または登録の抹消を行うことがあります。"],
    },
    {
      heading: "第9条（サービスの変更・中断）",
      blocks: ["当社は、システムの保守、障害、その他やむを得ない事由により、本サービスの全部または一部を変更・中断・終了することがあります。"],
    },
    {
      heading: "第10条（免責）",
      blocks: [
        "本サービスに掲載する情報（マーケット指標を含む）は情報提供を目的とするものであり、投資その他の判断の根拠として利用者が行った行為の結果について、当社は責任を負いません。",
        "当社の責任は、当社に故意または重大な過失がある場合を除き、利用者が当社に支払った直近1か月分の利用料金を上限とします。",
        confirm("免責・責任制限の範囲（消費者契約法との整合）"),
      ],
    },
    {
      heading: "第11条（規約の変更）",
      blocks: ["当社は、必要に応じて本規約を変更できます。変更する場合は、変更内容と効力発生日を本サービス上で事前に告知します。"],
    },
    {
      heading: "第12条（準拠法・管轄）",
      blocks: [`本規約は日本法に準拠します。本サービスに関して紛争が生じた場合は、${company.court}を第一審の専属的合意管轄裁判所とします。`],
    },
    { heading: "附則", blocks: [`${company.effectiveDate} 施行`] },
  ],
};

export const privacy: LegalDocument = {
  slug: "privacy",
  title: "個人情報保護方針",
  description: `${siteName}における個人情報の取扱い`,
  intro: `${company.legalName}（以下「当社」）は、「${siteName}」（以下「本サービス」）における利用者の個人情報を、個人情報の保護に関する法律その他の関係法令に従い、以下のとおり取り扱います。`,
  sections: [
    {
      heading: "1. 取得する情報",
      blocks: [
        {
          list: [
            "登録情報：メールアドレス、表示名（任意）、パスワード（ハッシュ化して保存し、当社も元のパスワードを知ることはできません）",
            "プランに関する情報：お申し込み内容、プラン期間、お振込の確認に関する記録",
            "利用情報：保存した記事、投稿したコメント、ニュースレターの配信設定、ポイントの残高と増減の履歴",
            "アクセス情報：IP アドレス、ブラウザの種類（ユーザーエージェント）、ログイン日時、操作の記録",
          ],
        },
      ],
    },
    {
      heading: "2. 利用目的",
      blocks: [
        {
          list: [
            "本サービスの提供、本人確認、ログイン状態の維持",
            "有料プランのお申し込み受付、有効化、期間満了のお知らせ",
            "確認メール、パスワード再設定、メールアドレス変更のお知らせ等、サービス運営上必要なご連絡",
            "ニュースレター（ご希望の方のみ）の配信",
            "不正アクセス・不正利用の防止、セキュリティの確保",
            "記事の閲覧数の集計（ランキング表示）",
            "お問い合わせへの対応",
          ],
        },
      ],
    },
    {
      heading: "3. Cookie 等の利用",
      blocks: [
        "本サービスは、ログイン状態を維持するために Cookie（vtn_session）を使用します。この Cookie はログインのためだけに使用し、広告や外部の解析サービスには使用しません。",
        "閲覧数の集計では、IP アドレスとユーザーエージェントから算出した、元の値に戻せない識別子を使用し、IP アドレスそのものは保存しません。",
      ],
    },
    {
      heading: "4. 第三者提供",
      blocks: ["当社は、法令に基づく場合を除き、ご本人の同意なく個人情報を第三者に提供しません。"],
    },
    {
      heading: "5. 業務委託",
      blocks: [`当社は、利用目的の達成に必要な範囲で、個人情報の取扱いを外部に委託することがあります。委託先：${company.processors}`, confirm("委託先が国外にある場合の外国にある第三者への提供に関する記載")],
    },
    {
      heading: "6. 公開される情報",
      blocks: ["コメントを投稿した場合、コメント本文と表示名（未設定の場合は「読者」）が、記事を全文で読める他の利用者に表示されます。メールアドレスは表示されません。"],
    },
    {
      heading: "7. 安全管理措置",
      blocks: ["当社は、個人情報への不正アクセス、漏えい、滅失、毀損を防止するため、アクセス権限の管理、通信の暗号化、操作記録の保存等の安全管理措置を講じます。"],
    },
    {
      heading: "8. 保存期間と退会",
      blocks: [
        "会員はアカウント設定から退会できます。退会すると、ログインできなくなり、ニュースレターの配信も停止します。",
        `保存期間：${policy.retention}`,
        "不正利用の調査のため、操作記録（監査ログ）は退会後も保存されます。",
        "新規登録特典のポイントを同じメールアドレスに重ねて付与しないため、特典を付与したメールアドレスを元に戻せない値（ハッシュ値）に変換して、退会後も保存します。",
      ],
    },
    {
      heading: "9. 開示・訂正・利用停止等の請求",
      blocks: [
        "メールアドレスと表示名は、アカウント設定からいつでも変更できます。",
        `その他、保有個人データの開示、訂正、利用停止等のご請求は、下記窓口までご連絡ください。ご本人であることを確認したうえで、法令に従い対応します。`,
      ],
    },
    {
      heading: "10. お問い合わせ窓口",
      blocks: [
        {
          table: [
            ["事業者", company.legalName],
            ["所在地", company.postalAddress],
            ["代表者", company.representative],
            ["個人情報取扱責任者", company.privacyOfficer],
            ["連絡先", company.contactEmail],
          ],
        },
      ],
    },
    { heading: "附則", blocks: [`${company.effectiveDate} 制定`] },
  ],
};

export const tokushoho: LegalDocument = {
  slug: "tokushoho",
  title: "特定商取引法に基づく表記",
  description: `${siteName} 電子版の販売条件`,
  sections: [
    {
      heading: "販売条件",
      blocks: [
        {
          table: [
            ["販売事業者", company.legalName],
            ["運営統括責任者", company.representative],
            ["所在地", company.postalAddress],
            ["電話番号", company.phone],
            ["メールアドレス", company.contactEmail],
            ["販売価格", `${monthly}\n${annual}`],
            ["商品代金以外の必要料金", `銀行振込手数料：${policy.bankFee}。インターネット接続に必要な通信料はお客様のご負担となります。`],
            ["お支払い方法", ORDER.payment],
            ["お支払い時期", policy.paymentDeadline],
            ["サービスの提供時期", ORDER.delivery],
            ["契約期間・更新", `1か月または1年。${ORDER.renewal}`],
            ["申込みの撤回", policy.withdrawal],
            ["解約・返品", ORDER.cancellation],
            ["動作環境", "最新版の主要ブラウザ（Google Chrome、Safari、Microsoft Edge、Firefox）"],
          ],
        },
      ],
    },
  ],
};

export const about: LegalDocument = {
  slug: "about",
  title: "媒体概要",
  description: `${siteName}について`,
  intro: "ベトナムの経済・産業・金融・政策のニュースを、日本語でお届けするニュースメディアです。",
  sections: [
    {
      heading: "概要",
      blocks: [
        {
          table: [
            ["媒体名", siteName],
            ["発行", company.legalName],
            ["創刊", company.established],
            ["編集長", company.editorInChief],
            ["取材拠点", company.bureaus],
            ["お問い合わせ", company.contactEmail],
          ],
        },
      ],
    },
    {
      heading: "ご購読",
      blocks: [`有料記事は「${standard.name}」でお読みいただけます。料金・お申し込み方法は購読ページをご覧ください。`],
    },
  ],
};

export const legalDocuments = { terms, privacy, tokushoho, about } as const;
