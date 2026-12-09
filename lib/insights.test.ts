import { test } from 'node:test';
import assert from 'node:assert/strict';
import { advice, factors, median, verdicts, type InsightPost } from './insights';

const NOW = Date.parse('2026-12-10T12:00:00Z');
// 日本時間の時刻で投稿を作る
const post = (i: number, jstHour: number, imp: number, extra: Partial<InsightPost> = {}): InsightPost => ({
  id: 'p' + i,
  created_at: new Date(Date.UTC(2026, 11, 1 + (i % 7), jstHour - 9)),
  kind: 'post', media: [], has_url: false, hashtags: [], char_len: 60, tag: null, impressions: imp, ...extra,
});

test('中央値', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(median([]), 0);
});

test('動画が効いていて夜が強いことを見つけ、今週やることに出す', () => {
  const ps: InsightPost[] = [];
  for (let i = 0; i < 12; i++) ps.push(post(i, 12, 1000)); // 昼・文字だけ
  for (let i = 12; i < 16; i++) ps.push(post(i, 21, 3000)); // 夜
  for (let i = 16; i < 20; i++) ps.push(post(i, 12, 2600, { media: [{ type: 'video' }] })); // 昼・動画
  const fs = factors(ps, [], NOW);
  const video = fs.find((f) => f.key === 'media:video')!;
  assert.ok(video.lift > 2);
  const night = fs.find((f) => f.key === 'slot:夜(19〜24時)')!;
  assert.ok(night.lift > 2);
  const adv = advice(fs, ps, null, NOW);
  assert.ok(adv.length >= 2 && adv.length <= 3);
  assert.ok(adv.some((a) => a.text.includes('夜')), JSON.stringify(adv));
  assert.ok(adv.some((a) => a.text.includes('動画')), JSON.stringify(adv));
});

test('当たり・外れ・集計中の判定', () => {
  const ps = [post(1, 12, 1000), post(2, 12, 1000), post(3, 12, 1000), post(4, 12, 1000), post(5, 12, 2000), post(6, 12, 500)];
  const fresh = { ...post(7, 12, 10), created_at: new Date(NOW - 3600_000) };
  const v = verdicts([...ps, fresh], NOW);
  assert.equal(v.get('p5')!.label, '当たり');
  assert.equal(v.get('p6')!.label, '外れ');
  assert.equal(v.get('p1')!.label, '普通');
  assert.equal(v.get('p7')!.label, '集計中');
});

test('投稿が少なければ助言を出さない', () => {
  const ps = [post(1, 12, 100), post(2, 21, 900)];
  assert.deepEqual(advice(factors(ps, [], NOW), ps, null, NOW), []);
});
