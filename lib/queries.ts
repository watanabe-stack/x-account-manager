// 画面で使う集計。インプは「その期間に投稿された投稿の最新インプ」の合計で数える。
import { sql } from './db';

export type AccountRow = {
  id: number;
  handle: string;
  name: string | null;
  is_competitor: boolean;
  profile_image: string | null;
  imp7: number;
  imp30: number;
  imp_prev30: number;
  posts30: number;
  eng30: number;
  followers: number | null;
  following: number | null;
  client_id: number | null;
};

/** 「直近N日」か「日付の範囲(日本時間、両端を含む)」の条件 */
function inDays(days: number | { from: string; to: string }) {
  const db = sql();
  return typeof days === 'number'
    ? db`p.created_at > now() - ${days + ' days'}::interval`
    : db`(p.created_at at time zone 'Asia/Tokyo')::date between ${days.from}::date and ${days.to}::date`;
}

export async function listAccounts(): Promise<AccountRow[]> {
  const db = sql();
  const rows = await db<AccountRow[]>`
    select a.id, a.handle, a.name, a.is_competitor, a.profile_image, a.client_id,
      coalesce(sum(m.impressions) filter (where p.created_at > now() - interval '7 days'), 0)::int as imp7,
      coalesce(sum(m.impressions) filter (where p.created_at > now() - interval '30 days'), 0)::int as imp30,
      coalesce(sum(m.impressions) filter (where p.created_at <= now() - interval '30 days' and p.created_at > now() - interval '60 days'), 0)::int as imp_prev30,
      count(p.id) filter (where p.created_at > now() - interval '30 days')::int as posts30,
      coalesce(sum(m.likes + m.reposts + m.replies) filter (where p.created_at > now() - interval '30 days'), 0)::int as eng30,
      (select followers from follower_snapshots f where f.account_id = a.id order by day desc limit 1) as followers,
      (select following from follower_snapshots f where f.account_id = a.id order by day desc limit 1) as following
    from accounts a
    left join posts p on p.account_id = a.id and p.created_at > now() - interval '60 days'
    left join post_latest m on m.post_id = p.id
    group by a.id
    order by a.is_competitor, imp30 desc`;
  return rows;
}

export async function getAccount(handle: string) {
  const db = sql();
  const [a] = await db<{ id: number; handle: string; name: string | null; is_competitor: boolean; client_id: number | null }[]>`
    select id, handle, name, is_competitor, client_id from accounts where handle = ${handle.toLowerCase()}`;
  return a ?? null;
}

export type PostRow = {
  id: string;
  created_at: Date;
  text: string;
  kind: string;
  reply_to: string | null;
  quote_of: string | null;
  mentions: string[];
  media: { type: string; preview: string | null; duration_ms: number | null; views: number | null }[];
  has_url: boolean;
  hashtags: string[];
  char_len: number;
  tag: string | null;
  impressions: number;
  likes: number;
  reposts: number;
  replies: number;
  quotes: number;
};

export async function listPosts(accountId: number, kind: string | null, days: number | { from: string; to: string } = 30, limit = 200): Promise<PostRow[]> {
  const db = sql();
  return db<PostRow[]>`
    select p.id, p.created_at, p.text, p.kind, p.reply_to, p.quote_of, p.mentions, p.media, p.has_url, p.hashtags,
      p.char_len, p.tag, coalesce(m.impressions, 0) as impressions, coalesce(m.likes, 0) as likes,
      coalesce(m.reposts, 0) as reposts, coalesce(m.replies, 0) as replies, coalesce(m.quotes, 0) as quotes
    from posts p left join post_latest m on m.post_id = p.id
    where p.account_id = ${accountId} and ${inDays(days)}
      ${kind ? db`and p.kind = ${kind}` : db``}
    order by p.created_at desc
    limit ${limit}`;
}

export async function setPostTag(postId: string, tag: string | null) {
  await sql()`update posts set tag = ${tag} where id = ${postId}`;
}

export type PartnerRow = {
  handle: string;
  name: string | null;
  count: number;
  replies: number;
  quotes: number;
  mentions: number;
  total: number;
  followers: number | null;
};

