import { test } from 'node:test';
import assert from 'node:assert/strict';
import { periodFor } from './report';
import { parseRecipients } from './mail';

test('先月・先週の期間(日本時間基準)', () => {
  // 2027-01-01 06:00 JST = 2026-12-31 21:00 UTC
  const now = new Date('2026-12-31T21:00:00Z');
  assert.deepEqual(periodFor('month', now), { kind: 'month', from: '2026-12-01', to: '2026-12-31', label: '2026年12月' });
  // 2026-12-14(月) 06:00 JST
  const mon = new Date('2026-12-13T21:00:00Z');
  const w = periodFor('week', mon);
  assert.equal(w.from, '2026-12-07');
  assert.equal(w.to, '2026-12-13');
});

test('送付先の読み取り', () => {
  assert.deepEqual(parseRecipients('a@example.com, 不正, b@example.jp、c@x.co'), ['a@example.com', 'b@example.jp', 'c@x.co']);
});
