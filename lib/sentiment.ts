// 口コミの好意的・否定的の簡易判定(辞書方式)。
// まずは費用ゼロで動く方式にしてあり、精度が足りなければAIでの判定に差し替える。

const POSITIVE = [
  'おいし', '美味し', 'うまい', '最高', '好き', '大好き', 'よかった', '良かった', 'いい感じ', '素敵', 'すてき',
  'かわいい', '可愛い', 'ありがと', '感謝', '丁寧', '親切', 'おすすめ', 'オススメ', '満足', '楽しかった', '楽しい',
  '嬉しい', 'うれしい', 'また行きたい', 'リピート', '感動', '神', '快適', '助かった',
];
const NEGATIVE = [
  'まずい', '不味い', '最悪', 'ひどい', '酷い', '残念', 'がっかり', '二度と', '待たされ', '遅い', '高すぎ',
  '不快', '失礼', '対応が悪', '態度が悪', '汚い', '不潔', 'うるさい', '詐欺', 'ムカつく', 'むかつく', '炎上',
  '返金', 'クレーム', '微妙', 'イマイチ', 'いまいち', '期待外れ', '不親切', '嫌い',
];

export type Sentiment = 'positive' | 'neutral' | 'negative';

export function judgeSentiment(text: string): Sentiment {
  const t = text.replace(/https?:\/\/\S+/g, '');
  const pos = POSITIVE.filter((w) => t.includes(w)).length;
  const neg = NEGATIVE.filter((w) => t.includes(w)).length;
  if (neg > pos) return 'negative';
  if (pos > neg) return 'positive';
  return 'neutral';
}
