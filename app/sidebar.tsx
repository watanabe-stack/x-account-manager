'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

type A = { handle: string; name: string | null; comp: boolean };

export function Sidebar({ accounts }: { accounts: A[] }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const current = accounts.find((a) => path === `/accounts/${a.handle}`);
  const item = (a: A) => {
    const href = `/accounts/${a.handle}`;
    return (
      <Link key={a.handle} href={href} className={path === href ? 'on' : ''}>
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
        <span>{current ? current.name ?? '@' + current.handle : path === '/' ? '全アカウント' : path === '/playbook' ? '店舗間の横展開' : 'メニュー'}</span>
        <span aria-hidden>{open ? '▲' : '▼'}</span>
      </button>
      <div className="side-list">
      <Link href="/" className={path === '/' ? 'on' : ''} style={{ fontWeight: 700 }}>
        全アカウント
      </Link>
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
      </div>
    </nav>
  );
}
