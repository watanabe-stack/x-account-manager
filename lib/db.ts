import postgres from 'postgres';

declare global {
  // 開発中のホットリロードで接続が増えないように使い回す
  var __sql: ReturnType<typeof postgres> | undefined;
}

export function sql() {
  if (!globalThis.__sql) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL が設定されていません');
    // Supabaseのトランザクションプーラー(6543番)ではprepareを使えない
    globalThis.__sql = postgres(url, { prepare: false, max: 5, idle_timeout: 20, onnotice: () => {} });
  }
  return globalThis.__sql;
}
