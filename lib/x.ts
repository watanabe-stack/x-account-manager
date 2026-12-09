import { getConfig } from './config';
// X API v2 の薄いクライアント。公開情報のみ(アプリのBearer Token)で使う。
// 料金(2026年12月時点、従量課金): 投稿1件 $0.005、ユーザー1件 $0.010。
// 同じ投稿を同じUTC日に何度取っても課金は1回。

const API = 'https://api.x.com/2';

export const TWEET_FIELDS =
  'created_at,public_metrics,referenced_tweets,in_reply_to_user_id,entities,attachments,author_id';
export const MEDIA_FIELDS = 'type,preview_image_url,url,duration_ms,public_metrics';
export const EXPANSIONS = 'attachments.media_keys,referenced_tweets.id.author_id,in_reply_to_user_id';

export type XUser = {
  id: string;
  username: string;
  name: string;
  profile_image_url?: string;
  public_metrics?: { followers_count: number; following_count: number; tweet_count: number };
};

type XTweet = {
  id: string;
  text: string;
  created_at: string;
  author_id?: string;
  in_reply_to_user_id?: string;
  referenced_tweets?: { type: 'replied_to' | 'quoted' | 'retweeted'; id: string }[];
  entities?: {
    mentions?: { username: string }[];
    urls?: unknown[];
    hashtags?: { tag: string }[];
  };
  attachments?: { media_keys?: string[] };
  public_metrics?: {
    impression_count?: number;
    like_count?: number;
    retweet_count?: number;
    reply_count?: number;
    quote_count?: number;
    bookmark_count?: number;
  };
};

type XMedia = {
  media_key: string;
  type: 'photo' | 'video' | 'animated_gif';
  preview_image_url?: string;
  url?: string;
  duration_ms?: number;
  public_metrics?: { view_count?: number };
};

export type XPage = {
  data?: XTweet[];
  includes?: { users?: XUser[]; media?: XMedia[]; tweets?: XTweet[] };
  meta?: { next_token?: string; newest_id?: string; result_count?: number };
};

export type ParsedPost = {
  id: string;
  createdAt: string;
  text: string;
  kind: 'post' | 'reply' | 'quote' | 'mention';
  replyTo: string | null;
  quoteOf: string | null;
  mentions: string[];
  media: { type: string; preview: string | null; duration_ms: number | null; views: number | null }[];
  hasUrl: boolean;
  hashtags: string[];
  charLen: number;
  authorId: string | null;
  metrics: { impressions: number; likes: number; reposts: number; replies: number; quotes: number; bookmarks: number };
};

/** APIの1ページ分を、保存しやすい形に変換する。ownHandle を渡すと自分宛ての返信(スレッド)は通常投稿扱い。 */
export function parsePage(page: XPage, ownHandle?: string): ParsedPost[] {
  const users = new Map((page.includes?.users ?? []).map((u) => [u.id, u.username.toLowerCase()]));
  const refTweets = new Map((page.includes?.tweets ?? []).map((t) => [t.id, t]));
  const media = new Map((page.includes?.media ?? []).map((m) => [m.media_key, m]));
  const own = ownHandle?.toLowerCase();

  return (page.data ?? [])
    .filter((t) => !t.referenced_tweets?.some((r) => r.type === 'retweeted'))
    .map((t) => {
      const replied = t.referenced_tweets?.find((r) => r.type === 'replied_to');
      const quoted = t.referenced_tweets?.find((r) => r.type === 'quoted');
      let replyTo = t.in_reply_to_user_id ? users.get(t.in_reply_to_user_id) ?? null : null;
      if (replyTo && replyTo === own) replyTo = null; // 自分のスレッドの続き
      const quoteAuthor = quoted ? refTweets.get(quoted.id)?.author_id : undefined;
      let quoteOf = quoteAuthor ? users.get(quoteAuthor) ?? null : null;
      if (quoteOf && quoteOf === own) quoteOf = null;
      const mentions = [...new Set((t.entities?.mentions ?? []).map((m) => m.username.toLowerCase()))].filter(
        (m) => m !== own && m !== replyTo,
      );
      const kind: ParsedPost['kind'] =
        replied && replyTo ? 'reply' : quoteOf ? 'quote' : mentions.length > 0 ? 'mention' : 'post';
      const pm = t.public_metrics ?? {};
      // 本文からURL(t.co)を除いた長さを文字数とする
      const plain = t.text.replace(/https:\/\/t\.co\/\S+/g, '').trim();
      return {
        id: t.id,
        createdAt: t.created_at,
        text: t.text,
        kind,
        replyTo: kind === 'reply' ? replyTo : null,
        quoteOf,
        mentions,
        media: (t.attachments?.media_keys ?? [])
          .map((k) => media.get(k))
          .filter((m): m is XMedia => !!m)
          .map((m) => ({
            type: m.type,
            preview: m.preview_image_url ?? m.url ?? null,
            duration_ms: m.duration_ms ?? null,
            views: m.public_metrics?.view_count ?? null,
          })),
        hasUrl: (t.entities?.urls?.length ?? 0) > 0,
        hashtags: (t.entities?.hashtags ?? []).map((h) => h.tag),
        charLen: [...plain].length,
        authorId: t.author_id ?? null,
        metrics: {
          impressions: pm.impression_count ?? 0,
          likes: pm.like_count ?? 0,
          reposts: pm.retweet_count ?? 0,
          replies: pm.reply_count ?? 0,
          quotes: pm.quote_count ?? 0,
          bookmarks: pm.bookmark_count ?? 0,
        },
      };
    });
}

