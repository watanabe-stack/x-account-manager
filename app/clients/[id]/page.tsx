import Link from 'next/link';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { getClient, listAccounts, listClients } from '@/lib/queries';
import { appUrl } from '@/lib/setup';
import { fmt } from '@/lib/format';
import { AccountTable } from '../../components/account-table';
import { CopyButton } from '../../components/copy-button';
import {
  addAccountAction, createClientLinkAction, deleteAccountAction, deleteClientAction, disableClientLinkAction, renameClientAction, updateAccountAction,
} from '../../actions';

export const dynamic = 'force-dynamic';

export default async function ClientPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const id = Number((await params).id);
  const sp = await searchParams;
  const [c, all, clients] = await Promise.all([getClient(id), listAccounts(), listClients()]);
  if (!c) notFound();
  const mine = all.filter((a) => a.client_id === id);
  const own = mine.filter((a) => !a.is_competitor);
  const viewUrl = c.view_token ? `${appUrl((await headers()).get('host')) ?? ''}/view/${c.view_token}` : null;
  return (
    <>
      <div className="title">
        <h2>{c.name}</h2>
        <span>管理アカウント {own.length} ・ 競合・ベンチマーク {mine.length - own.length} ・ 合計インプ(30日・管理) {fmt(own.reduce((s, a) => s + a.imp30, 0))}</span>
        <Link href={`/playbook?client=${id}`} className="btn ghost" style={{ marginLeft: 'auto' }}>店舗間の横展開を見る</Link>
      </div>
      {sp.msg && <div className="cs good" role="status" style={{ marginBottom: 12 }}>{sp.msg}</div>}

      <section className="card">
        <div className="ct">アカウント比較(直近30日)</div>
        <div className="cs">インプは期間内に投稿された投稿の合計。競合は公開情報で同じ指標を表示</div>
        {mine.length === 0 ? <div className="empty">まだアカウントがありません。下の「アカウントを登録」から追加してください。</div>
          : <AccountTable accounts={mine} hrefFor={(h) => `/accounts/${h}`} />}
      </section>

      <section className="card" id="viewer">
        <div className="ct">{c.name} 用の閲覧ページ</div>
        <div className="cs" style={{ lineHeight: 1.8 }}>
          このクライアントの管理アカウントの数字だけが見られます。他のクライアント、競合・ベンチマーク、編集、施策ログ、提案、設定は出ません。<br />
          パスワードは不要で、リンクを知っている人なら誰でも見られます。リンクはこのクライアントだけに送ってください。
        </div>
        <div className="pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {viewUrl ? (
            <>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <input className="input" readOnly value={viewUrl} style={{ flex: '1 1 360px', fontSize: 13 }} aria-label="閲覧ページのリンク" />
                <CopyButton text={viewUrl} />
                <a className="btn ghost" href={viewUrl} target="_blank" rel="noreferrer">開いて確かめる</a>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <form action={createClientLinkAction}><input type="hidden" name="id" value={id} /><button className="btn ghost">リンクを作り直す(前のリンクは使えなくなる)</button></form>
                <form action={disableClientLinkAction}><input type="hidden" name="id" value={id} /><button className="btn ghost">閲覧ページを止める</button></form>
              </div>
            </>
          ) : (
            <form action={createClientLinkAction}><input type="hidden" name="id" value={id} /><button className="btn">閲覧用のリンクを作る</button></form>
          )}
        </div>
      </section>

      <section className="card">
        <div className="ct">アカウントを登録</div>
        <div className="cs">@名かURLを入れてください。1行に1つずつ、まとめて貼り付けても登録できます。翌朝の収集から記録が始まります(初回は過去30日分の投稿を取得)。他のクライアントに入っているアカウントを入れると、こちらに移ります</div>
        <form action={addAccountAction} className="form pad">
          <input type="hidden" name="client" value={id} />
          <label style={{ flex: '1 1 220px' }}>
            @名またはURL
            <textarea className="input" name="handle" rows={3} placeholder={'@example\nhttps://x.com/example2'} required style={{ resize: 'vertical' }} />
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
        <div className="ct">このクライアントのアカウント({mine.length})</div>
        <div className="cs">種類やクライアントを変えたら「変更」を押してください。削除すると、そのアカウントの記録もすべて消えます</div>
        {mine.length === 0 ? <div className="empty">まだありません</div> : (
          <div className="scroll">
            <table>
              <tbody>
                {mine.map((a) => (
                  <tr key={a.id}>
                    <td>{a.name ?? '-'} <div className="sub">@{a.handle}</div></td>
                    <td>
                      <form action={updateAccountAction} className="form" style={{ gap: 6, alignItems: 'center', flexWrap: 'nowrap' }}>
                        <input type="hidden" name="id" value={a.id} />
                        <input type="hidden" name="back" value={id} />
                        <select className="input" name="competitor" defaultValue={a.is_competitor ? '1' : '0'} aria-label="種類">
                          <option value="0">管理アカウント</option>
                          <option value="1">競合・ベンチマーク</option>
                        </select>
                        <select className="input" name="client" defaultValue={String(id)} aria-label="クライアント">
                          {clients.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                          <option value="">(未割り当て)</option>
                        </select>
                        <button className="btn ghost">変更</button>
                      </form>
                    </td>
                    <td className="n">
                      <form action={deleteAccountAction}>
                        <input type="hidden" name="id" value={a.id} />
                        <input type="hidden" name="back" value={id} />
                        <button className="btn ghost">削除</button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <div className="ct">クライアントの名前・削除</div>
        <form action={renameClientAction} className="form pad">
          <input type="hidden" name="id" value={id} />
          <label style={{ flex: '1 1 260px' }}>クライアント名<input className="input" name="name" defaultValue={c.name} required /></label>
          <button className="btn">名前を変える</button>
        </form>
        <details className="pad" style={{ paddingTop: 0 }}>
          <summary className="sub" style={{ cursor: 'pointer' }}>このクライアントを削除する</summary>
          <div className="cs">クライアントを削除しても、アカウントと記録は消えません(「未割り当て」に移ります)。閲覧用リンクは使えなくなります</div>
          <form action={deleteClientAction} style={{ marginTop: 8 }}>
            <input type="hidden" name="id" value={id} />
            <button className="btn ghost">削除する</button>
          </form>
        </details>
      </section>
    </>
  );
}
