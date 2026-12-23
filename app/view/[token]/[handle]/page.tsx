import { notFound } from 'next/navigation';
import { isValidViewToken } from '@/lib/viewer';
import { AccountView, type SP } from '../../../accounts/[handle]/account-view';

export const dynamic = 'force-dynamic';

export default async function ViewAccount({ params, searchParams }: { params: Promise<{ token: string; handle: string }>; searchParams: Promise<SP> }) {
  const { token, handle } = await params;
  if (!(await isValidViewToken(token))) notFound();
  return <AccountView handle={handle} sp={await searchParams} base={`/view/${token}/${handle}`} viewer />;
}
