import { ensureSchema } from '@/lib/db';
import { collectHourly } from '@/lib/collect';

export const maxDuration = 120;
export const dynamic = 'force-dynamic';

// GitHub Actions から1時間ごとに呼ばれる(.github/workflows/hourly.yml)。
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return new Response('unauthorized', { status: 401 });
  }
  await ensureSchema();
  return Response.json(await collectHourly());
}
