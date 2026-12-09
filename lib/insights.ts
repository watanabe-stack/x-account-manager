// 「何が効いているか」「次に何をするか」を数字の比較だけで出す(AIは使わない)。
// 投稿後72時間未満の投稿はまだ数字が伸びている途中なので、判定・比較から外す。

export type InsightPost = {
  id: string;
  created_at: Date | string;
  kind: string;
  media: { type: string }[];
  has_url: boolean;
  hashtags: string[];
  char_len: number;
  tag: string | null;
  impressions: number;
};

export type Factor = {
  key: string;
  label: string;
  group: string;
  n: number; // その要素がある投稿の数
  share: number; // 全体に占める割合
  median: number; // その要素がある投稿のインプ中央値
  otherMedian: number; // ない投稿の中央値
  lift: number; // median / otherMedian
};

export type Verdict = { label: '当たり' | '普通' | '外れ' | '集計中'; ratio: number | null };

export type Advice = { text: string; why: string };

const MATURE_MS = 72 * 3600_000;
const MIN_N = 3;

export function median(xs: number[]) {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const jstHour = (d: Date | string) => new Date(new Date(d).getTime() + 9 * 3600_000).getUTCHours();
const jstDow = (d: Date | string) => new Date(new Date(d).getTime() + 9 * 3600_000).getUTCDay();

export const SLOTS: [string, (h: number) => boolean][] = [
  ['朝(6〜11時)', (h) => h >= 6 && h < 11],
  ['昼(11〜15時)', (h) => h >= 11 && h < 15],
  ['夕方(15〜19時)', (h) => h >= 15 && h < 19],
  ['夜(19〜24時)', (h) => h >= 19],
  ['深夜(0〜6時)', (h) => h < 6],
];

/** 判定・比較に使う要素の一覧 */
function features(tags: string[]): [string, string, string, (p: InsightPost) => boolean][] {
  return [
    ...SLOTS.map(([l, f]) => [`slot:${l}`, l + 'の投稿', '時間帯', (p: InsightPost) => f(jstHour(p.created_at))] as [string, string, string, (p: InsightPost) => boolean]),
    ['day:weekend', '土日の投稿', '曜日', (p) => [0, 6].includes(jstDow(p.created_at))],
    ['media:photo', '画像つき', '形式', (p) => p.media.some((m) => m.type === 'photo')],
    ['media:video', '動画・GIFつき', '形式', (p) => p.media.some((m) => m.type !== 'photo')],
    ['media:none', '文字だけ', '形式', (p) => p.media.length === 0],
    ['url', 'URLつき', '形式', (p) => p.has_url],
    ['hashtag', 'ハッシュタグつき', '形式', (p) => p.hashtags.length > 0],
    ['len:short', '50字以下', '文字数', (p) => p.char_len <= 50],
    ['len:mid', '51〜100字', '文字数', (p) => p.char_len > 50 && p.char_len <= 100],
    ['len:long', '101字以上', '文字数', (p) => p.char_len > 100],
    ['kind:post', '通常の投稿', '種類', (p) => p.kind === 'post'],
    ['kind:reply', '返信', '種類', (p) => p.kind === 'reply'],
    ['kind:quote', '引用', '種類', (p) => p.kind === 'quote'],
    ['kind:mention', 'メンション', '種類', (p) => p.kind === 'mention'],
    ...tags.map((t) => [`tag:${t}`, `タグ「${t}」`, 'タグ', (p: InsightPost) => p.tag === t] as [string, string, string, (p: InsightPost) => boolean]),
  ];
}

export function maturePosts<T extends InsightPost>(posts: T[], now = Date.now()) {
  return posts.filter((p) => now - new Date(p.created_at).getTime() >= MATURE_MS);
}

/** 要素ごとに「ある投稿」と「ない投稿」のインプ中央値を比べ、差の大きい順に並べる */
export function factors(posts: InsightPost[], tags: string[], now = Date.now()): Factor[] {
  const ps = maturePosts(posts, now);
  const out: Factor[] = [];
  for (const [key, label, group, f] of features(tags)) {
    const yes = ps.filter(f).map((p) => p.impressions);
    const no = ps.filter((p) => !f(p)).map((p) => p.impressions);
    if (yes.length < MIN_N || no.length < MIN_N) continue;
    const m = median(yes), o = median(no);
    if (!o) continue;
    out.push({ key, label, group, n: yes.length, share: yes.length / ps.length, median: m, otherMedian: o, lift: m / o });
  }
  return out.sort((a, b) => Math.abs(Math.log(b.lift)) - Math.abs(Math.log(a.lift)));
}

/**
 * 投稿ごとの判定。同じアカウントの、同じ種類(通常・返信など)の投稿の中央値を「いつもの数字」とし、
 * 1.5倍以上なら当たり、0.67倍以下なら外れ。
 */
export function verdicts(posts: InsightPost[], now = Date.now()): Map<string, Verdict> {
  const ps = maturePosts(posts, now);
  const base = new Map<string, number>();
  for (const k of new Set(ps.map((p) => p.kind))) {
    const xs = ps.filter((p) => p.kind === k).map((p) => p.impressions);
    base.set(k, xs.length >= MIN_N ? median(xs) : median(ps.map((p) => p.impressions)));
  }
  const out = new Map<string, Verdict>();
  for (const p of posts) {
    if (now - new Date(p.created_at).getTime() < MATURE_MS) {
      out.set(p.id, { label: '集計中', ratio: null });
      continue;
    }
    const b = base.get(p.kind) || 0;
    if (!b || ps.length < 5) {
      out.set(p.id, { label: '普通', ratio: null });
      continue;
    }
    const r = p.impressions / b;
    out.set(p.id, { label: r >= 1.5 ? '当たり' : r <= 0.67 ? '外れ' : '普通', ratio: r });
  }
  return out;
}

const x = (n: number) => `${n.toFixed(1)}倍`;
const share = (n: number) => `${Math.round(n * 100)}%`;
const fmtN = (n: number) => Math.round(n).toLocaleString('ja-JP');

/** 今週やること(最大3つ)。効き目が大きく、まだ伸ばす余地があるものを優先 */
export function advice(fs: Factor[], posts: InsightPost[], topPartner?: { label: string; total: number } | null, now = Date.now()): Advice[] {
  const ps = maturePosts(posts, now);
  if (ps.length < 8) return [];
  const out: (Advice & { score: number })[] = [];

  // 1. 時間帯: いちばん伸びる時間帯と、いちばん多く投稿している時間帯がずれていれば指摘
  const slots = fs.filter((f) => f.group === '時間帯');
  const bestSlot = [...slots].sort((a, b) => b.median - a.median)[0];
  const busiest = SLOTS.map(([l, f]) => ({ l, n: ps.filter((p) => f(jstHour(p.created_at))).length })).sort((a, b) => b.n - a.n)[0];
  if (bestSlot && bestSlot.lift >= 1.3 && !bestSlot.label.startsWith(busiest.l)) {
    out.push({
      text: `${bestSlot.label.replace('の投稿', '')}に投稿を寄せる`,
      why: `${bestSlot.label}はインプ中央値 ${fmtN(bestSlot.median)}(他の${x(bestSlot.lift)})。いまは投稿の${share(busiest.n / ps.length)}が${busiest.l}です`,
      score: Math.log(bestSlot.lift) * (1 - bestSlot.share) * 2,
    });
  }

  // 2. 効いているのに少ない要素を増やす
  for (const f of fs.filter((f) => f.group !== '時間帯' && f.lift >= 1.3 && f.share <= 0.5)) {
    out.push({
      text: `${f.label}を増やす`,
      why: `${f.label}はインプ中央値 ${fmtN(f.median)}で、他の${x(f.lift)}。まだ全体の${share(f.share)}(${f.n}件)だけです`,
      score: Math.log(f.lift) * (1 - f.share),
    });
  }

  // 3. 伸びないのに多い要素を減らす
  for (const f of fs.filter((f) => (f.lift <= 0.7 && f.share >= 0.3) || (f.lift <= 0.55 && f.share >= 0.12))) {
    out.push({
      text: `${f.label}を見直す`,
      why: `${f.label}はインプ中央値 ${fmtN(f.median)}で、他の${x(f.lift)}。それなのに全体の${share(f.share)}を占めています`,
      score: Math.abs(Math.log(f.lift)) * f.share,
    });
  }

  // 4. インプが多いやりとり相手
  if (topPartner && topPartner.total > 0) {
    out.push({ text: `${topPartner.label} とのやりとりを続ける`, why: `この期間、やりとりで最もインプ(${fmtN(topPartner.total)})を生んだ相手です`, score: 0.15 });
  }

  // 同じ要素の重複(「増やす」と「見直す」が同じグループで矛盾するなど)は、効き目の大きいほうだけ残す
  const seen = new Set<string>();
  return out
    .sort((a, b) => b.score - a.score)
    .filter((a) => (seen.has(a.text) ? false : (seen.add(a.text), true)))
    .slice(0, 3)
    .map(({ text, why }) => ({ text, why }));
}
