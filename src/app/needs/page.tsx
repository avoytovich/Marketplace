'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import {
  formatNeedBudget,
  formatNeededBy,
  needConditionLabels,
  needDeliveryLabels,
} from '@/lib/requests/need-display';
import type { NeedCondition, NeedDeliveryMethod } from '@/lib/requests/need-schema';

interface Need {
  request_id: number;
  user_id: number;
  username: string;
  title: string;
  category: string;
  budget_min: number | null;
  budget_max: number | null;
  description: string;
  location: string | null;
  reference_url: string | null;
  quantity: number | null;
  condition: NeedCondition | null;
  delivery_method: NeedDeliveryMethod | null;
  needed_by: string | null;
  status: string;
  created_at: string;
  offer_count: number;
}

export default function NeedsPage() {
  const [needs, setNeeds] = useState<Need[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { user } = useAuth();

  useEffect(() => {
    fetch('/api/requests')
      .then(async (response) => {
        if (!response.ok) throw new Error('Could not load open needs.');
        return response.json();
      })
      .then(setNeeds)
      .catch((loadError: unknown) => {
        setError(loadError instanceof Error ? loadError.message : 'Could not load open needs.');
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="mx-auto max-w-7xl px-5 py-12">
      <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div>
          <p className="font-semibold text-blue-700">Open to offers</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Needs people are looking to fulfill</h1>
          <p className="mt-3 max-w-2xl text-slate-900">
            Find a need you can help with. Make an offer that explains your terms and why they fit.
          </p>
          {user && (
            <Link
              href="/activity"
              className="mt-3 inline-flex font-semibold text-blue-700 hover:underline"
            >
              Looking for a deal you already joined? Open My deals.
            </Link>
          )}
        </div>
        <Link
          href={user ? '/needs/new' : '/signup'}
          className="inline-flex justify-center rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white hover:bg-green-800"
        >
          Post a need
        </Link>
      </div>

      {loading && <p className="py-12 text-slate-900">Loading needs…</p>}
      {error && <p role="alert" className="mt-8 rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}
      {!loading && !error && needs.length === 0 && (
        <div className="mt-10 rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <h2 className="text-xl font-semibold">No open needs yet</h2>
          <p className="mt-2 text-slate-900">Be the first to share what you are looking for.</p>
          <Link href={user ? '/needs/new' : '/signup'} className="mt-5 inline-block font-semibold text-blue-700 hover:underline">
            Post a need
          </Link>
        </div>
      )}
      {!loading && needs.length > 0 && (
        <div className="mt-9 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {needs.map((need) => (
            <article key={need.request_id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
              <div className="flex items-start justify-between gap-3">
                <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">{need.category}</span>
                <span className="text-sm text-slate-900">{need.offer_count} {need.offer_count === 1 ? 'offer' : 'offers'}</span>
              </div>
              <h2 className="mt-4 text-xl font-semibold">{need.title}</h2>
              <p className="mt-2 line-clamp-3 flex-1 leading-6 text-slate-900">{need.description}</p>
              <div className="mt-5 space-y-1 text-sm text-slate-900">
                <p><span className="font-medium">Budget:</span> {formatNeedBudget(need.budget_min, need.budget_max, 'Not set')}</p>
                {need.location && <p><span className="font-medium text-slate-900">Location:</span> {need.location}</p>}
                {need.delivery_method && (
                  <p><span className="font-medium">Fulfillment:</span> {needDeliveryLabels[need.delivery_method]}</p>
                )}
                {need.quantity != null && (
                  <p><span className="font-medium">Quantity:</span> {need.quantity}</p>
                )}
                {need.condition && (
                  <p><span className="font-medium">Condition:</span> {needConditionLabels[need.condition]}</p>
                )}
                {need.needed_by && (
                  <p><span className="font-medium">Needed by:</span> {formatNeededBy(need.needed_by)}</p>
                )}
                {need.reference_url && (
                  <a
                    href={need.reference_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block font-semibold text-blue-800 underline"
                  >
                    Open reference link
                  </a>
                )}
                <p>Posted by {need.username} · {new Date(need.created_at).toLocaleDateString()}</p>
              </div>
              <Link
                href={`/needs/${need.request_id}`}
                className="mt-6 rounded-xl border border-blue-200 px-4 py-2.5 text-center font-semibold text-blue-800 hover:bg-blue-50"
              >
                View need
              </Link>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
