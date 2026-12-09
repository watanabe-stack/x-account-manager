import Link from 'next/link';
import { alerts, listAccounts } from '@/lib/queries';
import { fmt, pct, signedPct } from '@/lib/format';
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
  const [accounts, notes] = await Promise.all([listAccounts(), alerts()]);
  const own = accounts.filter((a) => !a.is_competitor);
  const total = own.reduce((s, a) => s + a.imp30, 0);
  return (
    <>
      <div className="title">
        <h2>全アカウント</h2>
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
      <section className="card">
        <div className="ct">アカウント比較(直近30日)</div>
        <div className="cs">インプは期間内に投稿された投稿の合計。競合は公開情報で同じ指標を表示</div>
        {accounts.length === 0 ? (
          <div className="empty">
            まだアカウントがありません。<Link href="/settings">アカウントの登録</Link>から追加してください。
          </div>
        ) : (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>アカウント</th><th className="n">インプ(7日)</th><th className="n">インプ(30日)</th><th className="n">前の30日比</th>
                  <th className="n">投稿数</th><th className="n">平均インプ/投稿</th><th className="n">エンゲージ率</th><th className="n">フォロワー</th><th className="n">フォロー</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((a) => {
                  const d = a.imp_prev30 ? a.imp30 / a.imp_prev30 - 1 : null;
                  return (
                    <tr key={a.id} style={a.is_competitor ? { background: '#fafbfc' } : undefined}>
                      <td>
                        <Link href={`/accounts/${a.handle}`} style={{ fontWeight: 500 }}>{a.name ?? '@' + a.handle}</Link>{' '}
                        {a.is_competitor && <span className="chip post">競合</span>}
                        <div className="sub">@{a.handle}</div>
                      </td>
                      <td className="n">{fmt(a.imp7)}</td>
                      <td className="n">{fmt(a.imp30)}</td>
                      <td className={`n ${d == null ? '' : d >= 0 ? 'good' : 'bad'}`}>{signedPct(d)}</td>
                      <td className="n">{a.posts30}</td>
                      <td className="n">{a.posts30 ? fmt(a.imp30 / a.posts30) : '-'}</td>
                      <td className="n">{a.imp30 ? pct(a.eng30 / a.imp30) : '-'}</td>
                      <td className="n">{fmt(a.followers)}</td>
                      <td className="n">{fmt(a.following)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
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
