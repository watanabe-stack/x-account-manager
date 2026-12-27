import Link from 'next/link';
import { alerts, listAccounts, listClients } from '@/lib/queries';
import { fmt } from '@/lib/format';
import { AccountTable } from './components/account-table';
import { collectNowAction } from './actions';
import { CollectButton } from './components/collect-button';

export const dynamic = 'force-dynamic';
// 「今すぐ収集」は時間がかかるので長めに待つ
export const maxDuration = 300;

const ALERT_CHIP: Record<string, [string, string]> = {
  surge: ['急伸', 'mention'],
  drop: ['下降', 'quote'],
  negative: ['否定的な口コミ', 'negative'],
  measure: ['答え合わせ', 'reply'],
};

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const [accounts, notes, clients] = await Promise.all([listAccounts(), alerts(), listClients()]);
  const own = accounts.filter((a) => !a.is_competitor);
  const total = own.reduce((s, a) => s + a.imp30, 0);
  return (
    <>
      <div className="title">
        <h2>全クライアント</h2>
        <span>合計インプ(30日・管理アカウント) {fmt(total)}</span>
        <form action={collectNowAction} style={{ marginLeft: 'auto' }}>
          <CollectButton />
        </form>
      </div>
      {sp.collected && <div className={`cs ${sp.collected.startsWith('収集しました') ? 'good' : 'bad'}`} role="status" style={{ marginBottom: 12 }}>{sp.collected}</div>}
      {notes.length > 0 && (
        <section className="card alerts" aria-label="お知らせ">
          <div className="ct">お知らせ({notes.length})</div>
          {notes.slice(0, 3).map((n, i) => <AlertRow key={i} n={n} />)}
          {notes.length > 3 && (
            <details>
              <summary>ほか {notes.length - 3} 件を見る</summary>
              {notes.slice(3).map((n, i) => <AlertRow key={i} n={n} />)}
            </details>
          )}
        </section>
      )}
      {accounts.length === 0 && (
        <section className="card">
          <div className="empty">まだアカウントがありません。<Link href="/clients">クライアント</Link>を追加して、アカウントを登録してください。</div>
        </section>
      )}
      {[...clients.map((c) => ({ key: String(c.id), title: c.name, href: `/clients/${c.id}`, rows: accounts.filter((a) => a.client_id === c.id) })),
        { key: 'none', title: '未割り当て', href: '/settings', rows: accounts.filter((a) => a.client_id == null) }]
        .filter((g) => g.rows.length > 0)
        .map((g) => (
          <section className="card" key={g.key}>
            <div className="ct"><Link href={g.href} style={{ color: 'inherit' }}>{g.title}</Link>(直近30日)</div>
            <div className="cs">合計インプ(管理アカウント) {fmt(g.rows.filter((a) => !a.is_competitor).reduce((s, a) => s + a.imp30, 0))} ・ 競合は公開情報で同じ指標を表示</div>
            <AccountTable accounts={g.rows} hrefFor={(h) => `/accounts/${h}`} />
          </section>
        ))}
    </>
  );
}

function AlertRow({ n }: { n: Awaited<ReturnType<typeof alerts>>[number] }) {
  return (
    <Link className="alert" href={`/accounts/${n.handle}?tab=${n.tab}`}>
      <span className={`chip ${ALERT_CHIP[n.kind][1]}`}>{ALERT_CHIP[n.kind][0]}</span>
      <b style={{ fontWeight: 500 }}>{n.name}</b>
      <span>{n.text}</span>
    </Link>
  );
}
