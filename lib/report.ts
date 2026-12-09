// レポートの中身(期間・数値・要点)を作る。画面・PDF・PowerPointで共通。
import { sql } from './db';
import { fmt, signedPct } from './format';

export type Period = { kind: 'month' | 'week' | '30d'; from: string; to: string; label: string };

const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const DAY = 86_400_000;

/** 日本時間の「今日」を基準に、先月・先週・直近30日を出す(to は含む) */
export function periodFor(kind: Period['kind'], now = new Date()): Period {
  const today = new Date(now.getTime() + 9 * 3600_000);
  const y = today.getUTCFullYear(), m = today.getUTCMonth();
  if (kind === 'month') {
    const from = Date.UTC(y, m - 1, 1), to = Date.UTC(y, m, 1) - DAY;
    const f = new Date(from);
    return { kind, from: iso(from), to: iso(to), label: `${f.getUTCFullYear()}年${f.getUTCMonth() + 1}月` };
  }
  if (kind === 'week') {
    const dow = (today.getUTCDay() + 6) % 7; // 月=0
    const thisMon = Date.UTC(y, m, today.getUTCDate()) - dow * DAY;
    const from = thisMon - 7 * DAY, to = thisMon - DAY;
    return { kind, from: iso(from), to: iso(to), label: `${iso(from).slice(5).replace('-', '/')}〜${iso(to).slice(5).replace('-', '/')}の週` };
  }
  const to = Date.UTC(y, m, today.getUTCDate()), from = to - 29 * DAY;
  return { kind, from: iso(from), to: iso(to), label: '直近30日' };
}

export type ReportData = {
  account: { id: number; handle: string; name: string };
  period: Period;
  company: string | null;
  logo: { data: Buffer; mime: string } | null;
  kpis: { label: string; value: string; note: string }[];
  summary: string[];
  topPosts: { text: string; impressions: number; date: string }[];
  partners: { handle: string; name?: string | null; total: number; count: number }[];
  followers: { day: string; followers: number }[];
  measures: { day: string; text: string }[];
};

export async function buildReport(accountId: number, period: Period): Promise<ReportData> {
  const db = sql();
  const [a] = await db<{ id: number; handle: string; name: string | null }[]>`select id, handle, name from accounts where id = ${accountId}`;
  if (!a) throw new Error('アカウントが見つかりません');
  const days = (Date.parse(period.to) - Date.parse(period.from)) / DAY + 1;
  const prevFrom = iso(Date.parse(period.from) - days * DAY), prevTo = iso(Date.parse(period.from) - DAY);
  const inRange = (from: string, to: string) =>
    db`p.account_id = ${accountId} and (p.created_at at time zone 'Asia/Tokyo')::date between ${from}::date and ${to}::date`;

  const [[cur], [prev], posts, partners, followers, measures, [settings]] = await Promise.all([
    db<{ imp: number; eng: number; n: number }[]>`
      select coalesce(sum(m.impressions), 0)::int as imp, coalesce(sum(m.likes + m.reposts + m.replies), 0)::int as eng, count(p.id)::int as n
      from posts p left join post_latest m on m.post_id = p.id where ${inRange(period.from, period.to)}`,
    db<{ imp: number }[]>`
      select coalesce(sum(m.impressions), 0)::int as imp from posts p left join post_latest m on m.post_id = p.id where ${inRange(prevFrom, prevTo)}`,
    db<{ text: string; impressions: number; created_at: Date }[]>`
      select p.text, coalesce(m.impressions, 0) as impressions, p.created_at
      from posts p left join post_latest m on m.post_id = p.id where ${inRange(period.from, period.to)}
      order by impressions desc limit 5`,
    db<{ handle: string; name: string | null; total: number; count: number }[]>`
      with p as (
        select p.reply_to, p.quote_of, p.mentions, coalesce(m.impressions, 0) as imp
        from posts p left join post_latest m on m.post_id = p.id where ${inRange(period.from, period.to)}
      ), pairs as (
        select reply_to as handle, imp from p where reply_to is not null
        union all select quote_of, imp from p where quote_of is not null
        union all select unnest(mentions), imp from p
      )
      select pairs.handle, coalesce(max(a.name), max(nullif(u.name, ''))) as name, sum(imp)::int as total, count(*)::int as count
      from pairs left join x_users u on u.handle = pairs.handle left join accounts a on a.handle = pairs.handle
      group by pairs.handle order by total desc limit 5`,
    db<{ day: string; followers: number }[]>`
      select to_char(day, 'YYYY-MM-DD') as day, followers from follower_snapshots
      where account_id = ${accountId} and day between ${prevTo}::date and ${period.to}::date order by day`,
    db<{ day: string; text: string }[]>`
      select to_char(day, 'YYYY-MM-DD') as day, text from measures
      where account_id = ${accountId} and day between ${period.from}::date and ${period.to}::date order by day`,
    db<{ company_name: string | null; logo: Buffer | null; logo_mime: string | null }[]>`select company_name, logo, logo_mime from report_settings where id = 1`,
  ]);

  const name = a.name ?? '@' + a.handle;
  const delta = prev.imp ? cur.imp / prev.imp - 1 : null;
  const folStart = followers[0]?.followers, folEnd = followers.at(-1)?.followers;
  const folGain = folStart != null && folEnd != null && followers.length > 1 ? folEnd - folStart : null;
  const er = cur.imp ? cur.eng / cur.imp : null;
  const md = (d: string) => d.slice(5).replace('-', '/');

  const summary = [
    `${period.label}のインプレッションは ${fmt(cur.imp)}${delta != null ? `(前の期間比 ${signedPct(delta)})` : ''}、投稿は ${cur.n} 件でした。`,
    folGain != null ? `フォロワーは期間中に ${folGain >= 0 ? '+' : ''}${fmt(folGain)} 人で、期末は ${fmt(folEnd)} 人です。` : '',
    posts[0] ? `最もインプが多かった投稿は「${posts[0].text.slice(0, 40)}${posts[0].text.length > 40 ? '…' : ''}」(${fmt(posts[0].impressions)})です。` : '',
    partners[0] ? `やりとりでは ${partners[0].name ? `${partners[0].name}(@${partners[0].handle})` : '@' + partners[0].handle} との返信・引用・メンションが最も多くのインプ(${fmt(partners[0].total)})を生みました。` : '',
    measures.length ? `期間中の施策: ${measures.map((m) => `${md(m.day)} ${m.text}`).join('、')}。` : '',
  ].filter(Boolean);

  return {
    account: { id: a.id, handle: a.handle, name },
    period,
    company: settings?.company_name ?? null,
    logo: settings?.logo && settings.logo_mime ? { data: Buffer.from(settings.logo), mime: settings.logo_mime } : null,
    kpis: [
      { label: 'インプレッション', value: fmt(cur.imp), note: delta != null ? `前の期間比 ${signedPct(delta)}` : '' },
      { label: '投稿数', value: String(cur.n), note: cur.n ? `平均 ${fmt(cur.imp / cur.n)} / 投稿` : '' },
      { label: 'エンゲージメント率', value: er != null ? (er * 100).toFixed(1) + '%' : '-', note: '(いいね+リポスト+返信)÷インプ' },
      { label: 'フォロワー', value: fmt(folEnd), note: folGain != null ? `期間中 ${folGain >= 0 ? '+' : ''}${fmt(folGain)}` : '' },
    ],
    summary,
    topPosts: posts.map((p) => ({ text: p.text, impressions: p.impressions, date: iso(new Date(p.created_at).getTime() + 9 * 3600_000) })),
    partners,
    followers,
    measures,
  };
}
