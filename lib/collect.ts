// 1日1回の収集処理。Vercel Cron(朝6時)または `npm run collect` で動く。
import { sql } from './db';
import { judgeSentiment } from './sentiment';
import { lookupUsers, lookupUsersByIds, searchRecent, tweetsByIds, userTweetsSince, usage, type ParsedPost, type XUser } from './x';

const DAY = 86_400_000;
// 投稿後この日数目に指標を取り直す(費用と精度のバランス。設計案の「標準」)
const REFRESH_AGES = [1, 3, 7, 14, 30];

/** 日本時間の日付(YYYY-MM-DD) */
export function jstDay(d = new Date()) {
  return new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

async function savePosts(accountId: number, posts: ParsedPost[], now: Date) {
  const db = sql();
  for (const p of posts) {
    await db`
      insert into posts (id, account_id, created_at, text, kind, reply_to, quote_of, mentions, media, has_url, hashtags, char_len, last_fetched_at)
      values (${p.id}, ${accountId}, ${p.createdAt}, ${p.text}, ${p.kind}, ${p.replyTo}, ${p.quoteOf}, ${p.mentions},
              ${db.json(p.media)}, ${p.hasUrl}, ${p.hashtags}, ${p.charLen}, ${now})
      on conflict (id) do update set media = excluded.media, last_fetched_at = excluded.last_fetched_at`;
    await db`
      insert into post_metrics (post_id, captured_at, impressions, likes, reposts, replies, quotes, bookmarks)
      values (${p.id}, ${now}, ${p.metrics.impressions}, ${p.metrics.likes}, ${p.metrics.reposts},
              ${p.metrics.replies}, ${p.metrics.quotes}, ${p.metrics.bookmarks})
      on conflict do nothing`;
  }
}

export async function collect(log: (s: string) => void = console.log) {
  const db = sql();
  const now = new Date();
  const today = jstDay(now);
  usage.postReads = 0;
  usage.userReads = 0;
  const [run] = await db`insert into collect_runs default values returning id`;
  const errors: string[] = [];

  try {
    // 1. プロフィールとフォロワー数(全アカウントまとめて)
    const accounts = await db<{ id: number; handle: string; x_user_id: string | null; is_competitor: boolean; backfilled_at: Date | null }[]>`
      select id, handle, x_user_id, is_competitor, backfilled_at from accounts order by id`;
    const users = await refreshProfiles(accounts, errors);
    for (const u of users) {
      const acc = accounts.find((a) => a.x_user_id === u.id);
      if (!acc || !u.public_metrics) continue;
      await db`
        insert into follower_snapshots (account_id, day, followers, following, post_count)
        values (${acc.id}, ${today}, ${u.public_metrics.followers_count}, ${u.public_metrics.following_count}, ${u.public_metrics.tweet_count})
        on conflict (account_id, day) do update set followers = excluded.followers, following = excluded.following, post_count = excluded.post_count`;
    }
    log(`プロフィール ${users.length}/${accounts.length} 件`);

    // 2. 新しい投稿(初回は30日分、以降は直近2日分)と、指標の取り直し
    for (const acc of accounts) {
      if (!acc.x_user_id) continue; // 見つからなかったものはプロフィールの段階で記録済み
      try {
        const has = !!acc.backfilled_at;
        const since = new Date(now.getTime() - (has ? 2 : 30) * DAY);
        const fresh = await userTweetsSince(acc.x_user_id, since, acc.handle);
        await savePosts(acc.id, fresh, now);
        if (!has) await db`update accounts set backfilled_at = ${now} where id = ${acc.id}`;

        // 投稿から1・3・7・14・30日目のものを取り直す(今日まだ取っていないもの)
        const due = await db<{ id: string }[]>`
          select id from posts
          where account_id = ${acc.id}
            and created_at < ${since}
            and floor(extract(epoch from (${now}::timestamptz - created_at)) / 86400)::int = any(${REFRESH_AGES})
            and (last_fetched_at is null or last_fetched_at < ${new Date(now.getTime() - 20 * 3600_000)})`;
        if (due.length) await savePosts(acc.id, await tweetsByIds(due.map((d) => d.id), acc.handle), now);
        log(`@${acc.handle}: 新規・直近 ${fresh.length} 件、取り直し ${due.length} 件`);
      } catch (e) {
        errors.push(`@${acc.handle}: ${(e as Error).message}`);
      }
    }

    // 3. やりとり相手の表示名とフォロワー数(未取得か、7日以上更新していない相手を最大100人)
    await refreshPartners(true);

    // 4. キーワード・口コミ(管理アカウントのみ)
    const max = Number(process.env.KEYWORD_MAX_PER_DAY || 30);
    const kws = await db<{ id: number; word: string; since_id: string | null }[]>`
      select k.id, k.word, k.since_id from keywords k join accounts a on a.id = k.account_id where not a.is_competitor`;
    for (const k of kws) {
      try {
        const { posts, newestId } = await searchRecent(k.word, k.since_id, max);
        for (const p of posts) {
          await db`
            insert into keyword_hits (post_id, keyword_id, author, text, created_at, impressions, sentiment)
            values (${p.id}, ${k.id}, ${p.author}, ${p.text}, ${p.createdAt}, ${p.metrics.impressions}, ${judgeSentiment(p.text)})
            on conflict do nothing`;
        }
        if (newestId) await db`update keywords set since_id = ${newestId} where id = ${k.id}`;
      } catch (e) {
        errors.push(`キーワード「${k.word}」: ${(e as Error).message}`);
      }
    }
  } catch (e) {
    errors.push((e as Error).message);
  }

  const cost = usage.postReads * 0.005 + usage.userReads * 0.01;
  await db`
    update collect_runs set finished_at = now(), post_reads = ${usage.postReads}, user_reads = ${usage.userReads},
      error = ${errors.length ? errors.join('\n') : null}
    where id = ${run.id}`;
  log(`完了: 投稿 ${usage.postReads} 件、ユーザー ${usage.userReads} 件、概算 $${cost.toFixed(2)}`);
  if (errors.length) log('エラー:\n' + errors.join('\n'));
  return { ...usage, cost, errors };
}

/**
 * 1時間ごとの軽い収集: 管理アカウントの直近3時間の投稿だけ取り直す。
 * 投稿1時間後のインプ(初速)と、急伸アラートを早く出すため。
 * 同じ投稿は同じUTC日なら何度取っても課金1回なので、費用はほぼ増えない。
 */
export async function collectHourly(log: (s: string) => void = console.log) {
  const db = sql();
  const now = new Date();
  usage.postReads = 0;
  usage.userReads = 0;
  const [run] = await db`insert into collect_runs default values returning id`;
  const errors: string[] = [];
  // やりとり相手で表示名がまだの人(最大100人、1人約1.5円)
  try {
    await refreshPartners(false);
  } catch (e) {
    errors.push(`やりとり相手: ${(e as Error).message}`);
  }
  // 登録したばかりで番号・表示名がまだのアカウントだけ、プロフィールを取る
  const fresh = await db<{ id: number; handle: string; x_user_id: string | null }[]>`
    select id, handle, x_user_id from accounts where x_user_id is null or name is null order by id`;
  if (fresh.length) await refreshProfiles(fresh, errors);
  const accounts = await db<{ id: number; handle: string; x_user_id: string; is_competitor: boolean; backfilled_at: Date | null }[]>`
    select id, handle, x_user_id, is_competitor, backfilled_at from accounts
    where x_user_id is not null and (not is_competitor or backfilled_at is null) order by id`;
  let n = 0;
  for (const acc of accounts) {
    try {
      // 初回は過去30日分を取り込む(翌朝を待たずに数字が出る)。以降は直近3時間
      const since = acc.backfilled_at ? new Date(now.getTime() - 3 * 3600_000) : new Date(now.getTime() - 30 * DAY);
      const posts = await userTweetsSince(acc.x_user_id, since, acc.handle);
      await savePosts(acc.id, posts, now);
      if (!acc.backfilled_at) await db`update accounts set backfilled_at = ${now} where id = ${acc.id}`;
      n += posts.length;
    } catch (e) {
      errors.push(`@${acc.handle}: ${(e as Error).message}`);
    }
  }
  await db`
    update collect_runs set finished_at = now(), post_reads = ${usage.postReads}, user_reads = ${usage.userReads},
      error = ${errors.length ? errors.join('\n') : null}
    where id = ${run.id}`;
  log(`1時間ごとの収集: ${accounts.length} アカウント、投稿 ${n} 件`);
  return { posts: n, errors };
}

/**
 * プロフィールを取り直す。番号がわかっているアカウントは番号で引くので、@名が変わっても同じアカウントとして記録が続く。
 * @名が変わっていたら、こちらの@名も新しいものに書き換える。
 */
export async function refreshProfiles(
  accounts: { id: number; handle: string; x_user_id: string | null }[],
  errors: string[] = [],
): Promise<XUser[]> {
  const db = sql();
  const byId = accounts.filter((a) => a.x_user_id);
  const byHandle = accounts.filter((a) => !a.x_user_id);
  const users = [
    ...(byId.length ? await lookupUsersByIds(byId.map((a) => a.x_user_id!)) : []),
    ...(byHandle.length ? await lookupUsers(byHandle.map((a) => a.handle)) : []),
  ];
  for (const u of users) {
    const handle = u.username.toLowerCase();
    const acc = accounts.find((a) => a.x_user_id === u.id) ?? accounts.find((a) => !a.x_user_id && a.handle === handle);
    if (!acc) continue;
    // 同じ人が別の行で登録済みなら(新しい@名で登録し直した等)、古い行に記録をまとめる
    const [dup] = await db<{ id: number }[]>`select id from accounts where x_user_id = ${u.id} and id <> ${acc.id}`;
    if (dup) {
      await db`delete from accounts where id = ${acc.id}`;
      await db`update accounts set handle = ${handle}, name = ${u.name}, profile_image = ${u.profile_image_url ?? null} where id = ${dup.id}`;
      acc.x_user_id = u.id;
      continue;
    }
    if (handle !== acc.handle) {
      const [taken] = await db<{ id: number }[]>`select id from accounts where handle = ${handle} and id <> ${acc.id}`;
      if (taken) {
        errors.push(`@${acc.handle} は @${handle} に名前が変わりましたが、@${handle} が別に登録されています。どちらかを削除してください`);
        continue;
      }
    }
    await db`update accounts set x_user_id = ${u.id}, handle = ${handle}, name = ${u.name}, profile_image = ${u.profile_image_url ?? null} where id = ${acc.id}`;
    acc.x_user_id = u.id;
    acc.handle = handle;
  }
  for (const a of accounts) if (!users.some((u) => u.id === a.x_user_id)) errors.push(`@${a.handle} が見つかりません(非公開・凍結・削除の可能性)`);
  log0(`プロフィール ${users.length}/${accounts.length} 件`);
  return users;
}
const log0 = (s: string) => console.log(s);

/** やりとり相手の表示名・フォロワー数を取る。stale=true なら7日以上前の情報も取り直す */
export async function refreshPartners(stale: boolean) {
  const db = sql();
  const partners = await db<{ handle: string }[]>`
    with p as (
      select reply_to as handle from posts where reply_to is not null and created_at > now() - interval '30 days'
      union select quote_of from posts where quote_of is not null and created_at > now() - interval '30 days'
      union select unnest(mentions) from posts where created_at > now() - interval '30 days'
    )
    select p.handle from p
    left join x_users u on u.handle = p.handle
    left join accounts a on a.handle = p.handle
    where a.id is null and (u.handle is null or u.name is null ${stale ? db`or u.updated_at < now() - interval '7 days'` : db``})
    limit 100`;
  if (!partners.length) return 0;
  const users = await lookupUsers(partners.map((p) => p.handle));
  for (const u of users) {
    await db`
      insert into x_users (handle, x_user_id, name, followers, updated_at)
      values (${u.username.toLowerCase()}, ${u.id}, ${u.name}, ${u.public_metrics?.followers_count ?? null}, now())
      on conflict (handle) do update set name = excluded.name, followers = excluded.followers, x_user_id = excluded.x_user_id, updated_at = now()`;
  }
  // 見つからなかった相手(凍結・削除など)は、毎時取りに行かないよう印を付ける
  const found = new Set(users.map((u) => u.username.toLowerCase()));
  for (const p of partners) {
    if (!found.has(p.handle)) {
      await db`insert into x_users (handle, name, updated_at) values (${p.handle}, '', now())
        on conflict (handle) do update set name = coalesce(nullif(x_users.name, ''), ''), updated_at = now()`;
    }
  }
  return users.length;
}
