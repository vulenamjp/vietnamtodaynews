/**
 * JST helpers shared by server and client. All editorial times are entered
 * and displayed in JST (UTC+9, no daylight saving).
 */

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** `2026年11月30日 09:05` — the display format required by the stories. */
export function formatJst(date: Date | string | number | null | undefined): string {
  if (date === null || date === undefined) return "—";
  const d = new Date(new Date(date).getTime() + JST_OFFSET_MS);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}年${d.getUTCMonth() + 1}月${d.getUTCDate()}日 ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** Value for `<input type="datetime-local">` showing the JST wall-clock time. */
export function toJstInputValue(date: Date | string | number | null | undefined): string {
  if (date === null || date === undefined) return "";
  return new Date(new Date(date).getTime() + JST_OFFSET_MS).toISOString().slice(0, 16);
}

/** Parses `YYYY-MM-DDTHH:mm` typed as JST wall-clock time into an instant; null when malformed. */
export function parseJstInput(value: string | null | undefined): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value?.trim() ?? "");
  if (!match) return null;
  const [, y, mo, d, h, mi] = match.map(Number);
  const utc = Date.UTC(y, mo - 1, d, h, mi) - JST_OFFSET_MS;
  const check = new Date(utc + JST_OFFSET_MS);
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d || h > 23 || mi > 59) return null;
  return new Date(utc);
}
