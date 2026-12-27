import type { Metadata } from 'next';
import Link from 'next/link';
import { listAccounts, lastRun, monthUsage } from '@/lib/queries';
import { databaseUrl, ensureSchema } from '@/lib/db';
import { getConfig } from '@/lib/config';
import { jst } from '@/lib/format';
import { headers } from 'next/headers';
import { Sidebar } from './sidebar';
import { inScope, resolveViewToken } from '@/lib/viewer';
import { listClients } from '@/lib/queries';
import './globals.css';

export const metadata: Metadata = { title: 'X アカウント一元管理' };
export const dynamic = 'force-dynamic';

async function load(): Promise<Loaded | 'nodb' | 'error'> {
  if (!databaseUrl()) return 'nodb';
  try {
    await ensureSchema();
    const [accounts, run, use, xToken, clients] = await Promise.all([listAccounts(), lastRun(), monthUsage(), getConfig('X_BEARER_TOKEN'), listClients()]);
    return { accounts, run, use, xToken: !!xToken, clients };
  } catch (e) {
    console.error(e);
    return 'error';
  }
}

type Loaded = { accounts: Awaited<ReturnType<typeof listAccounts>>; run: Awaited<ReturnType<typeof lastRun>>; use: Awaited<ReturnType<typeof monthUsage>>; xToken: boolean; clients: Awaited<ReturnType<typeof listClients>> };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const r = await load();
  const d = typeof r === 'string' ? null : r;
  // クライアント用の閲覧専用ページ(/view/…)は、管理用のメニューや設定を出さない
  const vt = (await headers()).get('x-viewer');
  const scope = vt != null && d ? await resolveViewToken(vt) : null;
  const viewer = vt != null && d ? (scope ? vt : '') : null;
  return (
    <html lang="ja">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700&display=swap" rel="stylesheet" />
        {viewer != null && <meta name="robots" content="noindex, nofollow" />}
        {viewer != null && <meta name="referrer" content="no-referrer" />}
      </head>
      <body>
        <header className="top">
          <h1>
            <Link href={viewer != null ? `/view/${viewer}` : '/'} style={{ color: 'inherit' }}>X アカウント一元管理</Link>
          </h1>
          {d && viewer != null && (
            <span className="meta">{scope ? `${scope.name} ・ ` : ''}閲覧専用 ・ 最終更新 {d.run?.finished_at ? jst(d.run.finished_at) : 'まだありません'}</span>
          )}
          {d && viewer == null && (
            <span className="meta">
              公開情報のみ ・ 最終収集 {d.run?.finished_at ? jst(d.run.finished_at) : 'まだありません'} ・ 今月のAPI概算 ${d.use.usd.toFixed(2)}
              {d.run?.error ? <span className="bad"> ・ 前回の収集でエラーあり</span> : null}
              {!d.xToken ? <> ・ <Link href="/setup" className="bad">初期設定が残っています</Link></> : null}
            </span>
          )}
        </header>
        {d ? (
          <div className="shell">
            {viewer != null ? (
              viewer && scope ? <Sidebar viewerBase={`/view/${viewer}`} accounts={d.accounts.filter((a) => inScope(scope, a)).map((a) => ({ handle: a.handle, name: a.name, comp: false, client: a.client_id }))} /> : <nav className="side" />
            ) : (
              <Sidebar clients={d.clients.map((c) => ({ id: c.id, name: c.name }))} accounts={d.accounts.map((a) => ({ handle: a.handle, name: a.name, comp: a.is_competitor, client: a.client_id }))} />
            )}
            <main className="main">{children}</main>
          </div>
        ) : r === 'error' ? (
          <main className="main" style={{ maxWidth: 640, margin: '40px auto' }}>
            <section className="card">
              <div className="ct">いま混み合っていて、データを読み込めませんでした</div>
              <div className="cs" style={{ lineHeight: 1.9 }}>
                設定の問題ではありません。30秒ほど待ってから、F5(再読み込み)を押してください。<br />
                何度やっても直らないときは、この画面をそのまま知らせてください。
              </div>
            </section>
          </main>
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
