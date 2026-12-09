import { getLogo } from '@/lib/queries';

export const dynamic = 'force-dynamic';

// 設定画面のプレビュー用(パスワードで保護)
export async function GET() {
  const logo = await getLogo();
  if (!logo) return new Response('not found', { status: 404 });
  return new Response(new Uint8Array(logo.data), { headers: { 'Content-Type': logo.mime, 'Cache-Control': 'no-store' } });
}