/** 誰とのやりとりでインプが多かったか: 返信先・引用元・メンション相手ごとに合計 */
export async function listPartners(accountId: number, days: number | { from: string; to: string } = 30): Promise<PartnerRow[]> {
  const db = sql();
  return db<PartnerRow[]>`
    with p as (
      select p.id, p.reply_to, p.quote_of, p.mentions, coalesce(m.impressions, 0) as imp
      from posts p left join post_latest m on m.post_id = p.id
      where p.account_id = ${accountId} and ${inDays(days)}
    ), pairs as (
      select reply_to as handle, 'reply' as how, imp from p where reply_to is not null
      union all select quote_of, 'quote', imp from p where quote_of is not null
      union all select unnest(mentions), 'mention', imp from p
    )
    select pairs.handle, count(*)::int as count,
      count(*) filter (where how = 'reply')::int as replies,
      count(*) filter (where how = 'quote')::int as quotes,
      count(*) filter (where how = 'mention')::int as mentions,
      sum(imp)::int as total, coalesce(a.followers, u.followers) as followers, coalesce(a.name, nullif(u.name, '')) as name
    from pairs
    left join x_users u on u.handle = pairs.handle
    left join (select ac.handle, ac.name, (select followers from follower_snapshots f where f.account_id = ac.id order by day desc limit 1) as followers from accounts ac) a on a.handle = pairs.handle
    group by pairs.handle, u.followers, u.name, a.name, a.followers
    order by total desc
    limit 30`;
}

export async function followerSeries(accountId: number, days: number | { from: string; to: string } = 90) {
  const db = sql();
  return db<{ day: string; followers: number; following: number | null }[]>`
    select to_char(day, 'YYYY-MM-DD') as day, followers, following from follower_snapshots
    where account_id = ${accountId} and ${typeof days === 'number' ? db`day > current_date - ${days}::int` : db`day between ${days.from}::date and ${days.to}::date`}
    order by day`;
}

/** 期間内(と、同じ長さの直前の期間)の合計。投稿日ベース、日本時間 */
export async function periodStats(accountId: number, r: { from: string; to: string; prevFrom: string; prevTo: string }) {
  const [x] = await sql()<{ imp: number; eng: number; posts: number; prev_imp: number; prev_posts: number }[]>`
    select
      coalesce(sum(m.impressions) filter (where d between ${r.from}::date and ${r.to}::date), 0)::int as imp,
      coalesce(sum(m.likes + m.reposts + m.replies) filter (where d between ${r.from}::date and ${r.to}::date), 0)::int as eng,
      count(*) filter (where d between ${r.from}::date and ${r.to}::date)::int as posts,
      coalesce(sum(m.impressions) filter (where d between ${r.prevFrom}::date and ${r.prevTo}::date), 0)::int as prev_imp,
      count(*) filter (where d between ${r.prevFrom}::date and ${r.prevTo}::date)::int as prev_posts
    from (select p.id, (p.created_at at time zone 'Asia/Tokyo')::date as d from posts p
          where p.account_id = ${accountId} and (p.created_at at time zone 'Asia/Tokyo')::date between ${r.prevFrom}::date and ${r.to}::date) p
    left join post_latest m on m.post_id = p.id`;
  return x ?? { imp: 0, eng: 0, posts: 0, prev_imp: 0, prev_posts: 0 };
}

/** 日別の集計(投稿日ベース、日本時間) */
export async function dailyStats(accountId: number, from: string, to: string) {
  return sql()<{ day: string; posts: number; imp: number; eng: number }[]>`
    select to_char((p.created_at at time zone 'Asia/Tokyo')::date, 'YYYY-MM-DD') as day,
      count(*)::int as posts, coalesce(sum(m.impressions), 0)::int as imp,
      coalesce(sum(m.likes + m.reposts + m.replies), 0)::int as eng
    from posts p left join post_latest m on m.post_id = p.id
    where p.account_id = ${accountId}
      and (p.created_at at time zone 'Asia/Tokyo')::date between ${from}::date and ${to}::date
    group by 1 order by 1`;
}

