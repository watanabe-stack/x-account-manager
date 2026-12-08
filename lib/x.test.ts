import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePage } from './x';
import { judgeSentiment } from './sentiment';

const page = {
  data: [
    { id: '1', text: '@friend ありがとう! https://t.co/a', created_at: '2026-12-01T00:00:00Z', in_reply_to_user_id: '9',
      referenced_tweets: [{ type: 'replied_to' as const, id: '100' }], entities: { mentions: [{ username: 'Friend' }], urls: [{}] },
      public_metrics: { impression_count: 500, like_count: 5, retweet_count: 1, reply_count: 2, quote_count: 0, bookmark_count: 1 } },
    { id: '2', text: '見てください', created_at: '2026-12-01T01:00:00Z', referenced_tweets: [{ type: 'quoted' as const, id: '200' }],
      attachments: { media_keys: ['m1'] }, public_metrics: { impression_count: 900 } },
    { id: '3', text: 'RT', created_at: '2026-12-01T02:00:00Z', referenced_tweets: [{ type: 'retweeted' as const, id: '300' }] },
    { id: '4', text: '続き', created_at: '2026-12-01T03:00:00Z', in_reply_to_user_id: '1', referenced_tweets: [{ type: 'replied_to' as const, id: '2' }] },
    { id: '5', text: '@media_x さんに取材されました #取材', created_at: '2026-12-01T04:00:00Z', entities: { mentions: [{ username: 'media_x' }], hashtags: [{ tag: '取材' }] } },
  ],
  includes: {
    users: [{ id: '9', username: 'Friend', name: 'F' }, { id: '8', username: 'news', name: 'N' }, { id: '1', username: 'Me', name: 'Me' }],
    tweets: [{ id: '200', text: 'x', created_at: '', author_id: '8' }],
    media: [{ media_key: 'm1', type: 'video' as const, preview_image_url: 'https://pbs.twimg.com/p.jpg', duration_ms: 30000, public_metrics: { view_count: 120 } }],
  },
};

test('投稿の種類・やりとり相手・メディアを判定する', () => {
  const r = parsePage(page, 'me');
  assert.deepEqual(r.map((p) => p.id), ['1', '2', '4', '5']); // リポストは除外
  assert.equal(r[0].kind, 'reply');
  assert.equal(r[0].replyTo, 'friend');
  assert.deepEqual(r[0].mentions, []); // 返信先と同じ相手は重複させない
  assert.equal(r[0].hasUrl, true);
  assert.equal(r[0].charLen, [...'@friend ありがとう!'].length);
  assert.equal(r[0].metrics.impressions, 500);
  assert.equal(r[1].kind, 'quote');
  assert.equal(r[1].quoteOf, 'news');
  assert.deepEqual(r[1].media, [{ type: 'video', preview: 'https://pbs.twimg.com/p.jpg', duration_ms: 30000, views: 120 }]);
  assert.equal(r[2].kind, 'post'); // 自分のスレッドの続き
  assert.equal(r[3].kind, 'mention');
  assert.deepEqual(r[3].mentions, ['media_x']);
  assert.deepEqual(r[3].hashtags, ['取材']);
});

test('口コミの簡易判定', () => {
  assert.equal(judgeSentiment('ランチ本当においしかった。また行きたい'), 'positive');
  assert.equal(judgeSentiment('30分待たされた。残念'), 'negative');
  assert.equal(judgeSentiment('土曜は営業してる?'), 'neutral');
});
