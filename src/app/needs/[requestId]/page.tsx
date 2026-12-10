'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';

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
  status: 'open' | 'in_progress' | 'done' | 'cancelled';
  created_at: string;
  offer_count: number;
}

export default function NeedDetailPage() {
  const { requestId } = useParams<{ requestId: string }>();
  const [need, setNeed] = useState<Need | null>(null);
  const [error, setError] = useState('');
  const { user, isLoading } = useAuth();

  useEffect(() => {
    fetch(`/api/requests/${requestId}`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'Need not found.');
        return data;
      })
      .then(setNeed)
      .catch((loadError: unknown) => {
        setError(loadError instanceof Error ? loadError.message : 'Could not load this need.');
      });
  }, [requestId]);

  if (error) {
    return <div role="alert" className="mx-auto max-w-3xl px-5 py-16 text-center text-red-800">{error}</div>;
  }
  if (!need) {
    return <p className="mx-auto max-w-3xl px-5 py-16 text-slate-900">Loading need…</p>;
  }

  const isRequester = user?.id === need.user_id;
  const budget =
    need.budget_min != null && need.budget_max != null
      ? `$${need.budget_min}–$${need.budget_max}`
      : need.budget_min != null
        ? `From $${need.budget_min}`
        : need.budget_max != null
          ? `Up to $${need.budget_max}`
          : 'No budget specified';

  return (
    <div className="mx-auto max-w-4xl px-5 py-10">
      <Link href="/needs" className="text-sm font-semibold text-blue-700 hover:underline">← Browse needs</Link>
      <article className="mt-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold text-blue-800">{need.category}</span>
          <span className={`rounded-full px-3 py-1 text-sm font-semibold ${need.status === 'open' ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>
            {need.status === 'in_progress' ? 'Offer selected' : need.status === 'done' ? 'Completed' : need.status}
          </span>
        </div>
        <h1 className="mt-5 text-3xl font-bold tracking-tight sm:text-4xl">{need.title}</h1>
        <p className="mt-3 text-slate-900">Posted by {need.username} · {new Date(need.created_at).toLocaleDateString()}</p>
        <div className="mt-7 grid gap-4 rounded-xl bg-slate-50 p-5 sm:grid-cols-2">
          <div><p className="text-sm font-medium text-slate-900">Budget guide</p><p className="mt-1 font-semibold">{budget}</p></div>
          <div><p className="text-sm font-medium text-slate-900">Location</p><p className="mt-1 font-semibold">{need.location || 'Flexible'}</p></div>
        </div>
        <section className="mt-8">
          <h2 className="text-lg font-semibold">Requirements</h2>
          <p className="mt-3 whitespace-pre-wrap leading-7 text-slate-900">{need.description}</p>
        </section>
        <div className="mt-8 flex flex-col gap-3 border-t border-slate-200 pt-6 sm:flex-row">
          {isRequester ? (
            <Link href={`/needs/${need.request_id}/offers`} className="rounded-xl bg-blue-700 px-5 py-3 text-center font-semibold text-white hover:bg-green-800">
              Review {need.offer_count} {need.offer_count === 1 ? 'offer' : 'offers'}
            </Link>
          ) : need.status === 'open' && user ? (
            <Link href={`/needs/${need.request_id}/offer`} className="rounded-xl bg-blue-700 px-5 py-3 text-center font-semibold text-white hover:bg-green-800">
              Make an offer
            </Link>
          ) : need.status !== 'open' && user ? (
            <Link href={`/needs/${need.request_id}/offers`} className="rounded-xl border border-blue-200 px-5 py-3 text-center font-semibold text-blue-800 hover:bg-blue-50">
              View offer activity
            </Link>
          ) : !isLoading ? (
            <Link href="/signin" className="rounded-xl bg-blue-700 px-5 py-3 text-center font-semibold text-white hover:bg-green-800">
              Sign in to make an offer
            </Link>
          ) : null}
          <p className="self-center text-sm text-slate-900">
            The requester compares offers and chooses what best meets their needs.
          </p>
        </div>
      </article>
    </div>
  );
}
