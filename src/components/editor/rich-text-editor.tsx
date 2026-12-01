"use client";

import { useId, useState } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import {
  Bold,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Undo2,
} from "lucide-react";

import { uploadImageFile } from "@/components/editor/upload";
import { cn } from "@/lib/utils";

/**
 * Article body editor (Tiptap). Produces plain semantic HTML within the
 * server's sanitizer allowlist; the server sanitizes again on save (US-51).
 */
export function RichTextEditor({ name, initialHtml, invalid, labelledBy }: { name: string; initialHtml: string; invalid?: boolean; labelledBy?: string }) {
  const [html, setHtml] = useState(initialHtml);
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
        code: false,
        codeBlock: false,
        link: { openOnClick: false, autolink: true, HTMLAttributes: { rel: null, target: null } },
      }),
      Image.configure({ inline: false }),
    ],
    content: initialHtml,
    editorProps: {
      attributes: {
        class: "article-prose min-h-80 px-gutter-md py-gutter-sm font-body text-body-lg text-foreground outline-none",
        ...(labelledBy ? { "aria-labelledby": labelledBy } : {}),
        "aria-multiline": "true",
        role: "textbox",
      },
    },
    onUpdate: ({ editor }) => setHtml(editor.isEmpty ? "" : editor.getHTML()),
  });

  return (
    <div className={cn("overflow-hidden rounded-sm border bg-surface-lowest", invalid ? "border-destructive" : "border-border")}>
      <input type="hidden" name={name} value={html} />
      {editor ? <Toolbar editor={editor} /> : null}
      <EditorContent editor={editor} />
    </div>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const fileInputId = useId();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      h2: e.isActive("heading", { level: 2 }),
      h3: e.isActive("heading", { level: 3 }),
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      quote: e.isActive("blockquote"),
      link: e.isActive("link"),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });

  const chain = () => editor.chain().focus();
  const setLink = () => {
    const previous = editor.getAttributes("link").href as string | undefined;
    const url = window.prompt("リンク先のURL（空欄でリンク解除）", previous ?? "https://");
    if (url === null) return;
    if (!url.trim()) chain().extendMarkRange("link").unsetLink().run();
    else if (/^(https?:|mailto:)/i.test(url.trim())) chain().extendMarkRange("link").setLink({ href: url.trim() }).run();
    else setError("リンクは http(s):// または mailto: で始まるURLを指定してください。");
  };
  const insertImage = async (file: File) => {
    setError(null);
    setUploading(true);
    try {
      const src = await uploadImageFile(file);
      const alt = window.prompt("画像の説明（代替テキスト）", "") ?? "";
      chain().setImage({ src, alt }).run();
    } catch (e) {
      setError(e instanceof Error ? e.message : "アップロードに失敗しました。");
    } finally {
      setUploading(false);
    }
  };

  const buttons: { label: string; icon: typeof Bold; active?: boolean; disabled?: boolean; run: () => void }[] = [
    { label: "見出し2", icon: Heading2, active: state.h2, run: () => chain().toggleHeading({ level: 2 }).run() },
    { label: "見出し3", icon: Heading3, active: state.h3, run: () => chain().toggleHeading({ level: 3 }).run() },
    { label: "太字", icon: Bold, active: state.bold, run: () => chain().toggleBold().run() },
    { label: "斜体", icon: Italic, active: state.italic, run: () => chain().toggleItalic().run() },
    { label: "箇条書き", icon: List, active: state.bullet, run: () => chain().toggleBulletList().run() },
    { label: "番号付きリスト", icon: ListOrdered, active: state.ordered, run: () => chain().toggleOrderedList().run() },
    { label: "引用", icon: Quote, active: state.quote, run: () => chain().toggleBlockquote().run() },
    { label: "区切り線", icon: Minus, run: () => chain().setHorizontalRule().run() },
    { label: "リンク", icon: Link2, active: state.link, run: setLink },
    { label: "元に戻す", icon: Undo2, disabled: !state.canUndo, run: () => chain().undo().run() },
    { label: "やり直す", icon: Redo2, disabled: !state.canRedo, run: () => chain().redo().run() },
  ];

  return (
    <div className="border-b border-border bg-surface-low">
      <div role="toolbar" aria-label="本文の書式" className="flex flex-wrap gap-0.5 p-1">
        {buttons.map(({ label, icon: Icon, active, disabled, run }) => (
          <button
            key={label}
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={active ?? undefined}
            disabled={disabled}
            onClick={run}
            className={cn(
              "inline-flex size-8 items-center justify-center rounded-sm text-on-surface-variant hover:bg-surface-high hover:text-foreground disabled:opacity-40",
              active && "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground"
            )}
          >
            <Icon className="size-4" aria-hidden="true" />
          </button>
        ))}
        {/* A label opens the file picker without touching refs during render. */}
        <label
          htmlFor={fileInputId}
          title="画像を挿入"
          aria-disabled={uploading}
          className={cn(
            "inline-flex size-8 cursor-pointer items-center justify-center rounded-sm text-on-surface-variant hover:bg-surface-high hover:text-foreground focus-within:outline-2 focus-within:outline-ring",
            uploading && "pointer-events-none opacity-40"
          )}
        >
          <ImagePlus className="size-4" aria-hidden="true" />
          <span className="sr-only">{uploading ? "アップロード中…" : "画像を挿入"}</span>
        </label>
        <input
          id={fileInputId}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="sr-only"
          disabled={uploading}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void insertImage(file);
          }}
        />
      </div>
      {error ? (
        <p role="alert" className="px-gutter-sm pb-gutter-xs font-label text-label-md text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
