/** Uploads an image to the public media store; returns its public URL. */
export async function uploadImageFile(file: File): Promise<string> {
  const body = new FormData();
  body.set("file", file);
  const response = await fetch("/api/media", { method: "POST", body });
  const data = (await response.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!response.ok || !data.url) throw new Error(data.error ?? "アップロードに失敗しました。");
  return data.url;
}
