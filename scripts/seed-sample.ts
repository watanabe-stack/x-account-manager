// 画面確認用のサンプルデータを入れる(実在しない架空のアカウント)。
// 本番のデータベースでは実行しないこと。 `npm run db:seed-sample -- --reset` で入れ直し。
import './env';
import { sql } from '../lib/db';
import { judgeSentiment } from '../lib/sentiment';

const db = sql();
if (process.argv.includes('--reset')) {
  await db`truncate accounts, x_users, collect_runs restart identity cascade`;
}

let seed = 42;
const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
const pick = <T>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
const DAY = 86_400_000;
const now = Date.now();

const accounts: [string, string, number, number, boolean][] = [
  ['sample_shoji', 'サンプル商事', 2800, 4200, false], ['kakuu_cafe', '架空カフェ', 1450, 2100, false],
  ['test_fudosan', 'テスト不動産', 920, 1300, false], ['dummy_salon', 'ダミー美容室', 3100, 2600, false],
  ['rei_clinic', '例示クリニック', 640, 900, false], ['mihon_bakery', '見本ベーカリー', 5200, 3300, false],
  ['kari_koumuten', '仮置き工務店', 410, 700, false], ['sample_juku', 'サンプル塾', 1880, 1500, false],
  ['kakuu_gym', '架空ジム', 2600, 1900, false], ['test_shoten', 'テスト書店', 730, 950, false],
  ['dummy_ryokan', 'ダミー旅館', 4100, 3000, false], ['rei_design', '例示デザイン', 1320, 1200, false],
  ['comp_cafe_a', '競合A(同業カフェ)', 6400, 3600, true], ['comp_salon_b', '競合B(同業サロン)', 2900, 2000, true],
];
const partners = ['local_news_jp', 'sample_influencer', 'kakuu_gourmet', 'test_media', 'dummy_fan01', 'rei_partner', 'mihon_writer', 'kari_customer', 'sample_city'];
const texts = [
  '新メニューのお知らせです。今週末から店頭で提供します。', 'ご来店ありがとうございました!写真を引用させていただきます。',
  'よくあるご質問にお答えします。予約は前日まで受け付けています。', 'スタッフ紹介シリーズ第3回。今日は店長です。',
  '年末年始の営業時間について', 'いつも応援ありがとうございます。こちらこそよろしくお願いします。',
  'イベント出店のレポートです。たくさんのご来場ありがとうございました。', '期間限定キャンペーンのお知らせ https://t.co/sample',
];
const tags = ['告知', 'ノウハウ', '雑談', '事例', 'キャンペーン'];
const reviews = [
  'ここのランチ本当においしかった。また行きたい', '今度の土曜って営業してるのかな?', '予約したのに30分待たされた。ちょっと残念',
  '新メニュー試した!見た目もかわいい', '駅から少し歩くけど場所わかりやすかった', 'スタッフさんの対応が丁寧で好印象', '値段のわりに微妙だったかも',
];

for (const p of partners) {
  await db`insert into x_users (handle, followers) values (${p}, ${Math.round(500 + rnd() * 80000)}) on conflict do nothing`;
}

