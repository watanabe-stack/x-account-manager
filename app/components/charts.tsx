// サーバー側で描く軽いグラフ(SVG)。外部ライブラリは使わない。
import { fmt } from '@/lib/format';

/** フォロワー推移の折れ線。marks は施策ログの日付 */
export function FollowerChart({ series, marks }: { series: { day: string; followers: number }[]; marks: { day: string; text: string }[] }) {
  if (series.length < 2) return <div className="empty">フォロワー数は収集を始めた日から毎日記録します。2日分たまるとグラフが出ます。</div>;
  const W = 720, H = 190, X0 = 56, XW = W - X0 - 8, Y0 = 16, YH = 120;
  const vals = series.map((s) => s.followers);
  const min = Math.min(...vals), max = Math.max(...vals), span = Math.max(1, max - min);
  const t0 = Date.parse(series[0].day), t1 = Date.parse(series.at(-1)!.day);
  const x = (day: string) => X0 + ((Date.parse(day) - t0) / Math.max(1, t1 - t0)) * XW;
  const y = (v: number) => Y0 + YH - ((v - min) / span) * YH;
  const line = series.map((s, i) => `${i ? 'L' : 'M'}${x(s.day).toFixed(1)} ${y(s.followers).toFixed(1)}`).join(' ');
  const gains = series.slice(1).map((s, i) => ({ day: s.day, g: s.followers - series[i].followers }));
  const gmax = Math.max(1, ...gains.map((g) => g.g));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`フォロワー数の推移。${fmt(vals[0])}から${fmt(vals.at(-1))}へ`} style={{ width: '100%', height: 'auto', display: 'block' }}>
      {[min, (min + max) / 2, max].map((v, i) => (
        <g key={i}>
          <line x1={X0} x2={W - 4} y1={y(v)} y2={y(v)} stroke="#eef0f3" />
          <text x={X0 - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#5b6270">{fmt(v)}</text>
        </g>
      ))}
      {marks.filter((m) => Date.parse(m.day) >= t0 && Date.parse(m.day) <= t1).map((m, i) => (
        <g key={i}>
          <line x1={x(m.day)} x2={x(m.day)} y1={8} y2={H - 4} stroke="#8a4b00" strokeDasharray="3 3" />
          <text x={x(m.day) + 4} y={14} fontSize="11" fill="#8a4b00">{m.day.slice(5).replace('-', '/')}<title>{m.text}</title></text>
        </g>
      ))}
      <path d={`${line} L${x(series.at(-1)!.day)} ${Y0 + YH} L${X0} ${Y0 + YH} Z`} fill="rgba(36,87,214,0.10)" />
      <path d={line} fill="none" stroke="#2457d6" strokeWidth={2} />
      {gains.map((g) => {
        const h = (Math.max(0, g.g) / gmax) * 34;
        return (
          <rect key={g.day} x={x(g.day) - 3} y={H - 4 - h} width={6} height={h} fill="#1f7a3d" opacity={0.55}>
            <title>{`${g.day.slice(5).replace('-', '/')} ${g.g >= 0 ? '+' : ''}${fmt(g.g)}人`}</title>
          </rect>
        );
      })}
    </svg>
  );
}

/** 曜日×3時間ごとの平均インプ */
export function Heatmap({ cells }: { cells: { dow: number; slot: number; avg: number; n: number }[] }) {
  const days = ['月', '火', '水', '木', '金', '土', '日'];
  const max = Math.max(1, ...cells.map((c) => c.avg));
  const get = (d: number, s: number) => cells.find((c) => c.dow === d && c.slot === s);
  const cols = '28px repeat(8, minmax(0, 1fr))';
  return (
    <div className="pad" style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <div style={{ display: 'grid', gridTemplateColumns: cols, gap: 3, fontSize: 11, color: '#5b6270', textAlign: 'center' }}>
        <span />
        {[0, 3, 6, 9, 12, 15, 18, 21].map((h) => <span key={h}>{h}時</span>)}
      </div>
      {days.map((d, di) => (
        <div key={d} style={{ display: 'grid', gridTemplateColumns: cols, gap: 3, alignItems: 'center' }}>
          <span style={{ fontSize: 12, color: '#5b6270' }}>{d}</span>
          {Array.from({ length: 8 }, (_, s) => {
            const c = get(di, s);
            const v = c ? Math.max(0.06, c.avg / max) : 0;
            return (
              <div key={s} title={c ? `${d}曜 ${s * 3}時台 平均インプ ${fmt(c.avg)}(${c.n}件)` : `${d}曜 ${s * 3}時台 投稿なし`}
                style={{ height: 26, borderRadius: 4, background: c ? `rgba(36,87,214,${v.toFixed(2)})` : '#f4f5f7' }} />
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** 日別インプの棒。基準日以降は青、比較する前の期間は灰 */
export function DailyBars({ days, from, pivot, to }: { days: { day: string; imp: number }[]; from: string; pivot: string; to: string }) {
  const max = Math.max(1, ...days.map((d) => d.imp));
  return (
    <div className="pad">
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 120, borderBottom: '1px solid #c9ced6' }}>
        {days.map((d) => {
          const after = d.day >= pivot && d.day <= to, before = d.day < pivot && d.day >= from;
          return (
            <div key={d.day} title={`${d.day.slice(5).replace('-', '/')} インプ ${fmt(d.imp)}`}
              style={{ flex: 1, height: `${(d.imp / max) * 100}%`, minHeight: d.imp ? 2 : 0, borderRadius: '2px 2px 0 0', background: after ? '#2457d6' : before ? '#9aa3b2' : '#e3e6eb' }} />
          );
        })}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: '#5b6270', marginTop: 4 }}>
        <span>{days[0]?.day.slice(5).replace('-', '/')}</span>
        <span>日別インプ(青＝基準日以降、灰＝基準日前)</span>
        <span>{days.at(-1)?.day.slice(5).replace('-', '/')}</span>
      </div>
    </div>
  );
}

export function BarCell({ value, max, top }: { value: number; max: number; top?: boolean }) {
  return (
    <div className="barcell">
      <div className="bar"><div className={top ? 'top1' : ''} style={{ width: `${Math.max(2, (value / Math.max(1, max)) * 100)}%` }} /></div>
      <span>{fmt(value)}</span>
    </div>
  );
}
