import { dailyUsage, getBrand, listAccounts, monthUsage } from '@/lib/queries';
import { headers } from 'next/headers';
import { addAccountAction, createViewLinkAction, deleteAccountAction, disableViewLinkAction, saveBrandAction } from '../actions';
import { getViewToken } from '@/lib/viewer';
import { appUrl } from '@/lib/setup';
import { CopyButton } from '../components/copy-button';

export const dynamic = 'force-dynamic';

export default async function Settings({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const [accounts, use, brand, daily, vt] = await Promise.all([listAccounts(), monthUsage(), getBrand(), dailyUsage(), getViewToken()]);
  const viewUrl = vt ? `${appUrl((await headers()).get('host')) ?? ''}/view/${vt}` : null;
  return (
    <>
      <div className="title"><h2>アカウントの登録・削除</h2></div>
      <section className="card" id="viewer">
        <div className="ct">クライアント用の閲覧ページ</div>
        <div className="cs" style={{ lineHeight: 1.8 }}>
          管理アカウントの数字だけを見られるページです。競合・ベンチマーク、登録や削除、タグ付け、施策ログ、提案(今週やること)、設定は出ません。<br />
          パスワードは不要で、リンクを知っている人なら誰でも見られます。リンクはクライアントだけに送ってください。
        </div>
        {sp.view === 'new' && <div className="cs good" role="status">新しいリンクを作りました。前のリンクはもう開けません</div>}
        {sp.view === 'off' && <div className="cs good" role="status">閲覧ページを止めました。リンクはもう開けません</div>}
        <div className="pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {viewUrl ? (
            <>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <input className="input" readOnly value={viewUrl} style={{ flex: '1 1 360px', fontSize: 13 }} aria-label="閲覧ページのリンク" />
                <CopyButton text={viewUrl} />
                <a className="btn ghost" href={viewUrl} target="_blank" rel="noreferrer">開いて確かめる</a>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <form action={createViewLinkAction}><button className="btn ghost">リンクを作り直す(前のリンクは使えなくなる)</button></form>
                <form action={disableViewLinkAction}><button className="btn ghost">閲覧ページを止める</button></form>
              </div>
            </>
          ) : (
            <form action={createViewLinkAction}><button className="btn">閲覧用のリンクを作る</button></form>
          )}
        </div>
      </section>
      <section className="card">
        <div className="ct">アカウントを登録</div>
        <div className="cs">公開アカウントの@名かURLを入れてください。1行に1つずつ、まとめて貼り付けても登録できます。翌朝の収集から記録が始まります(初回は過去30日分の投稿を取得)</div>
        {sp.added && <div className="cs good" role="status">{sp.added} 件を登録しました</div>}
        <form action={addAccountAction} className="form pad">
          <label style={{ flex: '1 1 220px' }}>
            @名またはURL
            <textarea className="input" name="handle" rows={4} placeholder={'@example\nhttps://x.com/example2'} required style={{ resize: 'vertical' }} />
          </label>
          <label>
            種類
            <select className="input" name="competitor" defaultValue="0">
              <option value="0">管理アカウント</option>
              <option value="1">競合・ベンチマーク</option>
            </select>
          </label>
          <button className="btn">登録</button>
        </form>
      </section>
      <section className="card">
        <div className="ct">登録済み({accounts.length})</div>
        <div className="cs">削除すると、そのアカウントの記録もすべて消えます</div>
        <table>
          <tbody>
            {accounts.map((a) => (
              <tr key={a.id}>
                <td>{a.name ?? '-'} <span className="sub">@{a.handle}</span></td>
                <td>{a.is_competitor ? '競合・ベンチマーク' : '管理アカウント'}</td>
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