/** 投稿後1日目・7日目時点で、最新インプの何割に届いていたか */
export async function speedStats(accountId: number) {
  const [r] = await sql()<{ h1: number | null; d1: number | null; d7: number | null; n: number; nh: number }[]>`
    with s as (
      select p.id, l.impressions as final,
        (select impressions from post_metrics x where x.post_id = p.id and x.captured_at between p.created_at + interval '30 minutes' and p.created_at + interval '2 hours' order by captured_at desc limit 1) as h1,
        (select impressions from post_metrics x where x.post_id = p.id and x.captured_at <= p.created_at + interval '30 hours' order by captured_at desc limit 1) as d1,
        (select impressions from post_metrics x where x.post_id = p.id and x.captured_at <= p.created_at + interval '8 days' order by captured_at desc limit 1) as d7
      from posts p join post_latest l on l.post_id = p.id
      where p.account_id = ${accountId} and p.created_at < now() - interval '14 days' and l.impressions > 0
    )
    select avg(h1::float / final) as h1, avg(d1::float / final) as d1, avg(d7::float / final) as d7, count(*)::int as n, count(h1)::int as nh from s`;
  return r ?? { h1: null, d1: null, d7: null, n: 0, nh: 0 };
}

export type MeasureRow = { id: number; day: string; text: string; hypothesis: string | null; metric: string | null; target_pct: number | null; check_day: string | null };

export async function listMeasures(accountId: number) {
  return sql()<MeasureRow[]>`
    select id, to_char(day, 'YYYY-MM-DD') as day, text, hypothesis, metric, target_pct, to_char(check_day, 'YYYY-MM-DD') as check_day
    from measures where account_id = ${accountId} order by day desc, id desc`;
}

export async function addMeasure(accountId: number, day: string, text: string, plan?: { hypothesis: string | null; metric: string; target_pct: number; check_day: string } | null) {
  await sql()`insert into measures (account_id, day, text, hypothesis, metric, target_pct, check_day)
    values (${accountId}, ${day}, ${text}, ${plan?.hypothesis ?? null}, ${plan?.metric ?? null}, ${plan?.target_pct ?? null}, ${plan?.check_day ?? null})`;
}

/** 管理アカウント全部の投稿(横展開の比較用) */
export async function allStorePosts(r: { from: string; to: string }, clientId: number | null = null) {
  const db = sql();
  const cf = clientId == null ? db`` : db`and a.client_id = ${clientId}`;
  const [accounts, posts] = await Promise.all([
    db<{ id: number; handle: string; name: string | null }[]>`select a.id, a.handle, a.name from accounts a where not a.is_competitor ${cf} order by a.id`,
    db<(PostRow & { account_id: number })[]>`
      select p.account_id, p.id, p.created_at, p.text, p.kind, p.reply_to, p.quote_of, p.mentions, p.media, p.has_url, p.hashtags,
        p.char_len, p.tag, coalesce(m.impressions, 0) as impressions, coalesce(m.likes, 0) as likes,
        coalesce(m.reposts, 0) as reposts, coalesce(m.replies, 0) as replies, coalesce(m.quotes, 0) as quotes
      from posts p join accounts a on a.id = p.account_id and not a.is_competitor ${cf}
      left join post_latest m on m.post_id = p.id
      where ${inDays(r)}`,
  ]);
  return accounts.map((a) => ({ id: a.id, handle: a.handle, label: a.name ?? '@' + a.handle, posts: posts.filter((p) => p.account_id === a.id) }));
}

export async function deleteMeasure(id: number) {
  await sql()`delete from measures where id = ${id}`;
}

export async function listKeywords(accountId: number) {
  return sql()<{ id: number; word: string }[]>`select id, word from keywords where account_id = ${accountId} order by id`;
}

export async function addKeyword(accountId: number, word: string) {
  await sql()`insert into keywords (account_id, word) values (${accountId}, ${word}) on conflict do nothing`;
}

export async function deleteKeyword(id: number) {
  await sql()`delete from keywords where id = ${id}`;
}

export async function keywordHits(accountId: number, days = 7) {
  return sql()<{ post_id: string; word: string; author: string; text: string; created_at: Date; impressions: number; sentiment: string }[]>`
    select h.post_id, k.word, h.author, h.text, h.created_at, h.impressions, h.sentiment
    from keyword_hits h join keywords k on k.id = h.keyword_id
    where k.account_id = ${accountId} and h.created_at > now() - ${days + ' days'}::interval
    order by h.created_at desc`;
}

