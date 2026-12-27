// クライアント用の閲覧専用ページ(/view/<合言葉>)。
// 合言葉はクライアントごとに1つ(clients.view_token)。作り直すと古いリンクは使えなくなる。
// 以前の「全体で1本」のリンクは、最初のクライアント(DAMZグループ)のリンクとして引き継いだ(db/schema.sql)。
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { sql } from './db';

/** 閲覧の範囲(1つのクライアント) */
export type ViewScope = { clientId: number; name: string };

const same = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
const newToken = () => randomBytes(18).toString('base64url');

export async function resolveViewToken(t: string): Promise<ViewScope | null> {
  if (!t || !/^[A-Za-z0-9_-]{8,64}$/.test(t)) return null;
  const db = sql();
  const [c] = await db<{ id: number; name: string; view_token: string }[]>`select id, name, view_token from clients where view_token = ${t}`;
  if (c && same(c.view_token, t)) return { clientId: c.id, name: c.name };
  return null;
}

/** その範囲で見てよいアカウントか */
export function inScope(scope: ViewScope, a: { is_competitor: boolean; client_id: number | null }) {
  return !a.is_competitor && a.client_id === scope.clientId;
}

// ---- クライアントごとのリンク ----
export async function rotateClientToken(clientId: number) {
  const t = newToken();
  await sql()`update clients set view_token = ${t} where id = ${clientId}`;
  return t;
}
export async function disableClientToken(clientId: number) {
  await sql()`update clients set view_token = null where id = ${clientId}`;
}
