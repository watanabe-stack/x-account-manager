import { ensureSchema } from '@/lib/db';
import { collect } from '@/lib/collect';
import { deliverDue } from '@/lib/deliver';

export const maxDuration = 300;
export const dynamic = 'force-dynamic';

// Vercel Cron から1日1回呼ばれる(vercel.json)。Authorization: Bearer <CRON_SECRET> を確認する。
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return new Response('unauthorized', { status: 401 });
  }
  await ensureSchema();
  const result = await collect();
  // 収集のあとに、送る日ならレポートを自動配信する
  const mailErrors = await deliverDue();
  return Response.json({ ...result, mailErrors });
}