/** 登録。すでにあるアカウントは、指定したクライアントと種類に付け替える */
export async function addAccount(handle: string, competitor: boolean, clientId: number | null = null) {
  await sql()`insert into accounts (handle, is_competitor, client_id) values (${handle.toLowerCase()}, ${competitor}, ${clientId})
    on conflict (handle) do update set client_id = coalesce(excluded.client_id, accounts.client_id), is_competitor = excluded.is_competitor`;
}

export async function updateAccount(id: number, v: { competitor: boolean; clientId: number | null }) {
  await sql()`update accounts set is_competitor = ${v.competitor}, client_id = ${v.clientId} where id = ${id}`;
}

export async function deleteAccount(id: number) {
  await sql()`delete from accounts where id = ${id}`;
}

export async function lastRun() {
  const [r] = await sql()<{ finished_at: Date | null; post_reads: number; user_reads: number; error: string | null }[]>`
    select finished_at, post_reads, user_reads, error from collect_runs order by id desc limit 1`;
  return r ?? null;
}

export async function monthUsage() {
  const [r] = await sql()<{ posts: number; users: number }[]>`
    select coalesce(sum(post_reads), 0)::int as posts, coalesce(sum(user_reads), 0)::int as users
    from collect_runs where started_at > date_trunc('month', now())`;
  const posts = Number(r?.posts ?? 0), users = Number(r?.users ?? 0);
  return { posts, users, usd: posts * 0.005 + users * 0.01 };
}

/** 日別のAPI利用(日本時間、直近14日)。収集の記録からの目安 */
export async function dailyUsage() {
  const rows = await sql()<{ day: string; posts: number; users: number; runs: number }[]>`
    select to_char(started_at at time zone 'Asia/Tokyo', 'MM/DD') as day,
      coalesce(sum(post_reads), 0)::int as posts, coalesce(sum(user_reads), 0)::int as users, count(*)::int as runs
    from collect_runs where started_at > now() - interval '14 days'
    group by 1 order by 1 desc`;
  return rows.map((r) => ({ ...r, usd: r.posts * 0.005 + r.users * 0.01 }));
}

export type Alert = { kind: 'surge' | 'drop' | 'negative' | 'measure'; handle: string; name: string; text: string; tab: string };

/** お知らせ: 急伸した投稿、7日インプの大幅減、否定的な口コミの増加 */
export async function alerts(): Promise<Alert[]> {
  const db = sql();
  const surge = await db<{ handle: string; name: string | null; ratio: number }[]>`
    with avg30 as (
      select p.account_id, avg(m.impressions) as avg from posts p join post_latest m on m.post_id = p.id
      where p.created_at > now() - interval '30 days' group by p.account_id
    )
    select a.handle, a.name, max(m.impressions / nullif(v.avg, 0))::float as ratio
    from posts p join post_latest m on m.post_id = p.id join avg30 v on v.account_id = p.account_id join accounts a on a.id = p.account_id
    where p.created_at > now() - interval '2 days'
    group by a.handle, a.name having max(m.impressions / nullif(v.avg, 0)) >= 3`;
  const drop = await db<{ handle: string; name: string | null; change: number }[]>`
    select a.handle, a.name,
      (sum(m.impressions) filter (where p.created_at > now() - interval '7 days'))::float
        / nullif(sum(m.impressions) filter (where p.created_at <= now() - interval '7 days'), 0) - 1 as change
    from accounts a join posts p on p.account_id = a.id and p.created_at > now() - interval '14 days'
    join post_latest m on m.post_id = p.id
    where not a.is_competitor
    group by a.handle, a.name
    having (sum(m.impressions) filter (where p.created_at > now() - interval '7 days'))::float
        / nullif(sum(m.impressions) filter (where p.created_at <= now() - interval '7 days'), 0) - 1 < -0.3`;
  const neg = await db<{ handle: string; name: string | null; recent: number; before: number }[]>`
    select a.handle, a.name,
      count(*) filter (where h.created_at > now() - interval '1 day')::int as recent,
      count(*) filter (where h.created_at <= now() - interval '1 day')::int as before
    from keyword_hits h join keywords k on k.id = h.keyword_id join accounts a on a.id = k.account_id
    where h.sentiment = 'negative' and h.created_at > now() - interval '7 days'
    group by a.handle, a.name`;
  // 答え合わせの日(判定日+3日で数字が固まる)から7日以内の施策
  const due = await db<{ handle: string; name: string | null; text: string }[]>`
    select a.handle, a.name, m.text from measures m join accounts a on a.id = m.account_id
    where m.metric is not null and m.check_day is not null
      and (m.check_day + 3) between (now() at time zone 'Asia/Tokyo')::date - 7 and (now() at time zone 'Asia/Tokyo')::date
    order by m.check_day`;
  const label = (r: { name: string | null; handle: string }) => r.name ?? '@' + r.handle;
  return [
    ...due.map((r) => ({ kind: 'measure' as const, handle: r.handle, name: label(r), text: `施策「${r.text.slice(0, 30)}」の答え合わせが出ました`, tab: 'test' })),
    ...surge.map((r) => ({ kind: 'surge' as const, handle: r.handle, name: label(r), text: `投稿が通常の${Number(r.ratio).toFixed(1)}倍のインプ`, tab: 'posts' })),
    ...drop.map((r) => ({ kind: 'drop' as const, handle: r.handle, name: label(r), text: `7日インプが前週比 ${Math.round(Number(r.change) * 100)}%`, tab: 'analysis' })),
    ...neg
      .filter((r) => r.recent >= 3 && r.recent > (r.before / 6) * 2)
      .map((r) => ({ kind: 'negative' as const, handle: r.handle, name: label(r), text: `否定的な口コミが24時間で${r.recent}件`, tab: 'kw' })),
  ];
}

