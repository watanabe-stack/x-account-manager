'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

type A = { handle: string; name: string | null; comp: boolean };

/** viewerBase があるときはクライアント用(閲覧専用): 管理アカウントだけを出し、登録・設定のリンクは出さない */
export function Sidebar({ accounts, viewerBase }: { accounts: A[]; viewerBase?: string }) {
  const home = viewerBase ?? '/';
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const href = (h: string) => (viewerBase ? `${viewerBase}/${h}` : `/accounts/${h}`);
  const current = accounts.find((a) => path === href(a.handle));
  const item = (a: A) => {
    const to = href(a.handle);
    return (
      <Link key={a.handle} href={to} className={path === to ? 'on' : ''}>
        <b style={{ fontWeight: 500 }}>{a.name ?? '@' + a.handle}</b>
        <small>@{a.handle}</small>
      </Link>
    );
  };
  const own = accounts.filter((a) => !a.comp);
  const comps = accounts.filter((a) => a.comp);
  return (
    <nav className={`side${open ? ' open' : ''}`} aria-label="アカウント">
      <button type="button" className="side-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>{current ? current.name ?? '@' + current.handle : path === home ? '全アカウント' : path === '/playbook' ? '店舗間の横展開' : 'メニュー'}</span>
        <span aria-hidden>{open ? '▲' : '▼'}</span>
      </button>
      <div className="side-list">
      <Link href={home} className={path === home ? 'on' : ''} style={{ fontWeight: 700 }}>
        全アカウント
      </Link>
      {viewerBase ? (
        <>
          <div className="group">アカウント({own.length})</div>
          {own.map(item)}
        </>
      ) : (
        <>
          <Link href="/playbook" className={path === '/playbook' ? 'on' : ''}>
            店舗間の横展開
          </Link>
          <div className="group">管理アカウント({own.length})</div>
          {own.length ? own.map(item) : <Link href="/settings" className="add">＋ 管理アカウントを登録</Link>}
          <div className="group">競合・ベンチマーク(観測のみ)</div>
          {comps.length ? comps.map(item) : <Link href="/settings" className="add">＋ 競合を登録</Link>}
          <Link href="/settings" className={path === '/settings' ? 'on' : ''} style={{ marginTop: 12, color: 'var(--muted)' }}>
            アカウントの登録・削除
          </Link>
          <Link href="/setup" className={path === '/setup' ? 'on' : ''} style={{ color: 'var(--muted)' }}>
            初期設定
          </Link>
        </>
      )}
      </div>
    </nav>
  );
}
