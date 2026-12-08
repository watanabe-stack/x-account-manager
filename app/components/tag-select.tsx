'use client';
import { setTagAction } from '../actions';
import { TAGS } from '@/lib/format';

/** 選ぶとすぐ保存されるタグ欄(保存ボタンを置かず画面をすっきりさせる) */
export function TagSelect({ id, handle, tag }: { id: string; handle: string; tag: string | null }) {
  return (
    <form action={setTagAction}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="handle" value={handle} />
      <select name="tag" defaultValue={tag ?? ''} aria-label="タグ" onChange={(e) => e.currentTarget.form?.requestSubmit()}
        style={{ border: '1px solid transparent', background: 'transparent', borderRadius: 6, padding: '4px 2px', fontSize: 12, color: tag ? 'var(--ink2)' : 'var(--muted)', cursor: 'pointer' }}>
        <option value="">タグなし</option>
        {TAGS.map((t) => <option key={t}>{t}</option>)}
      </select>
    </form>
  );
}
