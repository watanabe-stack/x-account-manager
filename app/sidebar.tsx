'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

type A = { handle: string; name: string | null; comp: boolean; client: number | null };
type C = { id: number; name: string };

const KEY = 'x-app.client';

/**
 * 左のメニュー。
 * 管理者用: 上でクライアントを切り替えると、そのクライアントのアカウントだけが並ぶ。
 * viewerBase があるときはクライアント用(閲覧専用): 渡されたアカウント(そのクライアントの管理アカウント)だけを出す。
 */
export function Sidebar({ accounts, clients = [], viewerBase }: { accounts: A[]; clients?: C[]; viewerBase?: string }) {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [remembered, setRemembered] = useState<number | null>(null);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    const v = Number(localStorage.getItem(KEY));
    if (v) setRemembered(v);
  }, []);

  const home = viewerBase ?? '/';
  const href = (h: string) => (viewerBase ? `${viewerBase}/${h}` : `/accounts/${h}`);
  const current = accounts.find((a) => path === href(a.handle));

  // いま見ているクライアント: クライアントのページ → 開いているアカウントの持ち主 → 前回選んだもの → 最初のもの
  const fromPath = /^\/clients\/(\d+)/.exec(path)?.[1];
  const clientId = viewerBase ? null
    : (fromPath ? Number(fromPath) : null) ?? current?.client ?? (clients.some((c) => c.id === remembered) ? remembered : null) ?? clients[0]?.id ?? null;
  useEffect(() => {
    if (clientId) localStorage.setItem(KEY, String(clientId));
  }, [clientId]);
  const client = clients.find((c) => c.id === clientId) ?? null;

  const item = (a: A) => {
    const to = href(a.handle);
    return (
      <Link key={a.handle} href={to} className={path === to ? 'on' : ''}>
        <b style={{ fontWeight: 500 }}>{a.name ?? '@' + a.handle}</b>
        <small>@{a.handle}</small>
      </Link>
    );
  };
  const label = current ? current.name ?? '@' + current.handle : path === home ? (viewerBase ? 'アカウント一覧' : '全クライアント') : client?.name ?? 'メニュー';

  if (viewerBase) {
    return (
      <nav className={`side${open ? ' open' : ''}`} aria-label="アカウント">
        <button type="button" className="side-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span>{label}</span><span aria-hidden>{open ? '▲' : '▼'}</span>
        </button>
        <div className="side-list">
          <Link href={home} className={path === home ? 'on' : ''} style={{ fontWeight: 700 }}>アカウント一覧</Link>
          <div className="group">アカウント({accounts.length})</div>
          {accounts.map(item)}
        </div>
      </nav>
    );
  }

  const mine = accounts.filter((a) => a.client === clientId);
  const own = mine.filter((a) => !a.comp), comps = mine.filter((a) => a.comp);
  const unassigned = accounts.filter((a) => a.client == null);
  return (
    <nav className={`side${open ? ' open' : ''}`} aria-label="アカウント">
      <button type="button" className="side-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>{label}</span><span aria-hidden>{open ? '▲' : '▼'}</span>
      </button>
      <div className="side-list">
        <div className="client-switch">
          <label htmlFor="client-select">クライアント</label>
          {clients.length ? (
            <select id="client-select" className="input" value={clientId ?? ''} onChange={(e) => router.push(`/clients/${e.target.value}`)}>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          ) : <div className="sub" style={{ fontSize: 13 }}>まだありません</div>}
          <Link href="/clients" className="add" style={{ padding: '4px 0' }}>＋ クライアントを追加・管理</Link>
        </div>
        {client && (
          <>
            <Link href={`/clients/${client.id}`} className={path === `/clients/${client.id}` ? 'on' : ''} style={{ fontWeight: 700 }}>
              {client.name} の概要
            </Link>
            <Link href={`/playbook?client=${client.id}`} className={path === '/playbook' ? 'on' : ''}>店舗間の横展開</Link>
            <div className="group">管理アカウント({own.length})</div>
            {own.length ? own.map(item) : <Link href={`/clients/${client.id}`} className="add">＋ 管理アカウントを登録</Link>}
            <div className="group">競合・ベンチマーク({comps.length})</div>
            {comps.length ? comps.map(item) : <Link href={`/clients/${client.id}`} className="add">＋ 競合を登録</Link>}
          </>
        )}
        {unassigned.length > 0 && (
          <>
            <div className="group">未割り当て({unassigned.length})</div>
            {unassigned.map(item)}
          </>
        )}
        <div className="group" style={{ marginTop: 12 }}>全体</div>
        <Link href="/" className={path === '/' ? 'on' : ''} style={{ color: 'var(--muted)' }}>全クライアントの一覧</Link>
        <Link href="/settings" className={path === '/settings' ? 'on' : ''} style={{ color: 'var(--muted)' }}>全アカウント・利用料金・ロゴ</Link>
        <Link href="/setup" className={path === '/setup' ? 'on' : ''} style={{ color: 'var(--muted)' }}>初期設定</Link>
      </div>
    </nav>
  );
}