let postId = 1_000_000;
for (const [handle, name, fol, impBase, comp] of accounts) {
  const [a] = await db`
    insert into accounts (handle, name, is_competitor, x_user_id) values (${handle}, ${name}, ${comp}, ${'sample-' + handle})
    on conflict (handle) do update set name = excluded.name returning id`;
  // フォロワー: 60日分。11/9以降は増え方が速い
  let f = fol * 0.92;
  for (let d = 60; d >= 0; d--) {
    const t = now - d * DAY;
    f += fol * 0.0012 * (d < 30 ? 1.6 : 1) * (0.2 + rnd() * 1.2);
    const day = new Date(t + 9 * 3600_000).toISOString().slice(0, 10);
    await db`insert into follower_snapshots (account_id, day, followers) values (${a.id}, ${day}, ${Math.round(f)}) on conflict do nothing`;
  }
  // 投稿: 60日分、1日0〜3件
  for (let d = 60; d >= 0; d--) {
    const n = Math.floor(rnd() * 4);
    for (let i = 0; i < n; i++) {
      const hour = pick([8, 9, 12, 12, 13, 18, 19, 19, 20, 21, 22]);
      const created = new Date(now - d * DAY - (now % DAY) + (hour - 9) * 3600_000 + Math.floor(rnd() * 60) * 60_000);
      if (created.getTime() > now) continue;
      const kind = pick(['post', 'post', 'post', 'reply', 'reply', 'quote', 'mention']);
      const who = kind === 'post' ? null : pick(partners);
      const mediaKind = rnd() < 0.35 ? 'photo' : rnd() < 0.12 ? 'video' : null;
      const lift = (d < 30 ? 1.3 : 1) * (hour >= 18 ? 1.4 : 1) * (mediaKind ? 1.5 : 1) * (kind === 'quote' ? 1.3 : 1);
      const finalImp = Math.round(impBase * lift * (0.3 + rnd() * 2.2));
      const er = 0.01 + rnd() * 0.03;
      const text = pick(texts);
      const id = String(postId++);
      await db`
        insert into posts (id, account_id, created_at, text, kind, reply_to, quote_of, mentions, media, has_url, hashtags, char_len, tag, last_fetched_at)
        values (${id}, ${a.id}, ${created}, ${text}, ${kind}, ${kind === 'reply' ? who : null}, ${kind === 'quote' ? who : null},
          ${kind === 'mention' ? [who!] : []},
          ${db.json(mediaKind ? [{ type: mediaKind, preview: null, duration_ms: mediaKind === 'video' ? 15000 + Math.round(rnd() * 60000) : null, views: mediaKind === 'video' ? Math.round(finalImp * 0.4) : null }] : [])},
          ${text.includes('https://')}, ${rnd() < 0.3 ? ['キャンペーン'] : []}, ${[...text.replace(/https:\/\/\S+/, '')].length},
          ${rnd() < 0.8 ? pick(tags) : null}, ${new Date()})`;
      // 指標のスナップショット: 当日・1日・7日・30日後
      for (const [age, share] of [[0.05, 0.3], [1, 0.8], [7, 0.96], [30, 1]] as const) {
        const at = created.getTime() + age * DAY;
        if (at > now) break;
        const imp = Math.round(finalImp * share);
        await db`
          insert into post_metrics (post_id, captured_at, impressions, likes, reposts, replies, quotes, bookmarks)
          values (${id}, ${new Date(at)}, ${imp}, ${Math.round(imp * er * 0.7)}, ${Math.round(imp * er * 0.18)},
            ${Math.round(imp * er * 0.12)}, ${Math.round(imp * er * 0.03)}, ${Math.round(imp * er * 0.1)})
          on conflict do nothing`;
      }
    }
  }
  if (!comp) {
    await db`insert into measures (account_id, day, text) values
      (${a.id}, (current_date - 29), '投稿時間を12時台から19時台に変更'),
      (${a.id}, (current_date - 18), '画像付き投稿を週2回から週4回に')`;
    for (const word of [name.replace(/^(サンプル|架空|テスト|ダミー|例示|見本|仮置き)/, ''), name]) {
      const [k] = await db`insert into keywords (account_id, word) values (${a.id}, ${word}) on conflict (account_id, word) do update set word = excluded.word returning id`;
      for (let i = 0; i < 25; i++) {
        const t = pick(reviews);
        await db`
          insert into keyword_hits (post_id, keyword_id, author, text, created_at, impressions, sentiment)
          values (${String(postId++)}, ${k.id}, ${'user_' + Math.floor(1000 + rnd() * 9000)}, ${t},
            ${new Date(now - rnd() * 7 * DAY)}, ${Math.round(80 + rnd() * 4000)}, ${judgeSentiment(t)})
          on conflict do nothing`;
      }
    }
  }
}
console.log('サンプルデータを入れました');
await db.end();
