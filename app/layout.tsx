import type { Metadata } from 'next';
import Link from 'next/link';
import { listAccounts, lastRun, monthUsage } from '@/lib/queries';
import { jst } from '@/lib/format';
import { Sidebar } from './sidebar';
import './globals.css';

export const metadata: Metadata = { title: 'X アカウント一元管理' };
export const dynamic = 'force-dynamic';

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [accounts, run, use] = await Promise.all([listAccounts(), lastRun(), monthUsage()]);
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
          <span className="meta">
            公開情報のみ ・ 最終収集 {run?.finished_at ? jst(run.finished_at) : 'まだありません'} ・ 今月のAPI概算 ${use.usd.toFixed(2)}
            {run?.error ? <span className="bad"> ・ 前回の収集でエラーあり</span> : null}
          </span>
        </header>
        <div className="shell">
          <Sidebar accounts={accounts.map((a) => ({ handle: a.handle, name: a.name, comp: a.is_competitor }))} />
          <main className="main">{children}</main>
        </div>
      </body>
    </html>
  );
}
