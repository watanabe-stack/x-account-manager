'use client';
import { useFormStatus } from 'react-dom';

// 押している間は「収集中…」にして、二度押しを防ぐ
export function CollectButton() {
  const { pending } = useFormStatus();
  return (
    <button className="btn ghost" disabled={pending} style={{ marginLeft: 'auto' }}>
      {pending ? '収集中…(1〜2分)' : '今すぐ収集'}
    </button>
  );
}
