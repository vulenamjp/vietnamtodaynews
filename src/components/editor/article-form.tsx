"use client";

import { useActionState, useRef, useState } from "react";
import { ImagePlus, Lock, X } from "lucide-react";

import { saveArticleAction } from "@/app/actions/articles";
import { RichTextEditor } from "@/components/editor/rich-text-editor";
import { uploadImageFile } from "@/components/editor/upload";
import { FormMessage, initialFormState, TextField } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";

export type ArticleFormValues = {
  title: string;
  slug: string;
  categoryId: string;
  topic: string;
  sapo: string;
  coverImageUrl: string;
  coverImageAlt: string;
  coverImageCaption: string;
  keywords: string;
  readingTimeMinutes: string;
  body: string;
};

/**
 * Metadata + body form for a new article, a draft, or the open revision of a
 * published article. There is deliberately no 会員限定 control (AC-20.05):
 * every article is restricted by default.
 */
export function ArticleForm({
  articleId,
  target = "article",
  initial,
  categories,
  topicChoices,
  slugLocked,
  fullSlug,
  publicId,
  canSubmit,
}: {
  articleId?: string;
  target?: "article" | "revision";
  /** `slug` here is the words part only. */
  initial: ArticleFormValues;
  categories: { id: string; name: string; slug: string }[];
  /** Visible sub-topics per category id (US-61). */
  topicChoices: Record<string, string[]>;
  slugLocked: boolean;
  /** The current full slug (shown when locked). */
  fullSlug?: string;
  /** The article's public id; unknown for a new article. */
  publicId?: string | null;
  canSubmit: boolean;
}) {
  const [state, action, pending] = useActionState(saveArticleAction, initialFormState);
  const values = { ...initial, ...(state.values as Partial<ArticleFormValues> | undefined) };
  const errors = state.fields ?? {};
  // Remount the body editor with the echoed HTML after a failed save so nothing typed is lost.
  const editorKey = state.values ? `echo-${state.message}` : "initial";
  const [categoryId, setCategoryId] = useState(values.categoryId);
  const categorySlug = categories.find((c) => c.id === categoryId)?.slug ?? null;

  return (
    <form action={action} className="flex flex-col gap-gutter-lg" noValidate>
      {articleId ? <input type="hidden" name="articleId" value={articleId} /> : null}
      <input type="hidden" name="target" value={target} />
      <FormMessage state={state} />

      <div className="grid gap-gutter-lg lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-gutter-md">
          <TextField name="title" label="タイトル" required defaultValue={values.title} error={errors.title} maxLength={200} />
          <div className="flex flex-col gap-gutter-xs">
            <Label id="body-label" className="font-label text-label-lg text-foreground">
              本文
            </Label>
            <RichTextEditor key={editorKey} name="body" initialHtml={values.body} invalid={Boolean(errors.body)} labelledBy="body-label" />
            {errors.body ? <p className="font-label text-label-md text-destructive">{errors.body}</p> : null}
          </div>
          <div className="flex flex-col gap-gutter-xs">
            <Label htmlFor="field-sapo" className="font-label text-label-lg text-foreground">
              リード文（サポ）
            </Label>
            <Textarea id="field-sapo" name="sapo" defaultValue={values.sapo} maxLength={500} className="min-h-20 rounded-sm bg-surface-lowest font-body text-body-md" />
          </div>
        </div>

        <aside className="flex flex-col gap-gutter-md">
          <SlugField initial={values.slug} locked={slugLocked} fullSlug={fullSlug} categorySlug={categorySlug} publicId={publicId ?? null} error={errors.slug} />
          <div className="flex flex-col gap-gutter-xs">
            <Label htmlFor="field-categoryId" className="font-label text-label-lg text-foreground">
              カテゴリ
            </Label>
            <NativeSelect
              id="field-categoryId"
              name="categoryId"
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
              aria-invalid={errors.categoryId ? true : undefined}
              className="w-full [&_select]:h-10 [&_select]:rounded-sm [&_select]:bg-surface-lowest"
            >
              <NativeSelectOption value="">選択してください</NativeSelectOption>
              {categories.map((c) => (
                <NativeSelectOption key={c.id} value={c.id}>
                  {c.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            {errors.categoryId ? <p className="font-label text-label-md text-destructive">{errors.categoryId}</p> : null}
          </div>
          <TopicField
            key={categoryId}
            categoryId={categoryId}
            choices={topicChoices[categoryId] ?? []}
            saved={{ categoryId: initial.categoryId, topic: initial.topic }}
            initial={categoryId === values.categoryId ? values.topic : ""}
            error={errors.topic}
          />
          <CoverImageField url={values.coverImageUrl} alt={values.coverImageAlt} caption={values.coverImageCaption} errors={errors} />
          <TextField name="keywords" label="キーワード" hint="カンマ区切りで入力" defaultValue={values.keywords} />
          <TextField
            name="readingTimeMinutes"
            label="読了目安（分）"
            type="number"
            min={1}
            max={240}
            hint="空欄の場合は本文の文字数から自動計算"
            defaultValue={values.readingTimeMinutes}
            error={errors.readingTimeMinutes}
          />
        </aside>
      </div>

      <div className="sticky bottom-0 z-10 -mx-page-margin flex flex-wrap items-center justify-end gap-gutter-sm border-t border-border bg-background/95 px-page-margin py-gutter-sm backdrop-blur">
        <Button type="submit" name="intent" value="save" variant="outline" disabled={pending} className="bg-surface-lowest text-primary">
          {pending ? "保存中…" : articleId ? "下書きを保存" : "下書きを作成"}
        </Button>
        {canSubmit ? (
          <Button type="submit" name="intent" value="submit" disabled={pending}>
            保存して審査に提出
          </Button>
        ) : null}
      </div>
    </form>
  );
}

/**
 * Sub-topic from the category's managed list (US-61, ASM-07). The value the
 * article already has stays selectable even if an admin hid it since.
 */
function TopicField({
  categoryId,
  choices,
  saved,
  initial,
  error,
}: {
  categoryId: string;
  choices: string[];
  saved: { categoryId: string; topic: string };
  initial: string;
  error?: string;
}) {
  const options = saved.topic && saved.categoryId === categoryId && !choices.includes(saved.topic) ? [...choices, saved.topic] : choices;
  const value = options.includes(initial) ? initial : "";
  return (
    <div className="flex flex-col gap-gutter-xs">
      <Label htmlFor="field-topic" className="font-label text-label-lg text-foreground">
        サブトピック
      </Label>
      <NativeSelect
        id="field-topic"
        name="topic"
        defaultValue={value}
        disabled={!categoryId || options.length === 0}
        aria-invalid={error ? true : undefined}
        aria-describedby="field-topic-hint"
        className="w-full [&_select]:h-10 [&_select]:rounded-sm [&_select]:bg-surface-lowest"
      >
        <NativeSelectOption value="">なし</NativeSelectOption>
        {options.map((name) => (
          <NativeSelectOption key={name} value={name}>
            {name}
            {choices.includes(name) ? "" : "（非表示）"}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <p id="field-topic-hint" className="font-body text-label-md text-on-surface-variant">
        {!categoryId ? "カテゴリを選ぶと選択できます。" : options.length === 0 ? "このカテゴリにはサブトピックがありません。" : "管理者が設定した一覧から選択します。"}
      </p>
      {error ? <p className="font-label text-label-md text-destructive">{error}</p> : null}
    </div>
  );
}

const WORDS_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * The words part of the URL. The system composes
 * `/articles/{category}-{words}-{id}` (decision 2026-11-30): the preview
 * follows the selected category, and the whole slug freezes at the first
 * publish (AC-21.15). The id suffix makes every URL unique.
 */
function SlugField({
  initial,
  locked,
  fullSlug,
  categorySlug,
  publicId,
  error,
}: {
  initial: string;
  locked: boolean;
  fullSlug?: string;
  categorySlug: string | null;
  publicId: string | null;
  error?: string;
}) {
  const [value, setValue] = useState(initial);

  if (locked) {
    return (
      <div className="flex flex-col gap-gutter-xs">
        <span className="font-label text-label-lg text-foreground">URL</span>
        <p className="flex items-center gap-gutter-xs break-all rounded-sm border border-border bg-surface-low px-gutter-md py-gutter-sm font-mono text-mono-md">
          <Lock className="size-4 shrink-0 text-on-surface-variant" aria-hidden="true" />
          /articles/{fullSlug}
        </p>
        <p className="font-body text-label-md text-on-surface-variant">初回公開後はURLを変更できません。</p>
      </div>
    );
  }

  const formatError = value && (!WORDS_RE.test(value) || value.length < 3 || value.length > 80) ? "半角英小文字・数字・ハイフンで3〜80文字にしてください。" : null;
  const preview = [categorySlug ?? "（カテゴリ）", value || "（タイトルから自動生成）", publicId ?? "（保存時に自動付与）"].join("-");

  return (
    <TextField
      name="slug"
      label="URL用の英字"
      value={value}
      autoComplete="off"
      spellCheck={false}
      placeholder="例：land-law-housing"
      hint={`/articles/${preview}`}
      error={formatError ?? error}
      onChange={(event) => setValue(event.target.value.toLowerCase())}
    />
  );
}
/** Cover image: upload (public CDN), alt text (required at submission), caption. */
function CoverImageField({ url, alt, caption, errors }: { url: string; alt: string; caption: string; errors: Record<string, string> }) {
  const [src, setSrc] = useState(url);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  return (
    <fieldset className="flex flex-col gap-gutter-sm rounded-sm border border-border p-gutter-sm">
      <legend className="px-1 font-label text-label-lg text-foreground">メイン画像</legend>
      <input type="hidden" name="coverImageUrl" value={src} />
      {src ? (
        <div className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element -- uploaded media, arbitrary size */}
          <img src={src} alt="" className="aspect-video w-full rounded-sm border border-border object-cover" />
          <Button type="button" size="icon" variant="outline" aria-label="画像を外す" onClick={() => setSrc("")} className="absolute top-1 right-1 size-7 bg-surface-lowest">
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>
      ) : null}
      <Button type="button" variant="outline" disabled={uploading} onClick={() => input.current?.click()} className="bg-surface-lowest">
        <ImagePlus className="size-4" aria-hidden="true" />
        {uploading ? "アップロード中…" : src ? "画像を差し替える" : "画像をアップロード"}
      </Button>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          setUploading(true);
          setUploadError(null);
          try {
            setSrc(await uploadImageFile(file));
          } catch (e) {
            setUploadError(e instanceof Error ? e.message : "アップロードに失敗しました。");
          } finally {
            setUploading(false);
          }
        }}
      />
      {uploadError || errors.coverImageUrl ? (
        <p role="alert" className="font-label text-label-md text-destructive">
          {uploadError ?? errors.coverImageUrl}
        </p>
      ) : null}
      <TextField id="field-coverImageAlt" name="coverImageAlt" label="代替テキスト（alt）" defaultValue={alt} error={errors.coverImageAlt} maxLength={300} />
      <TextField id="field-coverImageCaption" name="coverImageCaption" label="キャプション" defaultValue={caption} maxLength={300} />
    </fieldset>
  );
}
