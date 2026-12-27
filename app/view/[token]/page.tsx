import Link from 'next/link';
import { notFound } from 'next/navigation';
import { listAccounts } from '@/lib/queries';
import { inScope, resolveViewToken } from '@/lib/viewer';
import { fmt, pct, signedPct } from '@/lib/format';

export const dynamic = 'force-dynamic';

/** クライアント用: 管理アカウントの一覧(閲覧のみ) */
export default async function ViewHome({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const scope = await resolveViewToken(token);
  if (!scope) notFound();
  // このクライアントの管理アカウントだけ(他社のものは名前も数も出さない)
  const own = (await listAccounts()).filter((a) => inScope(scope, a));
  const total = own.reduce((s, a) => s + a.imp30, 0);
  return (
    <>
      <div className="title">
        <h2>{scope.name}</h2>
        <span>合計インプ(30日) {fmt(total)}</span>
      </div>
      <section className="card">
        <div className="ct">アカウント比較(直近30日)</div>
        <div className="cs">インプは期間内に投稿された投稿の合計。アカウント名を押すと詳しい数字が見られます</div>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>アカウント</th><th className="n">インプ(7日)</th><th className="n">インプ(30日)</th><th className="n">前の30日比</th>
                <th className="n">投稿数</th><th className="n">平均インプ/投稿</th><th className="n">エンゲージ率</th><th className="n">フォロワー</th><th className="n">フォロー</th>
              </tr>
            </thead>
            <tbody>
              {own.map((a) => {
                const d = a.imp_prev30 ? a.imp30 / a.imp_prev30 - 1 : null;
                return (
                  <tr key={a.id}>
                    <td>
                      <Link href={`/view/${token}/${a.handle}`} style={{ fontWeight: 500 }}>{a.name ?? '@' + a.handle}</Link>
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
      </section>
    </>
  );
}
