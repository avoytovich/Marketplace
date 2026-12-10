'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';

interface NeedActivity {
  request_id: number;
  title: string;
  status: string;
  offer_count: number;
  created_at: string;
}

interface OfferActivity {
  proposal_id: number;
  request_id: number;
  request_title: string;
  request_status: string;
  requester_name: string;
  price: number;
  estimated_time: string;
  status: string;
  created_at: string;
}

export default function ActivityPage() {
  const { user, isLoading } = useAuth();
  const [needs, setNeeds] = useState<NeedActivity[]>([]);
  const [offers, setOffers] = useState<OfferActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) {
      if (!isLoading) setLoading(false);
      return;
    }

    Promise.all([
      fetch('/api/requests?mine=1').then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'Could not load your needs.');
        return data;
      }),
      fetch('/api/proposals?mine=1').then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'Could not load your offers.');
        return data;
      }),
    ])
      .then(([ownNeeds, ownOffers]) => {
        setNeeds(ownNeeds);
        setOffers(ownOffers);
      })
      .catch((loadError: unknown) => setError(loadError instanceof Error ? loadError.message : 'Could not load your activity.'))
      .finally(() => setLoading(false));
  }, [isLoading, user]);

  if (isLoading || loading) {
    return <p className="mx-auto max-w-6xl px-5 py-16 text-slate-900">Loading your activity…</p>;
  }
  if (!user) {
    return (
      <div className="mx-auto max-w-6xl px-5 py-16">
        <h1 className="text-3xl font-bold">Your activity</h1>
        <p className="mt-3 text-slate-900">Sign in to see needs you have posted and offers you have made.</p>
        <Link href="/signin" className="mt-5 inline-block rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white">Sign in</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-5 py-12">
      <p className="font-semibold text-blue-700">Your marketplace activity</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Your needs and offers</h1>
      <p className="mt-3 text-slate-900">You can ask for help on one need and offer your skills on another.</p>
      {error && <p role="alert" className="mt-6 rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}

      <div className="mt-9 grid gap-8 lg:grid-cols-2">
        <section>
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-semibold">Needs you posted</h2>
            <Link href="/needs/new" className="text-sm font-semibold text-blue-700 hover:underline">Post a need</Link>
          </div>
          {needs.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-slate-900">You have not posted a need yet.</div>
          ) : (
            <div className="mt-4 space-y-3">
              {needs.map((need) => (
                <article key={need.request_id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap justify-between gap-2">
                    <Link href={`/needs/${need.request_id}`} className="font-semibold text-blue-800 hover:underline">{need.title}</Link>
                    <span className="text-sm capitalize text-slate-500">{need.status === 'in_progress' ? 'Offer selected' : need.status}</span>
                  </div>
                  <p className="mt-2 text-sm text-slate-900">{need.offer_count} {need.offer_count === 1 ? 'offer' : 'offers'} · Posted {new Date(need.created_at).toLocaleDateString()}</p>
                  <Link href={`/needs/${need.request_id}/offers`} className="mt-3 inline-block text-sm font-semibold text-blue-700 hover:underline">
                    {need.status === 'open' ? 'Review offers' : 'View progress'}
                  </Link>
                </article>
              ))}
            </div>
          )}
        </section>

        <section>
          <h2 className="text-xl font-semibold">Offers you made</h2>
          {offers.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-slate-900">You have not made an offer yet. <Link href="/needs" className="font-semibold text-blue-700 hover:underline">Browse open needs</Link>.</div>
          ) : (
            <div className="mt-4 space-y-3">
              {offers.map((offer) => (
                <article key={offer.proposal_id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap justify-between gap-2">
                    <Link href={`/needs/${offer.request_id}`} className="font-semibold text-blue-800 hover:underline">{offer.request_title}</Link>
                    <span className="text-sm capitalize text-slate-500">{offer.status}</span>
                  </div>
                  <p className="mt-2 text-sm text-slate-900">${offer.price} · {offer.estimated_time} · Requester: {offer.requester_name}</p>
                  {(offer.status === 'accepted' || offer.status === 'rejected') && (
                    <Link href={`/needs/${offer.request_id}/offers`} className="mt-3 inline-block text-sm font-semibold text-blue-700 hover:underline">
                      {offer.status === 'accepted' ? 'Open conversation and progress' : 'View offer'}
                    </Link>
                  )}
                  {offer.status === 'pending' && offer.request_status === 'open' && <p className="mt-3 text-sm text-slate-900">Waiting for the requester to choose an offer.</p>}
                  {offer.status === 'pending' && offer.request_status !== 'open' && <p className="mt-3 text-sm text-slate-900">This need is no longer open to offers.</p>}
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
