import { AccountView, type SP } from './account-view';

export const dynamic = 'force-dynamic';

export default async function AccountPage({ params, searchParams }: { params: Promise<{ handle: string }>; searchParams: Promise<SP> }) {
  const { handle } = await params;
  return <AccountView handle={handle} sp={await searchParams} base={`/accounts/${handle}`} />;
}
