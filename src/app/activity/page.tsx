'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';

interface Need {
  request_id: number;
  title: string;
  status: string;
  created_at: string;
}

interface Offer {
  proposal_id: number;
  request_id: number;
  request_title: string;
  request_status: string;
  requester_name: string;
  price: number | string;
  estimated_time: string;
  status: string;
  created_at: string;
}

async function fetchJson(url: string) {
  const response = await fetch(url);
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Could not load activity.');
  return data;
}

export default function ActivityPage() {
  const { user, isLoading } = useAuth();
  const [needs, setNeeds] = useState<Need[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) {
      if (!isLoading) setLoading(false);
      return;
    }
    void (async () => {
      try {
        const [ownNeeds, ownOffers] = await Promise.all([
          fetchJson('/api/requests?mine=1'),
          fetchJson('/api/proposals?mine=1'),
        ]);
        setNeeds(ownNeeds);
        setOffers(ownOffers);
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : 'Could not load activity.');
      } finally {
        setLoading(false);
      }
    })();
  }, [isLoading, user]);

  if (isLoading || loading) return <p className="mx-auto max-w-6xl px-5 py-16">Loading your activity…</p>;
  if (!user) {
    return (
      <div className="mx-auto max-w-6xl px-5 py-16">
        <h1 className="text-3xl font-bold">Your activity</h1>
        <p className="mt-3">Sign in to see needs you have posted and offers you have made.</p>
        <Link href="/signin" className="mt-5 inline-block rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white">Sign in</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-5 py-12">
      <h1 className="text-3xl font-bold">Your activity</h1>
      {error && <p role="alert" className="mt-6 rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}
      <div className="mt-8 grid gap-8 lg:grid-cols-2">
        <section>
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold">Your needs ({needs.length})</h2>
            <Link href="/needs/new" className="text-sm font-semibold text-blue-700 hover:underline">Post a need</Link>
          </div>
          <div className="mt-4 space-y-3">
            {needs.map((need) => (
              <Link key={need.request_id} href={`/needs/${need.request_id}`} className="block rounded-xl border border-slate-200 bg-white p-4 hover:border-blue-300">
                <p className="font-semibold">{need.title}</p>
                <p className="mt-1 text-sm capitalize text-slate-700">{need.status.replace(/_/g, ' ')}</p>
              </Link>
            ))}
            {!needs.length && <p className="rounded-xl border border-dashed border-slate-300 p-5 text-slate-700">You have not posted a need yet.</p>}
          </div>
        </section>
        <section>
          <h2 className="text-xl font-semibold">Your offers ({offers.length})</h2>
          <div className="mt-4 space-y-3">
            {offers.map((offer) => (
              <Link key={offer.proposal_id} href={`/needs/${offer.request_id}/offers`} className="block rounded-xl border border-slate-200 bg-white p-4 hover:border-blue-300">
                <p className="font-semibold">{offer.request_title}</p>
                <p className="mt-1 text-sm text-slate-700">Price: {offer.price} · {offer.status}</p>
              </Link>
            ))}
            {!offers.length && <p className="rounded-xl border border-dashed border-slate-300 p-5 text-slate-700">You have not submitted an offer yet.</p>}
          </div>
        </section>
      </div>
    </div>
  );
}
