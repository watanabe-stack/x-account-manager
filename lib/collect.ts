// 1日1回の収集処理。Vercel Cron(朝6時)または `npm run collect` で動く。
import { sql } from './db';
import { judgeSentiment } from './sentiment';
import { lookupUsers, searchRecent, tweetsByIds, userTweetsSince, usage, type ParsedPost } from './x';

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
    const accounts = await db<{ id: number; handle: string; x_user_id: string | null; is_competitor: boolean }[]>`
      select id, handle, x_user_id, is_competitor from accounts order by id`;
    const users = await lookupUsers(accounts.map((a) => a.handle));
    for (const u of users) {
      const acc = accounts.find((a) => a.handle === u.username.toLowerCase());
      if (!acc) continue;
      acc.x_user_id = u.id;
      await db`update accounts set x_user_id = ${u.id}, name = ${u.name}, profile_image = ${u.profile_image_url ?? null} where id = ${acc.id}`;
      if (u.public_metrics) {
        await db`
          insert into follower_snapshots (account_id, day, followers, following, post_count)
          values (${acc.id}, ${today}, ${u.public_metrics.followers_count}, ${u.public_metrics.following_count}, ${u.public_metrics.tweet_count})
          on conflict (account_id, day) do update set followers = excluded.followers, following = excluded.following, post_count = excluded.post_count`;
      }
    }
    log(`プロフィール ${users.length}/${accounts.length} 件`);

    // 2. 新しい投稿(初回は30日分、以降は直近2日分)と、指標の取り直し
    for (const acc of accounts) {
      if (!acc.x_user_id) {
        errors.push(`@${acc.handle} が見つかりません(非公開・凍結・名前変更の可能性)`);
        continue;
      }
      try {
        const [{ has }] = await db`select exists(select 1 from posts where account_id = ${acc.id}) as has`;
        const since = new Date(now.getTime() - (has ? 2 : 30) * DAY);
        const fresh = await userTweetsSince(acc.x_user_id, since, acc.handle);
        await savePosts(acc.id, fresh, now);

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

    // 3. やりとり相手のフォロワー数(7日以上更新していない相手を最大100人)
    const partners = await db<{ handle: string }[]>`
      with p as (
        select reply_to as handle from posts where reply_to is not null and created_at > now() - interval '30 days'
        union select quote_of from posts where quote_of is not null and created_at > now() - interval '30 days'
        union select unnest(mentions) from posts where created_at > now() - interval '30 days'
      )
      select p.handle from p left join x_users u on u.handle = p.handle
      where u.handle is null or u.updated_at < now() - interval '7 days'
      limit 100`;
    if (partners.length) {
      for (const u of await lookupUsers(partners.map((p) => p.handle))) {
        await db`
          insert into x_users (handle, x_user_id, followers, updated_at)
          values (${u.username.toLowerCase()}, ${u.id}, ${u.public_metrics?.followers_count ?? null}, now())
          on conflict (handle) do update set followers = excluded.followers, updated_at = now()`;
      }
    }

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
  const accounts = await db<{ id: number; handle: string; x_user_id: string }[]>`
    select id, handle, x_user_id from accounts where not is_competitor and x_user_id is not null order by id`;
  let n = 0;
  for (const acc of accounts) {
    try {
      const posts = await userTweetsSince(acc.x_user_id, new Date(now.getTime() - 3 * 3600_000), acc.handle);
      await savePosts(acc.id, posts, now);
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
