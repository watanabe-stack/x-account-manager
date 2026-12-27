import { dailyUsage, getBrand, listAccounts, listClients, monthUsage } from '@/lib/queries';
import Link from 'next/link';
import { deleteAccountAction, saveBrandAction, updateAccountAction } from '../actions';

export const dynamic = 'force-dynamic';

export default async function Settings({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const [accounts, use, brand, daily, clients] = await Promise.all([listAccounts(), monthUsage(), getBrand(), dailyUsage(), listClients()]);
  return (
    <>
      <div className="title"><h2>全アカウント・利用料金・ロゴ</h2></div>
      <section className="card">
        <div className="ct">アカウントの登録</div>
        <div className="cs">アカウントの登録と、クライアント用の閲覧リンクは、<Link href="/clients">クライアント</Link>ごとのページで行います。</div>
      </section>
      <section className="card">
        <div className="ct">登録済みの全アカウント({accounts.length})</div>
        <div className="cs">種類やクライアントを変えたら「変更」を押してください。削除すると、そのアカウントの記録もすべて消えます</div>
        <div className="scroll">
          <table>
            <tbody>
              {accounts.map((a) => (
                <tr key={a.id}>
                  <td>{a.name ?? '-'} <div className="sub">@{a.handle}</div></td>
                  <td>
                    <form action={updateAccountAction} className="form" style={{ gap: 6, alignItems: 'center', flexWrap: 'nowrap' }}>
                      <input type="hidden" name="id" value={a.id} />
                      <select className="input" name="competitor" defaultValue={a.is_competitor ? '1' : '0'} aria-label="種類">
                        <option value="0">管理アカウント</option>
                        <option value="1">競合・ベンチマーク</option>
                      </select>
                      <select className="input" name="client" defaultValue={a.client_id ? String(a.client_id) : ''} aria-label="クライアント">
                        {clients.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                        <option value="">(未割り当て)</option>
                      </select>
                      <button className="btn ghost">変更</button>
                    </form>
                  </td>
                  <td className="n">
                    <form action={deleteAccountAction}>
                      <input type="hidden" name="id" value={a.id} />
                      <button className="btn ghost">削除</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="card">
        <div className="ct">レポートのロゴと社名</div>
        <div className="cs">PDF・PowerPointのレポートの左上に入ります。PNGかJPEG、1MBまで</div>
        {sp.saved && <div className="cs good" role="status">保存しました</div>}
        {sp.logo === 'invalid' && <div className="cs bad" role="status">ロゴはPNGかJPEGの1MBまでの画像にしてください</div>}
        <form action={saveBrandAction} className="form pad">
          <label style={{ flex: '1 1 220px' }}>社名<input className="input" name="company" defaultValue={brand.company_name ?? ''} placeholder="例:○○コンサルティング" /></label>
          <label>ロゴ画像<input className="input" type="file" name="logo" accept="image/png,image/jpeg" /></label>
          {brand.has_logo && (
            <>
              <img src="/api/logo" alt="現在のロゴ" style={{ height: 40, maxWidth: 160, objectFit: 'contain', border: '1px solid var(--line)', borderRadius: 6, padding: 4 }} />
              <label style={{ flexDirection: 'row', alignItems: 'center', minHeight: 40 }}><input type="checkbox" name="removeLogo" /> ロゴを外す</label>
            </>
          )}
          <button className="btn">保存</button>
        </form>
      </section>
      <section className="card">
        <div className="ct">今月のAPI利用(概算)</div>
        <div className="cs">X Developer Console の請求額が正確な値です。ここは収集の記録からの目安です(同じ投稿を同じ日に何度取っても、Xの請求は1回分のため、実際はこれより安くなることがあります)</div>
        <div className="stats">
          <div className="stat"><div className="l">投稿の取得</div><div className="v">{use.posts.toLocaleString('ja-JP')} 件</div></div>
          <div className="stat"><div className="l">ユーザーの取得</div><div className="v">{use.users.toLocaleString('ja-JP')} 件</div></div>
          <div className="stat"><div className="l">概算</div><div className="v">${use.usd.toFixed(2)}</div></div>
        </div>
        <div className="ct" style={{ paddingTop: 8 }}>日別(直近14日)</div>
        {daily.length === 0 ? <div className="empty">まだ収集の記録がありません</div> : (
          <table>
            <thead><tr><th>日付</th><th className="n">投稿の取得</th><th className="n">ユーザーの取得</th><th className="n">収集回数</th><th className="n">概算(ドル)</th><th className="n">概算(円・1ドル155円)</th></tr></thead>
            <tbody>
              {daily.map((d) => (
                <tr key={d.day}>
                  <td>{d.day}</td>
                  <td className="n">{d.posts.toLocaleString('ja-JP')}</td>
                  <td className="n">{d.users.toLocaleString('ja-JP')}</td>
                  <td className="n">{d.runs}</td>
                  <td className="n">${d.usd.toFixed(2)}</td>
                  <td className="n">{Math.round(d.usd * 155).toLocaleString('ja-JP')}円</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
