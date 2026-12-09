import { getAccount } from '@/lib/queries';
import { renderReport } from '@/lib/deliver';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// レポートのダウンロード: /api/report/<handle>?period=month|week|30d&format=pdf|pptx
// (画面と同じくパスワードで保護されます)
export async function GET(req: Request, { params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const url = new URL(req.url);
  const a = await getAccount(handle);
  if (!a) return new Response('not found', { status: 404 });
  const kind = (['month', 'week', '30d'] as const).find((k) => k === url.searchParams.get('period')) ?? 'month';
  const format = url.searchParams.get('format') === 'pptx' ? 'pptx' : 'pdf';
  const { content, filename } = await renderReport(a.id, kind, format);
  return new Response(new Uint8Array(content), {
    headers: {
      'Content-Type': format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
}
