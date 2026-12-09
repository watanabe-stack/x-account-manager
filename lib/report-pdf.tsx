// PDFレポート(A4横)。日本語フォントは assets/fonts の Noto Sans JP を埋め込む。
import path from 'node:path';
import { Document, Font, Image, Page, Path, Svg, Text, View, renderToBuffer, StyleSheet } from '@react-pdf/renderer';
import { fmt } from './format';
import type { ReportData } from './report';

const fontDir = path.join(process.cwd(), 'assets', 'fonts');
Font.register({
  family: 'NotoSansJP',
  fonts: [
    { src: path.join(fontDir, 'NotoSansJP-Regular.ttf'), fontWeight: 400 },
    { src: path.join(fontDir, 'NotoSansJP-Bold.ttf'), fontWeight: 700 },
  ],
});
// 日本語は単語の区切りが無いので、1文字ずつ折り返せるようにする
Font.registerHyphenationCallback((word) => [...word].flatMap((c) => [c, '']));

const ACCENT = '#2457D6', INK = '#1A1D23', MUTED = '#5B6270', LINE = '#DDE1E7';
const s = StyleSheet.create({
  page: { fontFamily: 'NotoSansJP', fontSize: 10, color: INK, padding: 32 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, borderBottom: `2 solid ${ACCENT}`, paddingBottom: 10, marginBottom: 14 },
  title: { fontSize: 16, fontWeight: 700 },
  sub: { fontSize: 9, color: MUTED },
  kpis: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  kpi: { flex: 1, border: `1 solid ${LINE}`, borderRadius: 6, padding: 8 },
  kv: { fontSize: 16, fontWeight: 700, marginVertical: 2 },
  h: { fontSize: 11, fontWeight: 700, marginBottom: 6 },
  row: { flexDirection: 'row', borderBottom: `1 solid ${LINE}`, paddingVertical: 4, gap: 8 },
});

function FollowerLine({ data }: { data: ReportData['followers'] }) {
  if (data.length < 2) return <Text style={s.sub}>フォロワーの記録が2日分たまると表示されます</Text>;
  const W = 360, H = 90;
  const v = data.map((d) => d.followers), min = Math.min(...v), max = Math.max(...v), span = Math.max(1, max - min);
  const d = data.map((p, i) => `${i ? 'L' : 'M'}${((i / (data.length - 1)) * W).toFixed(1)} ${(H - ((p.followers - min) / span) * (H - 10) - 5).toFixed(1)}`).join(' ');
  return (
    <View>
      <Svg width={W} height={H}>
        <Path d={d} stroke={ACCENT} strokeWidth={2} fill="none" />
      </Svg>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', width: W }}>
        <Text style={s.sub}>{data[0].day.slice(5).replace('-', '/')} {fmt(v[0])}人</Text>
        <Text style={s.sub}>{data.at(-1)!.day.slice(5).replace('-', '/')} {fmt(v.at(-1))}人</Text>
      </View>
    </View>
  );
}

export function ReportPdf({ r }: { r: ReportData }) {
  return (
    <Document title={`${r.account.name} 運用レポート ${r.period.label}`} author={r.company ?? undefined}>
      <Page size="A4" orientation="landscape" style={s.page}>
        <View style={s.head}>
          {r.logo && <Image src={{ data: r.logo.data, format: r.logo.mime.includes('png') ? 'png' : 'jpg' }} style={{ height: 32, maxWidth: 120, objectFit: 'contain' }} />}
          <View style={{ flex: 1 }}>
            <Text style={s.title}>{r.account.name} X運用レポート {r.period.label}</Text>
            <Text style={s.sub}>@{r.account.handle} ・ 期間 {r.period.from.replace(/-/g, '/')}〜{r.period.to.replace(/-/g, '/')}{r.company ? ` ・ ${r.company}` : ''}</Text>
          </View>
        </View>
        <View style={s.kpis}>
          {r.kpis.map((k) => (
            <View key={k.label} style={s.kpi}>
              <Text style={s.sub}>{k.label}</Text>
              <Text style={s.kv}>{k.value}</Text>
              <Text style={s.sub}>{k.note}</Text>
            </View>
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 20 }}>
          <View style={{ flex: 1 }}>
            <Text style={s.h}>今期の要点</Text>
            {r.summary.map((l, i) => <Text key={i} style={{ marginBottom: 3, lineHeight: 1.15 }}>・{l}</Text>)}
            <Text style={[s.h, { marginTop: 10 }]}>フォロワー推移</Text>
            <FollowerLine data={r.followers} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.h}>インプ上位の投稿</Text>
            {r.topPosts.map((p, i) => (
              <View key={i} style={s.row}>
                <Text style={{ width: 34, color: MUTED }}>{p.date.slice(5).replace('-', '/')}</Text>
                <Text style={{ flex: 1 }}>{p.text.length > 60 ? p.text.slice(0, 60) + '…' : p.text}</Text>
                <Text style={{ width: 54, textAlign: 'right', fontWeight: 700 }}>{fmt(p.impressions)}</Text>
              </View>
            ))}
            <Text style={[s.h, { marginTop: 12 }]}>インプが多かったやりとり相手</Text>
            {r.partners.length === 0 && <Text style={s.sub}>期間中の返信・引用・メンションはありません</Text>}
            {r.partners.map((p) => (
              <View key={p.handle} style={s.row}>
                <Text style={{ flex: 1 }}>{p.name ? `${p.name} @${p.handle}` : '@' + p.handle}</Text>
                <Text style={{ width: 40, textAlign: 'right', color: MUTED }}>{p.count}回</Text>
                <Text style={{ width: 54, textAlign: 'right', fontWeight: 700 }}>{fmt(p.total)}</Text>
              </View>
            ))}
          </View>
        </View>
        <Text style={[s.sub, { position: 'absolute', bottom: 16, left: 32 }]} fixed>
          数値はXの公開情報から取得。インプは期間内に投稿された投稿の合計です。
        </Text>
      </Page>
    </Document>
  );
}

export async function reportPdf(r: ReportData): Promise<Buffer> {
  return renderToBuffer(<ReportPdf r={r} />);
}
