import type { Metadata } from 'next';
import Link from 'next/link';
import { listAccounts, lastRun, monthUsage } from '@/lib/queries';
import { databaseUrl, ensureSchema } from '@/lib/db';
import { getConfig } from '@/lib/config';
import { jst } from '@/lib/format';
import { Sidebar } from './sidebar';
import './globals.css';

export const metadata: Metadata = { title: 'X アカウント一元管理' };
export const dynamic = 'force-dynamic';

async function load() {
  if (!databaseUrl()) return null;
  try {
    await ensureSchema();
    const [accounts, run, use, xToken] = await Promise.all([listAccounts(), lastRun(), monthUsage(), getConfig('X_BEARER_TOKEN')]);
    return { accounts, run, use, xToken: !!xToken };
  } catch (e) {
    console.error(e);
    return null;
  }
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const d = await load();
  return (
    <html lang="ja">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700&display=swap" rel="stylesheet" />
      </head>
      <body>
        <header className="top">
          <h1>
            <Link href="/" style={{ color: 'inherit' }}>X アカウント一元管理</Link>
          </h1>
          {d && (
            <span className="meta">
              公開情報のみ ・ 最終収集 {d.run?.finished_at ? jst(d.run.finished_at) : 'まだありません'} ・ 今月のAPI概算 ${d.use.usd.toFixed(2)}
              {d.run?.error ? <span className="bad"> ・ 前回の収集でエラーあり</span> : null}
              {!d.xToken ? <> ・ <Link href="/setup" className="bad">初期設定が残っています</Link></> : null}
            </span>
          )}
        </header>
        {d ? (
          <div className="shell">
            <Sidebar accounts={d.accounts.map((a) => ({ handle: a.handle, name: a.name, comp: a.is_competitor }))} />
            <main className="main">{children}</main>
          </div>
        ) : (
          <main className="main" style={{ maxWidth: 640, margin: '40px auto' }}>
            <section className="card">
              <div className="ct">データベースがまだつながっていません</div>
              <div className="cs" style={{ lineHeight: 1.9 }}>
                1. Vercel でこのプロジェクトを開き、上の「Storage」タブを押す<br />
                2. 「Supabase」の「Create」を押し、そのまま「Continue」「Create」と進む<br />
                3. 「Connect Project」でこのプロジェクトを選んで「Connect」<br />
                4. 「Deployments」タブ → いちばん上の行の「…」→「Redeploy」<br />
                数分後にこの画面を再読み込みすると使えるようになります。
              </div>
            </section>
          </main>
        )}
      </body>
    </html>
  );
}
