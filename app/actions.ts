'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import * as q from '@/lib/queries';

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
