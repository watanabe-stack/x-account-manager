import Link from 'next/link';
import { listAccounts, listClients } from '@/lib/queries';
import { fmt } from '@/lib/format';
import { addClientAction } from '../actions';

export const dynamic = 'force-dynamic';

export default async function Clients({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const [clients, accounts] = await Promise.all([listClients(), listAccounts()]);
  const unassigned = accounts.filter((a) => a.client_id == null);
  return (
    <>
      <div className="title"><h2>クライアント</h2><span>クライアントごとに、アカウントと閲覧用リンクを分けて管理します</span></div>
      {sp.deleted && <div className="cs good" role="status" style={{ marginBottom: 12 }}>クライアントを削除しました。そのアカウントは「未割り当て」に移りました</div>}
      <section className="card">
        <div className="ct">クライアントを追加</div>
        <form action={addClientAction} className="form pad">
          <label style={{ flex: '1 1 260px' }}>クライアント名<input className="input" name="name" required placeholder="例:○○株式会社" /></label>
          <button className="btn">追加する</button>
        </form>
      </section>
      <section className="card">
        <div className="ct">クライアント一覧({clients.length})</div>
        <div className="scroll">
          <table>
            <thead><tr><th>クライアント</th><th className="n">管理アカウント</th><th className="n">競合・ベンチマーク</th><th className="n">インプ(30日)</th><th>閲覧用リンク</th></tr></thead>
            <tbody>
              {clients.map((c) => {
                const own = accounts.filter((a) => a.client_id === c.id && !a.is_competitor);
                const comp = accounts.filter((a) => a.client_id === c.id && a.is_competitor);
                return (
                  <tr key={c.id}>
                    <td><Link href={`/clients/${c.id}`} style={{ fontWeight: 600 }}>{c.name}</Link></td>
                    <td className="n">{own.length}</td>
                    <td className="n">{comp.length}</td>
                    <td className="n">{fmt(own.reduce((s, a) => s + a.imp30, 0))}</td>
                    <td>{c.view_token ? <span className="good">公開中</span> : <span className="sub">なし</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      {unassigned.length > 0 && (
        <section className="card">
          <div className="ct">未割り当てのアカウント({unassigned.length})</div>
          <div className="cs">どのクライアントにも入っていません。<Link href="/settings">アカウントの一覧</Link>で、クライアントを選んでください</div>
          <div className="pad">{unassigned.map((a) => <span key={a.id} className="tagchip rec">{a.name ?? '@' + a.handle}</span>)}</div>
        </section>
      )}
    </>
  );
}