/** 取得件数の記録(費用の目安に使う) */
export const usage = { postReads: 0, userReads: 0 };

async function get(path: string, params: Record<string, string>): Promise<XPage & { data?: any }> {
  const token = await getConfig('X_BEARER_TOKEN');
  if (!token) throw new Error('Xのトークンが設定されていません(初期設定の画面で入れてください)');
  const url = `${API}${path}?${new URLSearchParams(params)}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 429) {
      // レート制限: リセット時刻まで待つ(最大60秒)
      const reset = Number(res.headers.get('x-rate-limit-reset')) * 1000;
      const wait = Math.min(60_000, Math.max(1_000, reset - Date.now()));
      await new Promise((r) => setTimeout(r, wait));
      continue;
    }
    if (!res.ok) throw new Error(`X API ${res.status} ${path}: ${(await res.text()).slice(0, 300)}`);
    return res.json();
  }
  throw new Error(`X API レート制限が続いています: ${path}`);
}

export async function lookupUsers(handles: string[]): Promise<XUser[]> {
  const out: XUser[] = [];
  for (let i = 0; i < handles.length; i += 100) {
    const batch = handles.slice(i, i + 100);
    const res = await get('/users/by', {
      usernames: batch.join(','),
      'user.fields': 'public_metrics,name,profile_image_url',
    });
    const data = (res.data ?? []) as XUser[];
    usage.userReads += data.length;
    out.push(...data);
  }
  return out;
}

/** ユーザー番号から引く(@名が変わっても同じ人を追える) */
export async function lookupUsersByIds(ids: string[]): Promise<XUser[]> {
  const out: XUser[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const res = await get('/users', { ids: ids.slice(i, i + 100).join(','), 'user.fields': 'public_metrics,name,profile_image_url' });
    const data = (res.data ?? []) as XUser[];
    usage.userReads += data.length;
    out.push(...data);
  }
  return out;
}

/** あるユーザーの投稿を since 以降すべて取る(リポストは除く) */
export async function userTweetsSince(userId: string, since: Date, ownHandle: string): Promise<ParsedPost[]> {
  const out: ParsedPost[] = [];
  let token: string | undefined;
  do {
    const params: Record<string, string> = {
      max_results: '100',
      start_time: since.toISOString(),
      exclude: 'retweets',
      'tweet.fields': TWEET_FIELDS,
      'media.fields': MEDIA_FIELDS,
      'user.fields': 'username',
      expansions: EXPANSIONS,
    };
    if (token) params.pagination_token = token;
    const page = await get(`/users/${userId}/tweets`, params);
    usage.postReads += page.data?.length ?? 0;
    out.push(...parsePage(page, ownHandle));
    token = page.meta?.next_token;
  } while (token);
  return out;
}

/** 投稿IDを指定して最新の指標を取り直す(100件ずつ) */
export async function tweetsByIds(ids: string[], ownHandle: string): Promise<ParsedPost[]> {
  const out: ParsedPost[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const page = await get('/tweets', {
      ids: ids.slice(i, i + 100).join(','),
      'tweet.fields': TWEET_FIELDS,
      'media.fields': MEDIA_FIELDS,
      'user.fields': 'username',
      expansions: EXPANSIONS,
    });
    usage.postReads += page.data?.length ?? 0;
    out.push(...parsePage(page, ownHandle));
  }
  return out;
}

/** キーワード検索(直近7日のみ)。max 件で打ち切って費用を抑える */
export async function searchRecent(
  word: string,
  sinceId: string | null,
  max: number,
): Promise<{ posts: (ParsedPost & { author: string })[]; newestId: string | null }> {
  const params: Record<string, string> = {
    query: `"${word.replace(/"/g, '')}" -is:retweet`,
    max_results: String(Math.min(100, Math.max(10, max))),
    'tweet.fields': 'created_at,public_metrics,author_id,entities',
    expansions: 'author_id',
    'user.fields': 'username',
  };
  if (sinceId) params.since_id = sinceId;
  const page = await get('/tweets/search/recent', params);
  usage.postReads += page.data?.length ?? 0;
  const users = new Map((page.includes?.users ?? []).map((u) => [u.id, u.username.toLowerCase()]));
  const posts = parsePage(page)
    .slice(0, max)
    .map((p) => ({ ...p, author: (p.authorId && users.get(p.authorId)) || 'unknown' }));
  return { posts, newestId: page.meta?.newest_id ?? null };
}
