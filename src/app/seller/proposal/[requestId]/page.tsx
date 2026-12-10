import { redirect } from 'next/navigation';

export default async function LegacyOfferPage({
  params,
}: {
  params: Promise<{ requestId: string }>;
}) {
  const { requestId } = await params;
  redirect(`/needs/${requestId}/offer`);
}
