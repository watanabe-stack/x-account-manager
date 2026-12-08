export const fmt = (n: number | null | undefined) => (n == null ? '-' : Math.round(n).toLocaleString('ja-JP'));
export const pct = (n: number | null | undefined, digits = 1) => (n == null || !isFinite(n) ? '-' : (n * 100).toFixed(digits) + '%');
export const signedPct = (n: number | null | undefined) =>
  n == null || !isFinite(n) ? '-' : (n >= 0 ? '+' : '') + (n * 100).toFixed(1) + '%';

/** 日本時間の表示 */
export function jst(d: Date | string, withTime = true) {
  const t = new Date(new Date(d).getTime() + 9 * 3600_000);
  const md = `${t.getUTCMonth() + 1}/${String(t.getUTCDate()).padStart(2, '0')}`;
  return withTime ? `${md} ${t.getUTCHours()}:${String(t.getUTCMinutes()).padStart(2, '0')}` : md;
}

export function jstDayOffset(days: number) {
  return new Date(Date.now() + 9 * 3600_000 + days * 86_400_000).toISOString().slice(0, 10);
}

export const KIND_LABEL: Record<string, string> = { post: '通常', reply: '返信', quote: '引用', mention: 'メンション' };
export const TAGS = ['告知', 'ノウハウ', '雑談', '事例', 'キャンペーン'];
