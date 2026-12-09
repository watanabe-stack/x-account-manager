// PowerPointレポート(16:9、3枚)。クライアントが自分で編集しやすい形。
import PptxGenJS from 'pptxgenjs';
import { fmt } from './format';
import type { ReportData } from './report';

const FONT = 'Noto Sans JP';
const ACCENT = '2457D6', INK = '1A1D23', MUTED = '5B6270';

export async function reportPptx(r: ReportData): Promise<Buffer> {
  const p = new PptxGenJS();
  p.layout = 'LAYOUT_WIDE'; // 13.33 x 7.5 inch
  p.title = `${r.account.name} 運用レポート ${r.period.label}`;
  const logo = r.logo ? `data:${r.logo.mime};base64,${r.logo.data.toString('base64')}` : null;

  const header = (slide: PptxGenJS.Slide, title: string) => {
    if (logo) slide.addImage({ data: logo, x: 0.5, y: 0.35, h: 0.5, w: 1.5, sizing: { type: 'contain', w: 1.5, h: 0.5 } });
    slide.addText(title, { x: logo ? 2.2 : 0.5, y: 0.3, w: 10, h: 0.6, fontFace: FONT, fontSize: 22, bold: true, color: INK });
    slide.addShape(p.ShapeType.line, { x: 0.5, y: 1.0, w: 12.3, h: 0, line: { color: ACCENT, width: 2 } });
  };

  // 1枚目: 表紙と主要数値
  const s1 = p.addSlide();
  header(s1, `${r.account.name} X運用レポート`);
  s1.addText(`${r.period.label}(${r.period.from.replace(/-/g, '/')}〜${r.period.to.replace(/-/g, '/')})  @${r.account.handle}${r.company ? '  ' + r.company : ''}`,
    { x: 0.5, y: 1.15, w: 12, h: 0.4, fontFace: FONT, fontSize: 12, color: MUTED });
  r.kpis.forEach((k, i) => {
    const x = 0.5 + i * 3.1;
    s1.addShape(p.ShapeType.roundRect, { x, y: 1.8, w: 2.9, h: 1.6, rectRadius: 0.08, fill: { color: 'FFFFFF' }, line: { color: 'DDE1E7' } });
    s1.addText([
      { text: k.label + '\n', options: { fontSize: 11, color: MUTED } },
      { text: k.value + '\n', options: { fontSize: 26, bold: true, color: INK } },
      { text: k.note, options: { fontSize: 10, color: MUTED } },
    ], { x: x + 0.15, y: 1.85, w: 2.6, h: 1.5, fontFace: FONT, valign: 'middle' });
  });
  s1.addText('今期の要点', { x: 0.5, y: 3.7, w: 12, h: 0.4, fontFace: FONT, fontSize: 14, bold: true, color: INK });
  s1.addText(r.summary.map((l) => ({ text: l, options: { bullet: true, breakLine: true } })),
    { x: 0.5, y: 4.1, w: 12.3, h: 3, fontFace: FONT, fontSize: 13, color: INK, valign: 'top', paraSpaceAfter: 6 });

  // 2枚目: フォロワー推移
  const s2 = p.addSlide();
  header(s2, 'フォロワー推移');
  if (r.followers.length >= 2) {
    s2.addChart(p.ChartType.line, [{ name: 'フォロワー', labels: r.followers.map((f) => f.day.slice(5).replace('-', '/')), values: r.followers.map((f) => f.followers) }], {
      x: 0.5, y: 1.3, w: 12.3, h: 5.6, chartColors: [ACCENT], lineSize: 2, lineDataSymbol: 'none',
      catAxisLabelFontFace: FONT, valAxisLabelFontFace: FONT, catAxisLabelFontSize: 9, valAxisLabelFontSize: 10, showLegend: false,
    });
  } else {
    s2.addText('フォロワーの記録が2日分たまると表示されます', { x: 0.5, y: 3, w: 12, h: 0.5, fontFace: FONT, fontSize: 14, color: MUTED });
  }

  // 3枚目: 上位の投稿とやりとり相手
  const s3 = p.addSlide();
  header(s3, 'インプ上位の投稿とやりとり相手');
  const th = { bold: true, color: MUTED, fontSize: 10 };
  s3.addTable([
    [{ text: '日付', options: th }, { text: '投稿', options: th }, { text: 'インプ', options: { ...th, align: 'right' as const } }],
    ...r.topPosts.map((t) => [{ text: t.date.slice(5).replace('-', '/') }, { text: t.text.length > 70 ? t.text.slice(0, 70) + '…' : t.text }, { text: fmt(t.impressions), options: { align: 'right' as const, bold: true } }]),
  ], { x: 0.5, y: 1.3, w: 7.6, colW: [0.8, 5.6, 1.2], fontFace: FONT, fontSize: 11, color: INK, border: { type: 'solid', color: 'DDE1E7', pt: 0.5 } });
  s3.addTable([
    [{ text: 'やりとり相手', options: th }, { text: '回数', options: { ...th, align: 'right' as const } }, { text: '合計インプ', options: { ...th, align: 'right' as const } }],
    ...(r.partners.length ? r.partners : [{ handle: '(期間中の返信・引用・メンションなし)', count: 0, total: 0 }]).map((x) => [
      { text: x.count ? ('name' in x && x.name ? `${x.name}\n@${x.handle}` : '@' + x.handle) : x.handle }, { text: x.count ? String(x.count) : '', options: { align: 'right' as const } }, { text: x.count ? fmt(x.total) : '', options: { align: 'right' as const, bold: true } },
    ]),
  ], { x: 8.4, y: 1.3, w: 4.4, colW: [2.4, 0.8, 1.2], fontFace: FONT, fontSize: 11, color: INK, border: { type: 'solid', color: 'DDE1E7', pt: 0.5 } });

  const out = await p.write({ outputType: 'nodebuffer' });
  return out as Buffer;
}
