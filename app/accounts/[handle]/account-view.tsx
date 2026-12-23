import { getConfig } from '@/lib/config';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import * as q from '@/lib/queries';
import { parseRange, PRESETS, rangeQuery, type Range } from '@/lib/range';
import { advice, factors, judgeMeasure, MEASURE_METRICS, verdicts, xTimes, type Judgement } from '@/lib/insights';
import { fmt, jst, jstDayOffset, KIND_LABEL, pct, signedPct, TAGS } from '@/lib/format';
import { BarCell, DailyBars, FollowerChart, Heatmap } from '../../components/charts';
import { PrintButton } from '../../components/print-button';
import { TagSelect } from '../../components/tag-select';
import {
  addKeywordAction, addMeasureAction, deleteKeywordAction, deleteMeasureAction, saveSubscriptionAction, testSendAction,
} from '../../actions';

export type SP = Record<string, string | undefined>;

const OWN_TABS = [['posts', '投稿一覧'], ['partners', 'やりとり相手'], ['analysis', '分析'], ['kw', 'キーワード・口コミ'], ['test', '検証(前後比較)'], ['report', 'レポート']];
const COMP_TABS = OWN_TABS.slice(0, 3);
const VIEW_TABS = OWN_TABS.slice(0, 3);

/**
 * アカウント1件の画面。管理者用(/accounts/…)と、クライアント用の閲覧専用(/view/…)で共用する。
 * viewer のときは競合を出さず、編集・登録・削除・提案の部分を出さない。
 */
export async function AccountView({ handle, sp, base, viewer = false }: { handle: string; sp: SP; base: string; viewer?: boolean }) {
  const a = await q.getAccount(handle);
  if (!a || (viewer && a.is_competitor)) notFound();
  const tabs = viewer ? VIEW_TABS : a.is_competitor ? COMP_TABS : OWN_TABS;
  const tab = tabs.some((t) => t[0] === sp.tab) ? sp.tab! : 'posts';
  const r = parseRange(sp, tab === 'analysis' ? '90' : '30');
  const rq = rangeQuery(r);
  const all = await q.listAccounts();
  const me = all.find((x) => x.id === a.id)!;
  const [st, fol] = await Promise.all([q.periodStats(a.id, r), q.followerSeries(a.id, { from: r.from, to: r.to })]);
  const own = all.filter((x) => !x.is_competitor && x.imp30 > 0);
  const ownAvgFol = own.length ? own.reduce((s, x) => s + (x.followers ?? 0), 0) / own.length : 0;
  const delta = st.prev_imp ? st.imp / st.prev_imp - 1 : null;
  const folEnd = fol.at(-1), folStart = fol[0];
  const folGain = folEnd && folStart && folEnd !== folStart ? folEnd.followers - folStart.followers : null;

  const kpis = [
    { l: `インプレッション(${r.label})`, v: fmt(st.imp), n: `前の同じ期間比 ${signedPct(delta)}`, c: delta == null ? '' : delta >= 0 ? 'good' : 'bad' },
    { l: 'エンゲージメント率', v: st.imp ? pct(st.eng / st.imp) : '-', n: '(いいね+リポスト+返信)÷インプ', c: '' },
    { l: `投稿数(${r.label})`, v: String(st.posts), n: st.posts ? `平均 ${fmt(st.imp / st.posts)} インプ/投稿` : `前の期間 ${st.prev_posts} 件`, c: '' },
    { l: 'フォロワー', v: fmt(me.followers), n: folGain != null ? `期間中 ${folGain >= 0 ? '+' : ''}${fmt(folGain)}` : a.is_competitor && ownAvgFol ? `管理アカウント平均の ${((me.followers ?? 0) / ownAvgFol).toFixed(1)}倍` : '公開情報', c: folGain == null ? '' : folGain >= 0 ? 'good' : 'bad' },
    { l: 'フォロー', v: fmt(me.following), n: '公開情報', c: '' },
  ];
  const usesRange = ['posts', 'partners', 'analysis'].includes(tab);

  return (
    <>
      <div className="title">
        <h2>{a.name ?? '@' + a.handle}</h2>
        <span>@{a.handle}{a.is_competitor ? ' ・ 競合(観測のみ)' : ''}</span>
        <a href={`https://x.com/${a.handle}`} target="_blank" rel="noreferrer" style={{ fontSize: 13 }}>Xで開く</a>
      </div>
      <PeriodBar base={base} tab={tab} r={r} />
      <div className="kpis">
        {kpis.map((k) => (
          <div className="kpi" key={k.l}>
            <div className="l">{k.l}</div>
            <div className="v">{k.v}</div>
            <div className={`n ${k.c}`}>{k.n}</div>
          </div>
        ))}
      </div>
      <nav className="tabs" aria-label="表示の切り替え">
        {tabs.map(([k, label]) => (
          <Link key={k} href={`${base}?tab=${k}&${rq}`} className={tab === k ? 'on' : ''}>{label}</Link>
        ))}
      </nav>
      {!usesRange && <div className="cs" style={{ margin: '-4px 0 8px' }}>このタブは期間の指定とは別に、タブ内の設定で集計します</div>}
      {tab === 'posts' && <PostsTab id={a.id} handle={a.handle} base={base} kind={sp.kind ?? null} editable={!a.is_competitor && !viewer} r={r} />}
      {tab === 'partners' && <PartnersTab id={a.id} r={r} />}
      {tab === 'analysis' && <AnalysisTab id={a.id} r={r} viewer={viewer} />}
      {tab === 'kw' && <KeywordTab id={a.id} handle={a.handle} />}
      {tab === 'test' && <TestTab id={a.id} handle={a.handle} pivot={sp.pivot} span={Number(sp.span) || 14} />}
      {tab === 'report' && <ReportTab id={a.id} handle={a.handle} name={a.name ?? '@' + a.handle} me={me} sent={sp.sent} />}
    </>
  );
}

