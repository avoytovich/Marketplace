'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';

interface Need {
  request_id: number;
  user_id: number;
  title: string;
  status: string;
}

interface Offer {
  proposal_id: number;
  seller_id: number;
  provider_name?: string;
  price: string | number;
  estimated_time: string;
  message: string;
  portfolio_url: string | null;
  status: 'pending' | 'accepted' | 'rejected';
  created_at: string;
}

async function fetchJson(url: string, init?: RequestInit) {
  const response = await fetch(url, init);
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'The request could not be completed.');
  return data;
}

export default function OffersPage() {
  const { requestId } = useParams<{ requestId: string }>();
  const { user, isLoading } = useAuth();
  const [need, setNeed] = useState<Need | null>(null);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    try {
      const [needData, offerData] = await Promise.all([
        fetchJson(`/api/requests/${requestId}`),
        fetchJson(`/api/proposals?request_id=${requestId}`),
      ]);
      setNeed(needData);
      setOffers(Array.isArray(offerData) ? offerData : []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load offers.');
    } finally {
      setLoading(false);
    }
  }, [requestId]);

  useEffect(() => {
    if (!isLoading) void load();
  }, [isLoading, load]);

  const updateOffer = async (proposalId: number, status: 'accepted' | 'rejected') => {
    setWorking(true);
    setError('');
    setSuccess('');
    try {
      await fetchJson(`/api/proposals/${proposalId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      setSuccess(status === 'accepted' ? 'Offer accepted.' : 'Offer rejected.');
      await load();
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : 'Could not update offer.');
    } finally {
      setWorking(false);
    }
  };

  if (isLoading || loading) return <p className="mx-auto max-w-5xl px-5 py-16">Loading offers…</p>;

  return (
    <main className="mx-auto max-w-5xl px-5 py-10">
      <Link href={`/needs/${requestId}`} className="font-semibold text-blue-700 hover:underline">
        ← Back to need
      </Link>
      <h1 className="mt-4 text-3xl font-bold">{need?.title || 'Offers'}</h1>
      {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}
      {success && <p role="status" className="mt-5 rounded-xl bg-emerald-50 p-4 text-emerald-800">{success}</p>}

      <section className="mt-7 space-y-4">
        {!offers.length && <p className="rounded-xl border border-slate-200 bg-white p-5">No offers have been submitted.</p>}
        {offers.map((offer) => (
          <article key={offer.proposal_id} className="rounded-2xl border border-slate-200 bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">{offer.provider_name || `Provider ${offer.seller_id}`}</h2>
                <p className="mt-1 text-slate-700">{offer.estimated_time}</p>
              </div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold capitalize">{offer.status}</span>
            </div>
            <p className="mt-4 whitespace-pre-wrap">{offer.message}</p>
            <p className="mt-3 font-semibold">Price: {offer.price}</p>
            {offer.portfolio_url && (
              <a href={offer.portfolio_url} target="_blank" rel="noreferrer" className="mt-2 inline-block text-blue-700 underline">
                Portfolio
              </a>
            )}
            {user?.id === need?.user_id && need?.status === 'open' && offer.status === 'pending' && (
              <div className="mt-5 flex gap-3">
                <button
                  disabled={working}
                  onClick={() => void updateOffer(offer.proposal_id, 'accepted')}
                  className="rounded-xl bg-emerald-700 px-4 py-2 font-semibold text-white disabled:opacity-60"
                >
                  Accept
                </button>
                <button
                  disabled={working}
                  onClick={() => void updateOffer(offer.proposal_id, 'rejected')}
                  className="rounded-xl border border-slate-300 px-4 py-2 font-semibold disabled:opacity-60"
                >
                  Reject
                </button>
              </div>
            )}
          </article>
        ))}
      </section>
    </main>
  );
}
