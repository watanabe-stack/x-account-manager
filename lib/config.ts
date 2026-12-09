// 設定値の読み書き。環境変数が入っていればそれを使い、なければ画面から保存した値(app_config表)を使う。
import { sql } from './db';

export const CONFIG_KEYS = ['X_BEARER_TOKEN', 'RESEND_API_KEY', 'MAIL_FROM'] as const;
export type ConfigKey = (typeof CONFIG_KEYS)[number];

export async function getConfig(key: ConfigKey): Promise<string | null> {
  if (process.env[key]) return process.env[key]!;
  const rows = await sql()`select value from app_config where key = ${key}`;
  return rows[0]?.value ?? null;
}

export async function setConfig(key: ConfigKey, value: string) {
  const v = value.trim();
  if (!v) {
    await sql()`delete from app_config where key = ${key}`;
    return;
  }
  await sql()`insert into app_config (key, value) values (${key}, ${v})
    on conflict (key) do update set value = excluded.value, updated_at = now()`;
}

/** 設定済みかどうかだけ(値そのものは画面に出さない) */
export async function configStatus() {
  const out = {} as Record<ConfigKey, { set: boolean; fromEnv: boolean }>;
  for (const k of CONFIG_KEYS) {
    const fromEnv = !!process.env[k];
    out[k] = { set: fromEnv || !!(await getConfig(k)), fromEnv };
  }
  return out;
}
