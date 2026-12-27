'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import * as q from '@/lib/queries';
import { sql, ensureSchema } from '@/lib/db';
import { refreshProfiles, collectHourly } from '@/lib/collect';
import { parseRecipients } from '@/lib/mail';
import { sendReport } from '@/lib/deliver';
import { setConfig } from '@/lib/config';
import { checkXToken, enableHourly, disableHourly, appUrl } from '@/lib/setup';
import { headers } from 'next/headers';
import { disableClientToken, rotateClientToken } from '@/lib/viewer';

const cleanHandle = (s: FormDataEntryValue | null) =>
  String(s ?? '')
    .trim()
    .replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//, '')
    .replace(/^@/, '')
    .replace(/[/?].*$/, '')
    .toLowerCase();

export async function addAccountAction(form: FormData) {
  // 1行に1つ(またはスペース・カンマ区切り)で、@名やURLをまとめて登録できる
  const items = String(form.get('handle') ?? '').split(/[\s,、]+/).map(cleanHandle).filter((h) => /^[a-z0-9_]{1,15}$/.test(h));
  const clientId = Number(form.get('client')) || null;
  for (const h of new Set(items)) await q.addAccount(h, form.get('competitor') === '1', clientId);
  // 登録したらすぐに表示名と番号を取りに行く(1件約1.5円)。失敗しても次の収集で取り直す
  try {
    const fresh = await sql()<{ id: number; handle: string; x_user_id: string | null }[]>`
      select id, handle, x_user_id from accounts where x_user_id is null`;
    if (fresh.length) await refreshProfiles(fresh);
  } catch (e) {
    console.error(e);
  }
  revalidatePath('/', 'layout');
  redirect(clientId ? `/clients/${clientId}?msg=${encodeURIComponent(`${new Set(items).size} 件を登録しました`)}` : `/settings?added=${items.length}`);
}

export async function deleteAccountAction(form: FormData) {
  await q.deleteAccount(Number(form.get('id')));
  revalidatePath('/', 'layout');
  const back = Number(form.get('back'));
  if (back) redirect(`/clients/${back}?msg=${encodeURIComponent('削除しました')}`);
}

export async function addMeasureAction(form: FormData) {
  const handle = String(form.get('handle'));
  const a = await q.getAccount(handle);
  const day = String(form.get('day'));
  const text = String(form.get('text') ?? '').trim();
  if (!a || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !text) return;
  // 答え合わせ(任意): 見る指標・目標%・何日後に判定するか
  const metric = String(form.get('metric') ?? '');
  const target = Number(String(form.get('target_pct') ?? '').replace(/[％%+＋\s]/g, '').normalize('NFKC'));
  const after = Number(form.get('after_days')) || 14;
  const hypothesis = String(form.get('hypothesis') ?? '').trim().slice(0, 300) || null;
  const plan = metric && Number.isFinite(target) && String(form.get('target_pct') ?? '').trim()
    ? { hypothesis, metric, target_pct: target, check_day: new Date(Date.parse(day + 'T00:00:00Z') + after * 86_400_000).toISOString().slice(0, 10) }
    : null;
  await q.addMeasure(a.id, day, text.slice(0, 200), plan);
  redirect(`/accounts/${handle}?tab=test&pivot=${day}`);
}

export async function deleteMeasureAction(form: FormData) {
  await q.deleteMeasure(Number(form.get('id')));
  revalidatePath(`/accounts/${form.get('handle')}`);
}

export async function addKeywordAction(form: FormData) {
  const a = await q.getAccount(String(form.get('handle')));
  const word = String(form.get('word') ?? '').trim();
  if (!a || !word) return;
  await q.addKeyword(a.id, word.slice(0, 50));
  revalidatePath(`/accounts/${a.handle}`);
}

export async function deleteKeywordAction(form: FormData) {
  await q.deleteKeyword(Number(form.get('id')));
  revalidatePath(`/accounts/${form.get('handle')}`);
}

export async function setTagAction(form: FormData) {
  const tag = String(form.get('tag') ?? '');
  await q.setPostTag(String(form.get('id')), tag || null);
  revalidatePath(`/accounts/${form.get('handle')}`);
}

export async function saveSubscriptionAction(form: FormData) {
  const a = await q.getAccount(String(form.get('handle')));
  if (!a) return;
  const recipients = parseRecipients(String(form.get('recipients') ?? '')).join(', ');
  await q.saveSubscription(a.id, {
    recipients,
    frequency: form.get('frequency') === 'weekly' ? 'weekly' : 'monthly',
    format: form.get('format') === 'pptx' ? 'pptx' : 'pdf',
    enabled: form.get('enabled') === 'on' && recipients.length > 0,
  });
  revalidatePath(`/accounts/${a.handle}`);
}