function VerdictChip({ v }: { v?: { label: string; ratio: number | null } }) {
  if (!v) return null;
  const cls = v.label === '当たり' ? 'hit' : v.label === '外れ' ? 'miss' : 'plain';
  return (
    <span className={`verdict ${cls}`}>
      {v.label}{v.ratio != null && v.label !== '普通' ? ` ${xTimes(v.ratio)}` : ''}
    </span>
  );
}

/** 期間の切り替え(よく使う期間のボタンと、日付を入れる欄) */
function PeriodBar({ base, tab, r }: { base: string; tab: string; r: Range }) {
  return (
    <div className="period">
      <span className="sub">期間</span>
      <div className="pills">
        {PRESETS.map(([k, l]) => (
          <Link key={k} className={`pill ${r.key === k ? 'on' : ''}`} href={`${base}?tab=${tab}&range=${k}`}>{l}</Link>
        ))}
      </div>
      <form method="get" className="period-custom">
        <input type="hidden" name="tab" value={tab} />
        <input className="input" type="date" name="from" defaultValue={r.from} aria-label="開始日" />
        <span>〜</span>
        <input className="input" type="date" name="to" defaultValue={r.to} aria-label="終了日" />
        <button className={`btn ${r.key === 'custom' ? '' : 'ghost'}`}>この期間で見る</button>
      </form>
      <span className="sub">{r.from.replaceAll('-', '/')} 〜 {r.to.replaceAll('-', '/')}({r.days}日間・比較は直前の{r.days}日間)</span>
    </div>
  );
}

function MediaThumb({ media }: { media: q.PostRow['media'] }) {
  if (!media.length) return null;
  const m = media[0];
  const badge = m.type === 'photo' ? (media.length > 1 ? `${media.length}枚` : '画像') : m.type === 'animated_gif' ? 'GIF'
    : `${Math.floor((m.duration_ms ?? 0) / 60000)}:${String(Math.round(((m.duration_ms ?? 0) % 60000) / 1000)).padStart(2, '0')}`;
  return (
    <div className="thumb" role="img" aria-label={badge} style={m.preview ? { backgroundImage: `url(${m.preview})` } : undefined}>
      <span>{badge}</span>
    </div>
  );
}

