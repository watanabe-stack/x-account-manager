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
    return u.toString();
  } catch {
    return raw;
  }
}

export function sql() {
  if (!globalThis.__sql) {
    const url = databaseUrl();
    if (!url) throw new Error('データベースがつながっていません(DATABASE_URL / POSTGRES_URL)');
    // Supabaseのトランザクションプーラー(6543番)ではprepareを使えない
    globalThis.__sql = postgres(url, { prepare: false, max: 5, idle_timeout: 20, onnotice: () => {} });
  }
  return globalThis.__sql;
}

/** 表(テーブル)がなければ作る。何度実行しても安全。起動時に1回だけ走る */
export function ensureSchema() {
  if (!globalThis.__schemaReady) {
    const file = path.join(process.cwd(), 'db', 'schema.sql');
    globalThis.__schemaReady = sql()
      .unsafe(readFileSync(file, 'utf8'))
      .then(() => undefined)
      .catch((e) => {
        globalThis.__schemaReady = undefined;
        throw e;
      });
  }
  return globalThis.__schemaReady;
}