/** いまの設定で1通送ってみる(結果はURLで画面に返す) */
export async function testSendAction(form: FormData) {
  const handle = String(form.get('handle'));
  const a = await q.getAccount(handle);
  const sub = a ? await q.getSubscription(a.id) : null;
  let result = 'ok';
  try {
    if (!a || !sub?.recipients) throw new Error('先に送付先を保存してください');
    await sendReport(a.id, { kind: sub.frequency === 'weekly' ? 'week' : 'month', format: sub.format === 'pptx' ? 'pptx' : 'pdf', recipients: sub.recipients });
  } catch (e) {
    result = (e as Error).message.slice(0, 150);
  }
  redirect(`/accounts/${handle}?tab=report&sent=${encodeURIComponent(result)}`);
}

export async function saveBrandAction(form: FormData) {
  const company = String(form.get('company') ?? '').trim() || null;
  const file = form.get('logo');
  let logo: { data: Buffer; mime: string } | null | undefined;
  if (form.get('removeLogo') === 'on') logo = null;
  else if (file instanceof File && file.size > 0) {
    if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 1_000_000) {
      redirect('/settings?logo=invalid');
    }
    logo = { data: Buffer.from(await file.arrayBuffer()), mime: file.type };
  }
  await q.saveBrand(company, logo);
  redirect('/settings?saved=1');
}

// ---- 初期設定 ----

export async function saveXTokenAction(form: FormData) {
  await setConfig('X_BEARER_TOKEN', String(form.get('value') ?? ''));
  const r = await checkXToken();
  redirect(`/setup?x=${r.ok ? 'ok' : 'ng'}&msg=${encodeURIComponent(r.message)}`);
}

export async function saveMailAction(form: FormData) {
  const key = String(form.get('key') ?? '');
  const from = String(form.get('from') ?? '');
  if (key) await setConfig('RESEND_API_KEY', key);
  if (from) await setConfig('MAIL_FROM', from);
  redirect('/setup?mail=saved');
}

export async function enableHourlyAction() {
  const url = appUrl((await headers()).get('host'));
  let ok = true, msg = '1時間ごとの収集を登録しました';
  try {
    if (!url) throw new Error('公開URLがわかりません');
    await enableHourly(url);
  } catch (e) {
    ok = false;
    msg = `登録できませんでした: ${String((e as Error).message ?? e).slice(0, 160)}`;
  }
  redirect(`/setup?hourly=${ok ? 'ok' : 'ng'}&msg=${encodeURIComponent(msg)}`);
}

export async function disableHourlyAction() {
  try {
    await disableHourly();
  } catch {}
  redirect('/setup?hourly=off');
}

/** 画面の「今すぐ収集」: 1時間ごとの収集と同じ処理(表示名の取得、未取り込みのアカウントは過去30日分)をすぐ実行 */
export async function collectNowAction() {
  let msg: string;
  try {
    await ensureSchema();
    const r = await collectHourly();
    msg = `収集しました(投稿 ${r.posts} 件)` + (r.errors.length ? ` / 注意: ${r.errors.slice(0, 3).join(' / ')}` : '');
  } catch (e) {
    msg = `収集できませんでした: ${String((e as Error).message ?? e).slice(0, 200)}`;
  }
  revalidatePath('/', 'layout');
  redirect(`/?collected=${encodeURIComponent(msg)}`);
}

// ---- クライアント ----

const clientPage = (id: number, msg?: string) => `/clients/${id}${msg ? `?msg=${encodeURIComponent(msg)}` : ''}`;

export async function addClientAction(form: FormData) {
  const name = String(form.get('name') ?? '').trim().slice(0, 60);
  if (!name) return;
  const id = await q.addClient(name);
  revalidatePath('/', 'layout');
  redirect(clientPage(id, 'クライアントを追加しました。下の「アカウントを登録」から、このクライアントのアカウントを入れてください'));
}

export async function renameClientAction(form: FormData) {
  const id = Number(form.get('id'));
  const name = String(form.get('name') ?? '').trim().slice(0, 60);
  if (!id || !name) return;
  await q.renameClient(id, name);
  revalidatePath('/', 'layout');
  redirect(clientPage(id, '名前を変えました'));
}

export async function deleteClientAction(form: FormData) {
  const id = Number(form.get('id'));
  if (!id) return;
  await q.deleteClient(id);
  revalidatePath('/', 'layout');
  redirect('/clients?deleted=1');
}

export async function updateAccountAction(form: FormData) {
  const id = Number(form.get('id'));
  const back = Number(form.get('back')) || null;
  const clientId = Number(form.get('client')) || null;
  if (!id) return;
  await q.updateAccount(id, { competitor: form.get('competitor') === '1', clientId });
  revalidatePath('/', 'layout');
  redirect(back ? clientPage(back, '変更しました') : '/settings');
}

export async function createClientLinkAction(form: FormData) {
  const id = Number(form.get('id'));
  if (!id) return;
  await rotateClientToken(id);
  redirect(clientPage(id, '新しい閲覧リンクを作りました。前のリンクはもう開けません') + '#viewer');
}

export async function disableClientLinkAction(form: FormData) {
  const id = Number(form.get('id'));
  if (!id) return;
  await disableClientToken(id);
  redirect(clientPage(id, '閲覧ページを止めました。リンクはもう開けません') + '#viewer');
}
