// 期間の指定(日本時間の日付、両端を含む)。URLの ?range=30 や ?from=2026-11-01&to=2026-11-30 から作る
import { jstDayOffset } from './format';

export type Range = { key: string; from: string; to: string; days: number; label: string; prevFrom: string; prevTo: string };

export const PRESETS: [string, string][] = [['7', '7日'], ['30', '30日'], ['90', '90日'], ['month', '今月'], ['lastmonth', '先月']];

const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10);
const diff = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
const isDay = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

export function parseRange(sp: Record<string, string | undefined>, fallback = '30'): Range {
  const today = jstDayOffset(0);
  let key = sp.range ?? (isDay(sp.from) && isDay(sp.to) ? 'custom' : fallback);
  let from: string, to: string;
  if (key === 'custom' && isDay(sp.from) && isDay(sp.to)) {
    [from, to] = sp.from! <= sp.to! ? [sp.from!, sp.to!] : [sp.to!, sp.from!];
  } else if (key === 'month') {
    from = today.slice(0, 8) + '01';
    to = today;
  } else if (key === 'lastmonth') {
    const first = today.slice(0, 8) + '01';
    to = addDays(first, -1);
    from = to.slice(0, 8) + '01';
  } else {
    if (!['7', '30', '90'].includes(key)) key = fallback;
    to = today;
    from = addDays(today, -(Number(key) - 1));
  }
  const days = diff(from, to) + 1;
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, -(days - 1));
  const label = key === 'custom' ? `${from.slice(5).replace('-', '/')}〜${to.slice(5).replace('-', '/')}` : PRESETS.find((p) => p[0] === key)![1];
  return { key, from, to, days, label, prevFrom, prevTo };
}

/** 期間をURLの文字列に */
export function rangeQuery(r: Range) {
  return r.key === 'custom' ? `from=${r.from}&to=${r.to}` : `range=${r.key}`;
}
