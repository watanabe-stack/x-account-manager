import Link from 'next/link';
import { headers } from 'next/headers';
import { appUrl, setupStatus } from '@/lib/setup';
import { disableHourlyAction, enableHourlyAction, saveMailAction, saveXTokenAction } from '../actions';

export const dynamic = 'force-dynamic';

const Mark = ({ ok }: { ok: boolean }) => (
  <span className={ok ? 'good' : 'bad'} style={{ fontWeight: 700, marginRight: 6 }}>{ok ? '✓ 完了' : '未設定'}</span>
);

export default async function Setup({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const s = await setupStatus();
  const url = appUrl((await headers()).get('host'));
  const ext = { target: '_blank', rel: 'noreferrer' } as const;
  return (
    <>
      <div className="title"><h2>初期設定</h2></div>
      <div className="cs" style={{ marginBottom: 12 }}>
        上から順に「未設定」を埋めていけば使えるようになります。入れたキーはこの画面にも表示されません。公開URL: <b>{url ?? '-'}</b>
      </div>

      <section className="card">
        <div className="ct"><Mark ok={s.dbOk} />データベース</div>
        <div className="cs">
          {s.dbOk ? 'つながっています。表(テーブル)も自動で用意しました。' : s.db ? `接続に失敗しました: ${s.dbError}` : 'Vercel の Storage タブで Supabase をつなぎ、Redeploy してください。'}
        </div>
      </section>

      <section className="card">
        <div className="ct"><Mark ok={s.password && s.cronSecret} />パスワードと自動収集の合言葉</div>
        <div className="cs">
          {s.password ? 'パスワード保護: 有効(ユーザー名は APP_USER、未設定なら admin)。' : 'APP_PASSWORD が未設定です。'}
          {s.cronSecret ? ' 毎朝の自動収集: 有効。' : ' CRON_SECRET が未設定のため、毎朝の自動収集が動きません。Vercel の Settings → Environment Variables で追加し Redeploy してください。'}
        </div>
      </section>

      <section className="card">
        <div className="ct"><Mark ok={s.xToken} />X(旧Twitter)のトークン</div>
        <div className="cs">
          <a href="https://console.x.com" {...ext}>X Developer Console</a> の「Apps」→ 作ったアプリ →「Keys and tokens」の <b>Bearer Token</b> をコピーして貼り付け、保存を押してください。保存するとすぐに接続を確認します。
        </div>
        {sp.x && <div className={`cs ${sp.x === 'ok' ? 'good' : 'bad'}`} role="status">{sp.msg}</div>}
        {s.dbOk && (
          <form action={saveXTokenAction} className="form pad">
            <label style={{ flex: '1 1 320px' }}>Bearer Token<input className="input" name="value" type="password" autoComplete="new-password" data-1p-ignore data-lpignore="true" placeholder={s.xToken ? '設定済み(入れ直すときだけ貼り付け)' : 'AAAA…'} required /></label>
            <button className="btn">保存して確認</button>
          </form>
        )}
      </section>

      <section className="card">
        <div className="ct"><Mark ok={s.hourly} />1時間ごとの収集(初速・アラート用)</div>
        <div className="cs">ボタンを押すと、Supabase の予約実行に「1時間ごとにこのアプリを起こす」設定を登録します。毎朝の収集だけでよければ不要です。</div>
        {sp.hourly && sp.msg && <div className={`cs ${sp.hourly === 'ok' ? 'good' : 'bad'}`} role="status">{sp.msg}</div>}
        {s.dbOk && s.cronSecret && (
          <form action={s.hourly ? disableHourlyAction : enableHourlyAction} className="form pad">
            <button className={s.hourly ? 'btn ghost' : 'btn'}>{s.hourly ? '1時間ごとの収集を止める' : '1時間ごとの収集を有効にする'}</button>
          </form>
        )}
      </section>

      <section className="card">
        <div className="ct"><Mark ok={s.mail} />メール配信(レポート自動送信を使うときだけ)</div>
        <div className="cs">
          <a href="https://resend.com/signup" {...ext}>Resend</a> に登録 →「API Keys」→「Create API Key」で出たキーを貼り付け。送信元は、Resend の「Domains」で確認した独自ドメインのアドレス(例: report@あなたのドメイン)にします。
        </div>
        {sp.mail && <div className="cs good" role="status">保存しました</div>}
        {s.dbOk && (
          <form action={saveMailAction} className="form pad">
            <label style={{ flex: '1 1 260px' }}>Resend の API Key<input className="input" name="key" type="password" autoComplete="new-password" data-1p-ignore data-lpignore="true" placeholder={s.mail ? '設定済み' : 're_…'} /></label>
            <label style={{ flex: '1 1 220px' }}>送信元アドレス<input className="input" name="from" type="email" placeholder="report@example.com" /></label>
            <button className="btn">保存</button>
          </form>
        )}
      </section>

      {s.dbOk && (
        <div className="cs">
          設定が終わったら <Link href="/settings">アカウントの登録</Link> へ。登録した翌朝6時から記録が始まります。
        </div>
      )}
    </>
  );
}
