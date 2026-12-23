import postgres from 'postgres';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

declare global {
  // 開発中のホットリロードで接続が増えないように使い回す
  var __sql: ReturnType<typeof postgres> | undefined;
  var __schemaReady: Promise<void> | undefined;
}

/** 接続先。自分で入れた DATABASE_URL、なければ Vercel の Supabase 連携が入れる POSTGRES_URL */
export function databaseUrl() {
  const raw = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!raw) return null;
  // Supabase連携のURLに付く独自の目印(supa=...)はPostgresに渡すとエラーになるので外す
  try {
    const u = new URL(raw);
    u.searchParams.delete('supa');
    // Supabaseのトランザクションプーラー(6543番)は、同時に複数の問い合わせを送ると結果が入れ替わったり固まったりすることがある。
    // 同じ入口のセッションモード(5432番)を使うと安定する
    if (u.hostname.endsWith('pooler.supabase.com') && u.port === '6543') u.port = '5432';
    return u.toString();
  } catch {
    return raw;
  }
}

// 小数(numeric)と大きな整数(bigint)は文字列で返ってくるので、数値に直して受け取る
const OPTIONS = {
  prepare: false,
  onnotice: () => {},
  connect_timeout: 15,
  types: {
    numeric: { to: 1700, from: [1700], serialize: (x: unknown) => String(x), parse: (x: string) => Number(x) },
    bigint: { to: 20, from: [20], serialize: (x: unknown) => String(x), parse: (x: string) => Number(x) },
  },
};

export function sql() {
  if (!globalThis.__sql) {
    const url = databaseUrl();
    if (!url) throw new Error('データベースがつながっていません(DATABASE_URL / POSTGRES_URL)');
    // Supabaseのトランザクションプーラー(6543番)ではprepareを使えない
    // Supabaseのセッションモードは全体で同時15接続まで。画面を開くたびに起動するサーバーが増えても溢れないよう、
    // 1つあたり2本までにし、使っていない接続はすぐ返す
    globalThis.__sql = postgres(url, { ...OPTIONS, max: 2, idle_timeout: 5, max_lifetime: 120 });
  }
  return globalThis.__sql;
}

/**
 * 表(テーブル)がなければ作る。何度実行しても安全。
 * 同じ内容をすでに流してあれば何もしない(サーバーが同時にいくつも起動したとき、表の作り直しが重なって固まるのを防ぐ)。
 * 流すときも、データベース側の鍵で1つずつ順番に流す。
 */
export function ensureSchema() {
  if (!globalThis.__schemaReady) {
    const text = readFileSync(path.join(process.cwd(), 'db', 'schema.sql'), 'utf8');
    const hash = createHash('sha256').update(text).digest('hex').slice(0, 16);
    const once = postgres(databaseUrl()!, { ...OPTIONS, max: 1 });
    globalThis.__schemaReady = (async () => {
      const [{ t }] = await once`select to_regclass('public.app_meta') is not null as t`;
      if (t) {
        const [done] = await once`select 1 from app_meta where key = 'schema' and value = ${hash}`;
        if (done) return;
      }
      await once.begin(async (tx) => {
        await tx`select pg_advisory_xact_lock(724001)`;
        await tx`create table if not exists app_meta (key text primary key, value text not null)`;
        const [again] = await tx`select 1 from app_meta where key = 'schema' and value = ${hash}`;
        if (again) return;
        await tx.unsafe(text);
        await tx`insert into app_meta (key, value) values ('schema', ${hash}) on conflict (key) do update set value = excluded.value`;
      });
    })()
      .catch((e) => {
        globalThis.__schemaReady = undefined;
        throw e;
      })
      .finally(() => once.end({ timeout: 5 }));
  }
  return globalThis.__schemaReady;
}
