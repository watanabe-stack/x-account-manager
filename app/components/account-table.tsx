import Link from 'next/link';
import type { AccountRow } from '@/lib/queries';
import { fmt, pct, signedPct } from '@/lib/format';

/** アカウント比較の表(直近30日)。全アカウント・クライアント別・閲覧専用で共用 */
export function AccountTable({ accounts, hrefFor }: { accounts: AccountRow[]; hrefFor: (handle: string) => string }) {
  return (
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
                  <Link href={hrefFor(a.handle)} style={{ fontWeight: 500 }}>{a.name ?? '@' + a.handle}</Link>{' '}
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
  );
}