async function PostsTab({ id, handle, base, kind, editable, r }: { id: number; handle: string; base: string; kind: string | null; editable: boolean; r: Range }) {
  const all = await q.listPosts(id, null, r, 2000);
  const vd = verdicts(all);
  const k = kind && KIND_LABEL[kind] ? kind : null;
  const posts = all.filter((p) => !k || p.kind === k).slice(0, 500);
  const filters = [[null, 'すべて'], ['post', '通常'], ['reply', '返信'], ['quote', '引用'], ['mention', 'メンション']] as const;
  return (
    <section className="card">
      <div className="pills" style={{ padding: '12px 16px' }}>
        {filters.map(([k, l]) => (
          <Link key={l} className={`pill ${kind === k || (!kind && !k) ? 'on' : ''}`} href={`${base}?tab=posts&${rangeQuery(r)}${k ? '&kind=' + k : ''}`}>{l}</Link>
        ))}
      </div>
      {posts.length === 0 ? <div className="empty">この期間の投稿はありません。</div> : (
        <div className="scroll">
          <table>
            <thead><tr><th>日時</th><th>種類</th><th>投稿内容</th><th>タグ</th><th className="n">インプ</th><th title="同じ種類の投稿のいつもの数字(中央値)と比べた判定。1.5倍以上で当たり、0.67倍以下で外れ。投稿後72時間は集計中">判定</th><th className="n">エンゲージ率</th><th className="n">いいね</th><th className="n">リポスト</th><th className="n">返信</th></tr></thead>
            <tbody>
              {posts.map((p) => {
                const who = p.reply_to ? `返信先 @${p.reply_to}` : p.quote_of ? `引用元 @${p.quote_of}` : p.mentions.length ? `メンション ${p.mentions.map((m) => '@' + m).join(' ')}` : '';
                const video = p.media.find((m) => m.type === 'video');
                return (
                  <tr key={p.id}>
                    <td className="nowrap sub" style={{ fontSize: 13 }}>{jst(p.created_at)}</td>
                    <td><span className={`chip ${p.kind}`}>{KIND_LABEL[p.kind]}</span></td>
                    <td>
                      <div className="postcell">
                        <MediaThumb media={p.media} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <a href={`https://x.com/${handle}/status/${p.id}`} target="_blank" rel="noreferrer" style={{ color: 'inherit' }}>{p.text}</a>
                          {who && <div className="sub">{who}</div>}
                          {video?.views != null && <div className="sub" style={{ color: 'var(--accent-ink)' }}>動画 再生 {fmt(video.views)}</div>}
                        </div>
                      </div>
                    </td>
                    <td>
                      {editable ? (
                        <TagSelect id={p.id} handle={handle} tag={p.tag} />
                      ) : <span className="sub">{p.tag ?? ''}</span>}
                    </td>
                    <td className="n" style={{ fontWeight: 700 }}>{fmt(p.impressions)}</td>
                    <td className="nowrap"><VerdictChip v={vd.get(p.id)} /></td>
                    <td className="n">{p.impressions ? pct((p.likes + p.reposts + p.replies) / p.impressions) : '-'}</td>
                    <td className="n">{fmt(p.likes)}</td>
                    <td className="n">{fmt(p.reposts)}</td>
                    <td className="n">{fmt(p.replies)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

async function PartnersTab({ id, r }: { id: number; r: Range }) {
  const rows = await q.listPartners(id, r);
  const max = rows[0]?.total ?? 1;
  return (
    <section className="card">
      <div className="ct">誰とのやりとりでインプが多かったか({r.label})</div>
      <div className="cs">返信・引用・メンション投稿を相手ごとに合計。相手のフォロワー数も並べ、付き合うべき相手を探す</div>
      {rows.length === 0 ? <div className="empty">この期間に返信・引用・メンションした投稿がありません。</div> : (
        <div className="scroll">
          <table>
            <thead><tr><th>順位</th><th>相手</th><th>内訳</th><th className="n">回数</th><th>合計インプ</th><th className="n">平均インプ/回</th><th className="n">相手のフォロワー</th></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.handle}>
                  <td className="sub" style={{ fontSize: 13 }}>{i + 1}</td>
                  <td>
                    <a href={`https://x.com/${r.handle}`} target="_blank" rel="noreferrer" style={{ fontWeight: 500 }}>{r.name || '@' + r.handle}</a>
                    {r.name && <div className="sub">@{r.handle}</div>}
                  </td>
                  <td className="nowrap sub">返信{r.replies} ・ 引用{r.quotes} ・ メンション{r.mentions}</td>
                  <td className="n">{r.count}</td>
                  <td><BarCell value={r.total} max={max} top={i === 0} /></td>
                  <td className="n">{fmt(r.total / r.count)}</td>
                  <td className="n">{fmt(r.followers)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

type Group = { label: string; n: number; avg: number; er: number };
function groupRows(posts: q.PostRow[], groups: [string, (p: q.PostRow) => boolean][]): Group[] {
  return groups.map(([label, f]) => {
    const xs = posts.filter(f);
    const imp = xs.reduce((s, p) => s + p.impressions, 0);
    const eng = xs.reduce((s, p) => s + p.likes + p.reposts + p.replies, 0);
    return { label, n: xs.length, avg: xs.length ? imp / xs.length : 0, er: imp ? eng / imp : 0 };
  });
}
function GroupTable({ rows }: { rows: Group[] }) {
  const max = Math.max(1, ...rows.map((r) => r.avg));
  return (
    <div className="scroll">
    <table>
      <thead><tr><th>区分</th><th className="n">投稿数</th><th>平均インプ</th><th className="n">エンゲージ率</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.label}>
            <td className="nowrap">{r.label}</td>
            <td className="n">{r.n}</td>
            <td>{r.n ? <BarCell value={r.avg} max={max} top={r.avg === max} /> : <span className="sub">投稿なし</span>}</td>
            <td className="n">{r.n ? pct(r.er) : '-'}</td>
          </tr>
        ))}
      </tbody>
    </table>
    </div>
  );
}

async function AnalysisTab({ id, r, viewer }: { id: number; r: Range; viewer: boolean }) {
  const [posts, fol, measures, speed, partners] = await Promise.all([q.listPosts(id, null, r, 5000), q.followerSeries(id, r), q.listMeasures(id), q.speedStats(id), q.listPartners(id, r)]);
  const fs = factors(posts, TAGS);
  const tp = partners[0];
  const todo = advice(fs, posts, tp ? { label: tp.name ? `${tp.name}(@${tp.handle})` : '@' + tp.handle, total: tp.total } : null);
  const topF = fs.slice(0, 8);
  const maxLift = Math.max(...topF.map((f) => Math.max(f.lift, 1 / f.lift)), 1);
  // 曜日(月=0)×3時間ごと
  const buckets = new Map<string, { sum: number; n: number }>();
  for (const p of posts) {
    const t = new Date(new Date(p.created_at).getTime() + 9 * 3600_000);
    const key = `${(t.getUTCDay() + 6) % 7}-${Math.floor(t.getUTCHours() / 3)}`;
    const b = buckets.get(key) ?? { sum: 0, n: 0 };
    b.sum += p.impressions; b.n++;
    buckets.set(key, b);
  }
  const cells = [...buckets].map(([k, b]) => ({ dow: Number(k.split('-')[0]), slot: Number(k.split('-')[1]), avg: b.sum / b.n, n: b.n }));
  const best = cells.filter((c) => c.n >= 2).sort((x, y) => y.avg - x.avg)[0];
  const days = ['月', '火', '水', '木', '金', '土', '日'];
  const elements = groupRows(posts, [
    ['画像あり', (p) => p.media.some((m) => m.type === 'photo')],
    ['動画・GIFあり', (p) => p.media.some((m) => m.type !== 'photo')],
    ['メディアなし', (p) => p.media.length === 0],
    ['URLあり', (p) => p.has_url],
    ['ハッシュタグあり', (p) => p.hashtags.length > 0],
    ['50字以下', (p) => p.char_len <= 50],
    ['51〜100字', (p) => p.char_len > 50 && p.char_len <= 100],
    ['101字以上', (p) => p.char_len > 100],
  ]);
  const tags = groupRows(posts, [...TAGS.map((t) => [t, (p: q.PostRow) => p.tag === t] as [string, (p: q.PostRow) => boolean]), ['タグなし', (p) => !p.tag]]);
  const last = fol.at(-1)?.followers, first30 = fol[0]?.followers;
  return (
    <div className="grid2">
      {!viewer && <section className="card todo" style={{ gridColumn: '1 / -1' }}>
        <div className="ct">今週やること</div>
        <div className="cs">{r.label}の投稿を比べて、効き目が大きく、まだ伸ばす余地があるものから並べています(投稿後72時間未満の投稿は除外)</div>
        {todo.length === 0 ? <div className="empty">この期間は投稿が少ないため、まだ提案できません(目安: 8件以上)。期間を長くすると出ることがあります。</div> : (
          <ol>
            {todo.map((t) => (
              <li key={t.text}><b>{t.text}</b><div className="sub">{t.why}</div></li>
            ))}
          </ol>
        )}
      </section>}
      <section className="card" style={{ gridColumn: '1 / -1' }}>
        <div className="ct">効いている要素・効いていない要素({r.label})</div>
        <div className="cs">その要素がある投稿と、ない投稿のインプ中央値を比べた倍率。差が大きい順。1倍より大きいほど効いている</div>
        {topF.length === 0 ? <div className="empty">比べられるだけの投稿がまだありません(各要素3件以上が必要)。</div> : (
          <div className="scroll">
            <table>
              <thead><tr><th>要素</th><th>分類</th><th className="n">件数</th><th className="n">中央値インプ</th><th className="n">ない投稿</th><th>倍率</th></tr></thead>
              <tbody>
                {topF.map((f) => (
                  <tr key={f.key}>
                    <td>{f.label}</td>
                    <td className="sub">{f.group}</td>
                    <td className="n">{f.n}<span className="sub">({Math.round(f.share * 100)}%)</span></td>
                    <td className="n">{fmt(f.median)}</td>
                    <td className="n sub">{fmt(f.otherMedian)}</td>
                    <td style={{ minWidth: 160 }}>
                      <div className="liftbar">
                        <span className={f.lift >= 1 ? 'up' : 'down'} style={{ width: `${Math.min(100, (Math.abs(Math.log(f.lift)) / Math.log(maxLift)) * 100)}%` }} />
                        <b className={f.lift >= 1 ? 'good' : 'bad'}>{xTimes(f.lift)}</b>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="card" style={{ gridColumn: '1 / -1' }}>
        <div className="ct">フォロワー推移</div>
        <div className="cs">{viewer ? "" : "点線は施策ログの日付。"}下の棒は日ごとの増減(緑＝増えた人数、赤＝減った人数){last != null && first30 != null ? ` ・ 期間中の増減 ${last - first30 >= 0 ? '+' : ''}${fmt(last - first30)}` : ''}</div>
        <div className="pad"><FollowerChart series={fol} marks={viewer ? [] : measures} /></div>
      </section>
      <section className="card">
        <div className="ct">曜日×時間帯の平均インプ({r.label})</div>
        <div className="cs">濃いほど伸びやすい時間帯{best ? `。最も高いのは ${days[best.dow]}曜 ${best.slot * 3}〜${best.slot * 3 + 3}時` : ''}</div>
        <Heatmap cells={cells} />
      </section>
      <section className="card">
        <div className="ct">初速</div>
        <div className="cs">最終インプのうち、投稿後に何割が届いていたか(投稿から14日以上たった{speed?.n ?? 0}件の平均)</div>
        <div className="stats">
          <div className="stat"><div className="l">1時間後</div><div className="v">{speed?.nh ? pct(speed.h1, 0) : '-'}</div></div>
          <div className="stat"><div className="l">1日後</div><div className="v">{pct(speed?.d1, 0)}</div></div>
          <div className="stat"><div className="l">7日後</div><div className="v">{pct(speed?.d7, 0)}</div></div>
        </div>
        {!speed?.nh && <div className="cs">1時間後の値は、1時間ごとの収集が動き始めると表示されます</div>}
      </section>
      <section className="card">
        <div className="ct">投稿の要素別({r.label})</div>
        <div className="cs">どんな投稿が伸びるか。棒は平均インプ</div>
        <GroupTable rows={elements} />
      </section>
      {!(viewer && tags.filter((t) => t.label !== 'タグなし').every((t) => t.n === 0)) && <section className="card">
        <div className="ct">タグ別の比較({r.label})</div>
        <div className="cs">投稿一覧で付けたタグごとの成績</div>
        {tags.filter((t) => t.label !== 'タグなし').every((t) => t.n === 0)
          ? <div className="empty">まだタグの付いた投稿がありません。投稿一覧の「タグ」欄で、告知・ノウハウなどを選ぶと、ここで比べられます。</div>
          : <GroupTable rows={tags.filter((t) => t.n > 0)} />}
      </section>}
    </div>
  );
}

async function KeywordTab({ id, handle }: { id: number; handle: string }) {
  const [kws, hits] = await Promise.all([q.listKeywords(id), q.keywordHits(id, 7)]);
  const total = hits.length || 1;
  const count = (s: string) => hits.filter((h) => h.sentiment === s).length;
  const days = Array.from({ length: 7 }, (_, i) => jstDayOffset(i - 6));
  const byDay = days.map((d) => {
    const xs = hits.filter((h) => new Date(new Date(h.created_at).getTime() + 9 * 3600_000).toISOString().slice(0, 10) === d);
    return { d, pos: xs.filter((h) => h.sentiment === 'positive').length, neu: xs.filter((h) => h.sentiment === 'neutral').length, neg: xs.filter((h) => h.sentiment === 'negative').length };
  });
  const max = Math.max(1, ...byDay.map((d) => d.pos + d.neu + d.neg));
  const SENT: Record<string, string> = { positive: '好意的', neutral: '中立', negative: '否定的' };
  return (
    <section className="card">
      <div className="ct">キーワード・口コミ監視(直近7日)</div>
      <div className="cs">登録したキーワードを含む投稿を毎日集め、好意的・中立・否定的を判定します(簡易判定)</div>
      <div className="pad" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', paddingBottom: 12 }}>
        {kws.map((k) => (
          <form key={k.id} action={deleteKeywordAction} style={{ display: 'inline-flex', alignItems: 'center', gap: 2, background: 'var(--accent-bg)', color: 'var(--accent-ink)', borderRadius: 999, padding: '2px 4px 2px 12px', fontSize: 13 }}>
            {k.word}
            <input type="hidden" name="id" value={k.id} />
            <input type="hidden" name="handle" value={handle} />
            <button aria-label={`${k.word} を削除`} style={{ border: 0, background: 'transparent', color: 'inherit', cursor: 'pointer', minWidth: 32, minHeight: 32, fontSize: 16 }}>×</button>
          </form>
        ))}
        <form action={addKeywordAction} className="form">
          <input type="hidden" name="handle" value={handle} />
          <input className="input" name="word" placeholder="例:店名、商品名" aria-label="キーワードを追加" style={{ width: 180 }} />
          <button className="btn">追加</button>
        </form>
      </div>
      <div className="stats">
        <div className="stat"><div className="l">言及された投稿</div><div className="v">{hits.length}件</div></div>
        <div className="stat"><div className="l">好意的</div><div className="v" style={{ color: 'var(--accent-ink)' }}>{pct(count('positive') / total, 0)}</div></div>
        <div className="stat"><div className="l">否定的</div><div className="v bad">{pct(count('negative') / total, 0)}</div></div>
        <div className="stat"><div className="l">言及投稿の合計インプ</div><div className="v">{fmt(hits.reduce((s, h) => s + h.impressions, 0))}</div></div>
      </div>
      <div className="pad">
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, height: 120, borderBottom: '1px solid #c9ced6' }}>
          {byDay.map((d) => (
            <div key={d.d} title={`${d.d.slice(5)} 好意的${d.pos} 中立${d.neu} 否定的${d.neg}`} style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', height: '100%' }}>
              <div style={{ height: `${(d.neg / max) * 100}%`, background: '#d9480f', borderRadius: '2px 2px 0 0' }} />
              <div style={{ height: `${(d.neu / max) * 100}%`, background: '#c9ced6' }} />
              <div style={{ height: `${(d.pos / max) * 100}%`, background: '#2457d6' }} />
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 10, fontSize: 11.5, color: 'var(--muted)', marginTop: 4 }}>
          {byDay.map((d) => <span key={d.d} style={{ flex: 1, textAlign: 'center' }}>{d.d.slice(5).replace('-', '/')}</span>)}
        </div>
        <div style={{ display: 'flex', gap: 16, fontSize: 12, color: 'var(--muted)', margin: '8px 0 12px' }}>
          <span><span style={{ display: 'inline-block', width: 10, height: 10, background: '#2457d6', borderRadius: 2 }} /> 好意的</span>
          <span><span style={{ display: 'inline-block', width: 10, height: 10, background: '#c9ced6', borderRadius: 2 }} /> 中立</span>
          <span><span style={{ display: 'inline-block', width: 10, height: 10, background: '#d9480f', borderRadius: 2 }} /> 否定的</span>
        </div>
      </div>
      {hits.length === 0 ? <div className="empty">キーワードを登録すると、翌朝の収集から集まり始めます。</div> : (
        <div className="scroll">
          <table>
            <thead><tr><th>日時</th><th>判定</th><th>投稿者</th><th>投稿内容</th><th>キーワード</th><th className="n">インプ</th></tr></thead>
            <tbody>
              {hits.slice(0, 50).map((h) => (
                <tr key={h.post_id + h.word}>
                  <td className="nowrap sub" style={{ fontSize: 13 }}>{jst(h.created_at)}</td>
                  <td><span className={`chip ${h.sentiment}`}>{SENT[h.sentiment]}</span></td>
                  <td className="nowrap">@{h.author}</td>
                  <td style={{ minWidth: 240 }}><a href={`https://x.com/${h.author}/status/${h.post_id}`} target="_blank" rel="noreferrer" style={{ color: 'inherit' }}>{h.text}</a></td>
                  <td className="nowrap sub">{h.word}</td>
                  <td className="n">{fmt(h.impressions)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="cs" style={{ paddingTop: 10 }}>Xの検索は直近7日分のみのため、毎日取得して蓄積します。取得1件あたり約0.8円(推定)。1キーワード1日の上限件数は設定で変えられます</div>
    </section>
  );
}

async function TestTab({ id, handle, pivot: pivotIn, span: spanIn }: { id: number; handle: string; pivot?: string; span: number }) {
  const span = [7, 14, 30].includes(spanIn) ? spanIn : 14;
  const measures = await q.listMeasures(id);
  const pivot = pivotIn && /^\d{4}-\d{2}-\d{2}$/.test(pivotIn) ? pivotIn : measures[0]?.day ?? jstDayOffset(-14);
  const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 86_400_000).toISOString().slice(0, 10);
  const from = addDays(pivot, -span), to = addDays(pivot, span - 1);
  const chartFrom = jstDayOffset(-89), today = jstDayOffset(0);
  // 答え合わせの「前」の期間まで含めて読む
  const earliest = [chartFrom, from, ...measures.filter((m) => m.check_day).map((m) => addDays(m.day, -Math.max(1, (Date.parse(m.check_day!) - Date.parse(m.day)) / 86_400_000)))].sort()[0];
  const daily = await q.dailyStats(id, earliest, today);
  const map = new Map(daily.map((d) => [d.day, d]));
  const allDays: { day: string; imp: number }[] = [];
  for (let d = chartFrom; d <= today; d = addDays(d, 1)) allDays.push({ day: d, imp: map.get(d)?.imp ?? 0 });
  const period = (a: string, b: string) => {
    const xs = daily.filter((d) => d.day >= a && d.day <= b);
    const n = Math.max(1, Math.min(span, (Date.parse(b < today ? b : today) - Date.parse(a)) / 86_400_000 + 1));
    const imp = xs.reduce((s, d) => s + d.imp, 0), eng = xs.reduce((s, d) => s + d.eng, 0), posts = xs.reduce((s, d) => s + d.posts, 0);
    return { perDay: imp / n, er: imp ? eng / imp : 0, postsPerDay: posts / n, perPost: posts ? imp / posts : 0 };
  };
  const B = period(from, addDays(pivot, -1)), A = period(pivot, to);
  const rows: [string, number, number, (n: number) => string][] = [
    ['1日あたりインプ', B.perDay, A.perDay, fmt], ['エンゲージメント率', B.er, A.er, (n) => pct(n)],
    ['1日あたり投稿数', B.postsPerDay, A.postsPerDay, (n) => n.toFixed(1)], ['1投稿あたりインプ', B.perPost, A.perPost, fmt],
  ];
  const partial = to > today;
  return (
    <>
      <section className="card">
        <div className="ct">施策の前後比較</div>
        <div className="cs">基準日の前後で同じ日数を比べます。インプは投稿日ベース{partial ? '。基準日以降はまだ期間の途中です' : ''}</div>
        <form className="form pad" style={{ paddingBottom: 12 }}>
          <input type="hidden" name="tab" value="test" />
          <label>基準日<input className="input" type="date" name="pivot" defaultValue={pivot} max={today} /></label>
          <label>比較する日数
            <select className="input" name="span" defaultValue={String(span)}>
              {[7, 14, 30].map((n) => <option key={n} value={n}>{n}日</option>)}
            </select>
          </label>
          <button className="btn">比較する</button>
        </form>
        <div className="stats">
          {rows.map(([l, b, a, f]) => {
            const d = b ? a / b - 1 : null;
            return (
              <div className="stat" key={l}>
                <div className="l">{l}</div>
                <div style={{ fontSize: 13, fontVariantNumeric: 'tabular-nums' }}>{f(b)} → <b style={{ fontSize: 17 }}>{f(a)}</b></div>
                <div className={d == null ? '' : d >= 0 ? 'good' : 'bad'} style={{ fontSize: 12, fontWeight: 700 }}>{signedPct(d)}</div>
              </div>
            );
          })}
        </div>
        <DailyBars days={allDays} from={from} pivot={pivot} to={to} />
      </section>
      <section className="card">
        <div className="ct">施策ログと答え合わせ</div>
        <div className="cs">やったことを記録します。「答え合わせ」を入れておくと、判定日に前の同じ日数と比べて目標に届いたかを自動で判定し、全アカウント画面のお知らせにも出します</div>
        <form action={addMeasureAction} className="pad measure-form">
          <input type="hidden" name="handle" value={handle} />
          <div className="form">
            <label>実施した日<input className="input" type="date" name="day" defaultValue={today} required /></label>
            <label style={{ flex: '1 1 260px' }}>やったこと<input className="input" name="text" placeholder="例:投稿を19時台に変更" required /></label>
          </div>
          <details>
            <summary>答え合わせを設定する(おすすめ)</summary>
            <div className="form" style={{ marginTop: 8 }}>
              <label style={{ flex: '1 1 100%' }}>仮説(なぜ効くと思うか)<input className="input" name="hypothesis" placeholder="例:来店前の夕方に見る人が多いので、19時台のほうがインプが伸びるはず" /></label>
              <label>見る数字
                <select className="input" name="metric" defaultValue="imp">
                  {Object.entries(MEASURE_METRICS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </label>
              <label>目標(何%伸ばすか)<input className="input" name="target_pct" inputMode="decimal" placeholder="例:20" style={{ width: 120 }} /></label>
              <label>判定するのは
                <select className="input" name="after_days" defaultValue="14">
                  {[7, 14, 30].map((n) => <option key={n} value={n}>{n}日後</option>)}
                </select>
              </label>
            </div>
            <div className="sub" style={{ fontSize: 12, marginTop: 4 }}>投稿の数字が固まるのを待つため、結果は判定日の3日後に出ます。目標を空欄にすると、答え合わせなしの記録になります</div>
          </details>
          <div style={{ marginTop: 10 }}><button className="btn">記録する</button></div>
        </form>
        <div className="scroll">
          <table>
            <tbody>
              {measures.map((m) => {
                const j = judgeMeasure(m, daily, today);
                return (
                  <tr key={m.id}>
                    <td className="nowrap sub" style={{ fontSize: 13, width: 100 }}>{m.day.replace(/-/g, '/')}</td>
                    <td>
                      <div>{m.text}</div>
                      {m.hypothesis && <div className="sub" style={{ fontSize: 12 }}>仮説: {m.hypothesis}</div>}
                      {m.metric && <div className="sub" style={{ fontSize: 12 }}>目標: {MEASURE_METRICS[m.metric] ?? m.metric}を{Number(m.target_pct) >= 0 ? '+' : ''}{m.target_pct}%(判定日 {m.check_day?.replace(/-/g, '/')})</div>}
                    </td>
                    <td className="nowrap"><MeasureResult j={j} metric={m.metric} /></td>
                    <td className="n"><div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                      <Link className="btn ghost" style={{ display: 'inline-flex', alignItems: 'center' }} href={`/accounts/${handle}?tab=test&pivot=${m.day}&span=${span}`}>この日で比較</Link>
                      <form action={deleteMeasureAction}>
                        <input type="hidden" name="id" value={m.id} />
                        <input type="hidden" name="handle" value={handle} />
                        <button className="btn ghost">削除</button>
                      </form>
                    </div></td>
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

async function ReportTab({ id, handle, name, me, sent }: { id: number; handle: string; name: string; me: q.AccountRow; sent?: string }) {
  const [posts, partners, fol, measures, sub] = await Promise.all([q.listPosts(id, null, 30, 2000), q.listPartners(id), q.followerSeries(id, 31), q.listMeasures(id), q.getSubscription(id)]);
  const mailReady = !!(await getConfig('RESEND_API_KEY')) && !!(await getConfig('MAIL_FROM'));
  const top = [...posts].sort((x, y) => y.impressions - x.impressions).slice(0, 3);
  const delta = me.imp_prev30 ? me.imp30 / me.imp_prev30 - 1 : null;
  const folGain = fol.length > 1 ? fol.at(-1)!.followers - fol[0].followers : null;
  const recent = measures.filter((m) => m.day >= jstDayOffset(-30));
  const lines = [
    `直近30日のインプレッションは ${fmt(me.imp30)}${delta != null ? `(前の30日比 ${signedPct(delta)})` : ''}、投稿は ${me.posts30} 件でした。`,
    folGain != null ? `フォロワーは30日で ${folGain >= 0 ? '+' : ''}${fmt(folGain)} 人です。` : '',
    partners[0] ? `やりとりでは ${partners[0].name ? `${partners[0].name}(@${partners[0].handle})` : '@' + partners[0].handle} との返信・引用・メンションが最も多くのインプ(${fmt(partners[0].total)})を生みました。` : '',
    recent.length ? `この期間の施策: ${recent.map((m) => `${m.day.slice(5).replace('-', '/')} ${m.text}`).join('、')}。` : '',
  ].filter(Boolean);
  return (
    <>
    <section className="card" id="report">
      <div className="pad" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, paddingTop: 12 }}>
        <div style={{ fontSize: 16, fontWeight: 700 }}>{name} 運用レポート(直近30日)</div>
        <PrintButton />
      </div>
      <div className="pad" style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingTop: 12 }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: 'var(--muted)' }}>
          要点(数値から自動で作成。書き換えてから印刷できます)
          <textarea rows={5} defaultValue={lines.join('\n')} className="input" style={{ fontSize: 14, lineHeight: 1.7, resize: 'vertical' }} />
        </label>
        <div className="grid2">
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>インプ上位の投稿</div>
            {top.map((p) => (
              <div key={p.id} style={{ display: 'flex', gap: 10, fontSize: 13, padding: '6px 0', borderBottom: '1px solid var(--line2)' }}>
                <span style={{ flex: 1, minWidth: 0 }}>{p.text}</span><b>{fmt(p.impressions)}</b>
              </div>
            ))}
          </div>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>インプが多かったやりとり相手</div>
            {partners.slice(0, 3).map((r) => (
              <div key={r.handle} style={{ display: 'flex', gap: 10, fontSize: 13, padding: '6px 0', borderBottom: '1px solid var(--line2)' }}>
                <span style={{ flex: 1 }}>{r.name || '@' + r.handle}{r.name && <span className="sub"> @{r.handle}</span>}</span><b>{fmt(r.total)}</b>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
    <section className="card">
      <div className="ct">レポートファイル(ロゴ入り)</div>
      <div className="cs">ロゴと社名は「アカウントの登録・削除」画面の下で設定します</div>
      <div className="pad pills">
        <a className="pill" href={`/api/report/${handle}?period=month&format=pdf`}>先月のPDF</a>
        <a className="pill" href={`/api/report/${handle}?period=month&format=pptx`}>先月のPowerPoint</a>
        <a className="pill" href={`/api/report/${handle}?period=week&format=pdf`}>先週のPDF</a>
        <a className="pill" href={`/api/report/${handle}?period=week&format=pptx`}>先週のPowerPoint</a>
      </div>
    </section>
    <section className="card">
      <div className="ct">自動配信</div>
      <div className="cs">毎朝の収集のあと、送る日ならクライアントへメールで送ります(毎月1日は先月分、毎週月曜は先週分)</div>
      {!mailReady && <div className="cs bad">メール送信の設定がまだのため、保存はできますが送信されません。<Link href="/setup">初期設定</Link>の「メール配信」で設定できます</div>}
      {sent && <div className="cs" role="status">{sent === 'ok' ? <span className="good">テスト送信しました</span> : <span className="bad">テスト送信できませんでした: {sent}</span>}</div>}
      <form action={saveSubscriptionAction} className="form pad" style={{ paddingBottom: 10 }}>
        <input type="hidden" name="handle" value={handle} />
        <label style={{ flex: '1 1 260px' }}>送付先(複数はカンマ区切り)
          <input className="input" name="recipients" type="text" defaultValue={sub?.recipients ?? ''} placeholder="client@example.com" />
        </label>
        <label>頻度
          <select className="input" name="frequency" defaultValue={sub?.frequency ?? 'monthly'}>
            <option value="monthly">毎月1日</option>
            <option value="weekly">毎週月曜</option>
          </select>
        </label>
        <label>形式
          <select className="input" name="format" defaultValue={sub?.format ?? 'pdf'}>
            <option value="pdf">PDF</option>
            <option value="pptx">PowerPoint</option>
          </select>
        </label>
        <label style={{ flexDirection: 'row', alignItems: 'center', minHeight: 40 }}>
          <input type="checkbox" name="enabled" defaultChecked={sub?.enabled ?? true} style={{ width: 18, height: 18 }} /> 自動配信する
        </label>
        <button className="btn">保存</button>
      </form>
      {sub && (
        <div className="pad form" style={{ alignItems: 'center' }}>
          <span className="sub" style={{ fontSize: 12 }}>
            {sub.enabled ? '自動配信オン' : '自動配信オフ'}{sub.last_sent_on ? ` ・ 前回送付 ${sub.last_sent_on.replace(/-/g, '/')}` : ''}
            {sub.last_error ? <span className="bad"> ・ 前回の送信エラー: {sub.last_error}</span> : null}
          </span>
          <form action={testSendAction} style={{ marginLeft: 'auto' }}>
            <input type="hidden" name="handle" value={handle} />
            <button className="btn ghost">いまテスト送信</button>
          </form>
        </div>
      )}
    </section>
    </>
  );
}

function MeasureResult({ j, metric }: { j: Judgement; metric: string | null }) {
  if (j.state === 'none') return <span className="sub" style={{ fontSize: 12 }}>答え合わせなし</span>;
  const f = (n: number) => (metric === 'er' ? pct(n) : metric === 'posts' ? n.toFixed(1) : fmt(n));
  const nums = <div className="sub" style={{ fontSize: 12 }}>{f(j.before)} → {j.after == null ? '-' : f(j.after)}({signedPct(j.change)})</div>;
  if (j.state === 'waiting') return <div><span className="verdict plain">判定まであと{j.daysLeft}日</span>{j.after != null && nums}</div>;
  return <div><span className={`verdict ${j.achieved ? 'hit' : 'miss'}`}>{j.achieved ? '達成' : (j.change ?? 0) >= 0 ? '未達(伸びた)' : '未達(下がった)'}</span>{nums}</div>;
}
