/** Reader URLs. Every article lives at /articles/{slug}; the slug never changes after the first publish. */
export function articleHref(slug: string): string {
  return `/articles/${encodeURIComponent(slug)}`;
}

export function categoryHref(slug: string): string {
  return `/category/${slug}`;
}
