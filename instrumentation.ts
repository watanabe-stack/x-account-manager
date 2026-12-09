// サーバー起動時に1回だけ実行される。データベースの表を自動で用意する(手作業のマイグレーション不要)。
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { databaseUrl, ensureSchema } = await import('./lib/db');
  if (!databaseUrl()) return;
  try {
    await ensureSchema();
  } catch (e) {
    console.error('データベースの準備に失敗しました', e);
  }
}
