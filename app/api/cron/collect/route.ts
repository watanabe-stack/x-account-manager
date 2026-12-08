import { collect } from '@/lib/collect';

export const maxDuration = 300;
export const dynamic = 'force-dynamic';

// Vercel Cron から1日1回呼ばれる(vercel.json)。Authorization: Bearer <CRON_SECRET> を確認する。
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return new Response('unauthorized', { status: 401 });
  }
  const result = await collect();
  return Response.json(result);
}
