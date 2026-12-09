// 初期設定の状態確認と、1時間ごとの収集の自動登録(Supabaseの予約実行 pg_cron を使う)
import { databaseUrl, ensureSchema, sql } from './db';
import { configStatus, getConfig } from './config';

const JOB = 'x-account-manager-hourly';

/** 公開URL(https://〜.vercel.app)。Vercelが自動で入れる値を使う */
export function appUrl(host?: string | null) {
  const v = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (v) return `https://${v}`;
  return host ? `${host.startsWith('localhost') ? 'http' : 'https'}://${host}` : null;
}

export async function setupStatus() {
  const db = !!databaseUrl();
  let dbOk = false, dbError: string | null = null;
  if (db) {
    try {
      await ensureSchema();
      dbOk = true;
    } catch (e) {
      dbError = String((e as Error).message ?? e).slice(0, 200);
    }
  }
  const cfg = dbOk ? await configStatus() : null;
  let hourly = false;
  if (dbOk) {
    try {
      const r = await sql()`select 1 from cron.job where jobname = ${JOB}`;
      hourly = r.length > 0;
    } catch {
      hourly = false;
    }
  }
  return {
    db,
    dbOk,
    dbError,
    password: !!process.env.APP_PASSWORD,
    cronSecret: !!process.env.CRON_SECRET,
    xToken: cfg?.X_BEARER_TOKEN.set ?? false,
    mail: !!(cfg?.RESEND_API_KEY.set && cfg?.MAIL_FROM.set),
    hourly,
  };
}

/** Xのトークンが使えるか確認する(利用状況の確認APIを使う。投稿は読まない) */
export async function checkXToken(): Promise<{ ok: boolean; message: string }> {
  const token = await getConfig('X_BEARER_TOKEN');
  if (!token) return { ok: false, message: 'トークンがまだ入っていません' };
  let res: Response;
  try {
    res = await fetch('https://api.x.com/2/usage/tweets', { headers: { Authorization: `Bearer ${token}` } });
  } catch {
    return { ok: false, message: '保存しました。ただしXに接続できず確認はできませんでした(時間をおいて再度お試しください)' };
  }
  if (res.ok) return { ok: true, message: 'Xにつながりました' };
  if (res.status === 401) return { ok: false, message: 'トークンが正しくないようです。コピーし直して保存してください(401)' };
  if (res.status === 402 || res.status === 403)
    return { ok: false, message: `トークンは届きましたが、Xの側で利用が止まっています。Developer Consoleでクレジット(残高)の購入をご確認ください(${res.status})` };
  return { ok: false, message: `Xからの応答: ${res.status} ${(await res.text()).slice(0, 120)}` };
}

/** Supabaseの予約実行で、1時間ごとに /api/cron/hourly を呼ぶように登録する */
export async function enableHourly(url: string) {
  const secret = process.env.CRON_SECRET;
  if (!secret) throw new Error('CRON_SECRET が未設定です');
  const db = sql();
  await db`create extension if not exists pg_cron`;
  await db`create extension if not exists pg_net`;
  await db`select cron.schedule(${JOB}, '7 * * * *',
    format('select net.http_get(url := %L, headers := jsonb_build_object(%L, %L), timeout_milliseconds := 60000)',
      ${url + '/api/cron/hourly'}::text, 'Authorization'::text, ${'Bearer ' + secret}::text))`;
}

export async function disableHourly() {
  await sql()`select cron.unschedule(${JOB})`;
}
