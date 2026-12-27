import Link from 'next/link';
import { allStorePosts, getClient } from '@/lib/queries';
import { crossHits, crossPatterns } from '@/lib/insights';
import { parseRange, PRESETS } from '@/lib/range';
import { fmt, jst, TAGS } from '@/lib/format';

export const dynamic = 'force-dynamic';

const pctS = (n: number) => `${Math.round(n * 100)}%`;

export default async function Playbook({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const r = parseRange(sp, '90');
  const clientId = Number(sp.client) || null;
  const client = clientId ? await getClient(clientId) : null;
  const stores = await allStorePosts(r, client?.id ?? null);
  const patterns = crossPatterns(stores, TAGS);
  const hits = crossHits(stores, 15);
  const withRec = patterns.filter((p) => p.recommend.length > 0);
  return (
    <>
      <div className="title">
        <h2>店舗間の横展開{client ? `(${client.name})` : ''}</h2>
        <span>他の店舗で当たった型を、まだやっていない店舗に広げるための画面です</span>
      </div>
      <div className="period">
        <span className="sub">期間</span>
        <div className="pills">
          {PRESETS.map(([k, l]) => (
            <Link key={k} className={`pill ${r.key === k ? 'on' : ''}`} href={`/playbook?range=${k}${client ? `&client=${client.id}` : ''}`}>{l}</Link>
          ))}
        </div>
        <span className="sub">{r.from.replaceAll('-', '/')} 〜 {r.to.replaceAll('-', '/')}({stores.length}アカウント・投稿{stores.reduce((s, x) => s + x.posts.length, 0)}件)</span>
      </div>

      <section className="card todo">
        <div className="ct">勧めること</div>
        <div className="cs">2店舗以上で「その型の投稿のほうがインプ中央値が1.3倍以上」と出ていて、まだその型が投稿の20%未満の店舗に勧めます</div>
        {withRec.length === 0 ? (
          <div className="empty">いまは勧められる型がありません。各店舗の投稿が増えるか、期間を長くすると出ることがあります(各店8件以上の投稿が目安)。</div>
        ) : (
          <ol>
            {withRec.slice(0, 5).map((p) => (
              <li key={p.key}>
                <b>{p.recommend.slice(0, 4).map((s) => s.label).join('・')}{p.recommend.length > 4 ? ` ほか${p.recommend.length - 4}店` : ''} に「{p.label}」を勧める</b>
                <div className="sub">{p.works.length}店舗で平均{p.avgLift.toFixed(1)}倍(例: {p.works.slice(0, 2).map((w) => `${w.label} ${w.lift.toFixed(1)}倍`).join('、')})</div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="card">
        <div className="ct">他店で効いている型(全部)</div>
        <div className="cs">倍率は「その型の投稿」と「それ以外の投稿」のインプ中央値の比。勧め先のカッコ内は、いまその型が投稿に占める割合</div>
        {patterns.length === 0 ? <div className="empty">2店舗以上で効いている型は、まだ見つかっていません。</div> : (
          <div className="scroll">
            <table>
              <thead><tr><th>型</th><th>分類</th><th>効いている店舗</th><th className="n">平均倍率</th><th>勧める店舗</th></tr></thead>
              <tbody>
                {patterns.map((p) => (
                  <tr key={p.key}>
                    <td className="nowrap"><b style={{ fontWeight: 600 }}>{p.label}</b></td>
                    <td className="nowrap sub">{p.group}</td>
                    <td style={{ minWidth: 220 }}>
                      {p.works.map((w) => <Link key={w.handle} className="tagchip" href={`/accounts/${w.handle}?tab=analysis`}>{w.label} {w.lift.toFixed(1)}倍</Link>)}
                    </td>
                    <td className="n">{p.avgLift.toFixed(1)}倍</td>
                    <td style={{ minWidth: 220 }}>
                      {p.recommend.length ? p.recommend.map((s) => <Link key={s.handle} className="tagchip rec" href={`/accounts/${s.handle}?tab=analysis`}>{s.label}({pctS(s.share)})</Link>) : <span className="sub">全店でもうやっています</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <div className="ct">各店の当たり投稿</div>
        <div className="cs">その店のいつもの投稿(同じ種類の中央値)の何倍伸びたかの大きい順。投稿後72時間未満は除外。真似できる投稿の参考に</div>
        {hits.length === 0 ? <div className="empty">この期間に「当たり」(いつもの1.5倍以上)の投稿はまだありません。</div> : (
          <div className="scroll">
            <table>
              <thead><tr><th>店舗</th><th>投稿</th><th className="n">インプ</th><th className="n">いつもの</th><th>日時</th></tr></thead>
              <tbody>
                {hits.map((h) => (
                  <tr key={h.post.id}>
                    <td className="nowrap"><Link href={`/accounts/${h.store.handle}`}>{h.store.label}</Link></td>
                    <td style={{ minWidth: 260 }}>
                      <a href={`https://x.com/${h.store.handle}/status/${h.post.id}`} target="_blank" rel="noreferrer" className="clamp">{h.post.text}</a>
                      <div className="sub" style={{ fontSize: 12 }}>
                        {h.post.media.length ? (h.post.media[0].type === 'photo' ? '画像つき' : '動画つき') : '文字だけ'}・{h.post.char_len}字{h.post.tag ? `・タグ「${h.post.tag}」` : ''}
                      </div>
                    </td>
                    <td className="n">{fmt(h.post.impressions)}</td>
                    <td className="n"><span className="verdict hit">{h.ratio.toFixed(1)}倍</span></td>
                    <td className="nowrap sub" style={{ fontSize: 13 }}>{jst(h.post.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
