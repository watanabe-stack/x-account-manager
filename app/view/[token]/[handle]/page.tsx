import { notFound } from 'next/navigation';
import { getAccount } from '@/lib/queries';
import { inScope, resolveViewToken } from '@/lib/viewer';
import { AccountView, type SP } from '../../../accounts/[handle]/account-view';

export const dynamic = 'force-dynamic';

export default async function ViewAccount({ params, searchParams }: { params: Promise<{ token: string; handle: string }>; searchParams: Promise<SP> }) {
  const { token, handle } = await params;
  const scope = await resolveViewToken(token);
  if (!scope) notFound();
  // URLの@名を他社のものに書き換えても開けない
  const a = await getAccount(handle);
  if (!a || !inScope(scope, a)) notFound();
  return <AccountView handle={handle} sp={await searchParams} base={`/view/${token}/${handle}`} viewer />;
}
