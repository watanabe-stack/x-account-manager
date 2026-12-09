import postgres from 'postgres';
import { readFileSync } from 'node:fs';
import path from 'node:path';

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
    globalThis.__sql = postgres(url, { ...OPTIONS, max: 3, idle_timeout: 20 });
  }
  return globalThis.__sql;
}

/** 表(テーブル)がなければ作る。何度実行しても安全。起動時に1回だけ走る */
export function ensureSchema() {
  if (!globalThis.__schemaReady) {
    const file = path.join(process.cwd(), 'db', 'schema.sql');
    // 表づくりは専用の接続で行う。普段の接続と混ざると、同時に走った別の問い合わせの結果が崩れることがある
    const once = postgres(databaseUrl()!, { ...OPTIONS, max: 1 });
    globalThis.__schemaReady = once
      .unsafe(readFileSync(file, 'utf8'))
      .then(() => undefined)
      .catch((e) => {
        globalThis.__schemaReady = undefined;
        throw e;
      })
      .finally(() => once.end({ timeout: 5 }));
  }
  return globalThis.__schemaReady;
}