export type Subscription = { recipients: string; frequency: string; format: string; enabled: boolean; last_sent_on: string | null; last_error: string | null };

export async function getSubscription(accountId: number) {
  const [r] = await sql()<Subscription[]>`
    select recipients, frequency, format, enabled, to_char(last_sent_on, 'YYYY-MM-DD') as last_sent_on, last_error
    from report_subscriptions where account_id = ${accountId}`;
  return r ?? null;
}

export async function saveSubscription(accountId: number, s: { recipients: string; frequency: string; format: string; enabled: boolean }) {
  await sql()`
    insert into report_subscriptions (account_id, recipients, frequency, format, enabled)
    values (${accountId}, ${s.recipients}, ${s.frequency}, ${s.format}, ${s.enabled})
    on conflict (account_id) do update set recipients = excluded.recipients, frequency = excluded.frequency,
      format = excluded.format, enabled = excluded.enabled`;
}

export async function getBrand() {
  const [r] = await sql()<{ company_name: string | null; has_logo: boolean }[]>`
    select company_name, logo is not null as has_logo from report_settings where id = 1`;
  return r ?? { company_name: null, has_logo: false };
}

export async function saveBrand(company: string | null, logo?: { data: Buffer; mime: string } | null) {
  const db = sql();
  await db`insert into report_settings (id, company_name) values (1, ${company}) on conflict (id) do update set company_name = excluded.company_name`;
  if (logo === null) await db`update report_settings set logo = null, logo_mime = null where id = 1`;
  else if (logo) await db`update report_settings set logo = ${logo.data}, logo_mime = ${logo.mime} where id = 1`;
}

export async function getLogo() {
  const [r] = await sql()<{ logo: Buffer | null; logo_mime: string | null }[]>`select logo, logo_mime from report_settings where id = 1`;
  return r?.logo && r.logo_mime ? { data: Buffer.from(r.logo), mime: r.logo_mime } : null;
}

// ---- クライアント ----

export type ClientRow = { id: number; name: string; view_token: string | null };

export async function listClients() {
  return sql()<ClientRow[]>`select id, name, view_token from clients order by id`;
}

export async function getClient(id: number) {
  const [c] = await sql()<ClientRow[]>`select id, name, view_token from clients where id = ${id}`;
  return c ?? null;
}

export async function addClient(name: string) {
  const [c] = await sql()<{ id: number }[]>`insert into clients (name) values (${name}) returning id`;
  return c.id;
}

export async function renameClient(id: number, name: string) {
  await sql()`update clients set name = ${name} where id = ${id}`;
}

/** 削除してもアカウントや記録は消えない(未割り当てに戻るだけ) */
export async function deleteClient(id: number) {
  await sql()`delete from clients where id = ${id}`;
}
