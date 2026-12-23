// クライアント用の閲覧専用ページ(/view/<合言葉>)。合言葉はデータベースに保存し、作り直すと古いリンクは使えなくなる。
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { sql } from './db';

const KEY = 'VIEW_TOKEN';

export async function getViewToken(): Promise<string | null> {
  const [r] = await sql()<{ value: string }[]>`select value from app_config where key = ${KEY}`;
  return r?.value ?? null;
}

/** 新しい合言葉を作る(前のリンクは使えなくなる) */
export async function rotateViewToken() {
  const t = randomBytes(18).toString('base64url');
  await sql()`insert into app_config (key, value) values (${KEY}, ${t})
    on conflict (key) do update set value = excluded.value, updated_at = now()`;
  return t;
}

export async function disableViewToken() {
  await sql()`delete from app_config where key = ${KEY}`;
}

export async function isValidViewToken(t: string) {
  const cur = await getViewToken();
  if (!cur || !t) return false;
  const a = Buffer.from(cur), b = Buffer.from(t);
  return a.length === b.length && timingSafeEqual(a, b);
}
