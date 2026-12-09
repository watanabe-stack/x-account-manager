'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import * as q from '@/lib/queries';
import { parseRecipients } from '@/lib/mail';
import { sendReport } from '@/lib/deliver';

const cleanHandle = (s: FormDataEntryValue | null) =>
  String(s ?? '')
    .trim()
    .replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//, '')
    .replace(/^@/, '')
    .replace(/[/?].*$/, '')
    .toLowerCase();

export async function addAccountAction(form: FormData) {
  const handle = cleanHandle(form.get('handle'));
  if (!/^[a-z0-9_]{1,15}$/.test(handle)) return;
  await q.addAccount(handle, form.get('competitor') === '1');
  revalidatePath('/', 'layout');
}

export async function deleteAccountAction(form: FormData) {
  await q.deleteAccount(Number(form.get('id')));
  revalidatePath('/', 'layout');
}

export async function addMeasureAction(form: FormData) {
  const handle = String(form.get('handle'));
  const a = await q.getAccount(handle);
  const day = String(form.get('day'));
  const text = String(form.get('text') ?? '').trim();
  if (!a || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !text) return;
  await q.addMeasure(a.id, day, text.slice(0, 200));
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
