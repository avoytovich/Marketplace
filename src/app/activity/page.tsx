'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { formatPln, parsePlnToGrosz } from '@/lib/payments/pricing';
import {
  getDealNextStep,
  isActiveDealStatus,
  isActiveNeedStatus,
  isActiveOffer,
  splitActivity,
} from '@/lib/activity/groups';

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
  price: number | string;
  estimated_time: string;
  status: string;
  created_at: string;
}

interface DealActivity {
  transaction_id: number;
  requester_id: number;
  provider_id: number;
  request_id: number;
  request_title: string;
  funding_status: string;
  work_status: string;
  dispute_status?: string | null;
  opener_user_id?: number | null;
  respondent_user_id?: number | null;
  delivery_deadline_at: string | null;
  review_deadline_at: string | null;
  created_at: string;
}

function dealStatusLabel(status: string) {
  if (status === 'paid_out') return 'Completed';
  if (status === 'refunded') return 'Refunded';
  return status.replace(/_/g, ' ');
}

function formatOfferPrice(price: number | string) {
  const grosz = parsePlnToGrosz(price);
  return grosz === null ? 'Invalid amount' : formatPln(grosz);
}

function needStatusLabel(status: string) {
  if (status === 'in_progress') return 'Offer selected';
  if (status === 'done') return 'Completed';
  return status.replace(/_/g, ' ');
}

function offerStatusLabel(offer: OfferActivity) {
  if (offer.status === 'accepted' && offer.request_status === 'done') {
    return 'Completed';
  }
  if (offer.request_status === 'expired') return 'Expired';
  if (offer.request_status === 'cancelled') return 'Cancelled';
  return offer.status.replace(/_/g, ' ');
}

function NeedCard({ need }: { need: NeedActivity }) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap justify-between gap-2">
        <Link
          href={`/needs/${need.request_id}`}
          className="font-semibold text-blue-800 hover:underline"
        >
          {need.title}
        </Link>
        <span className="text-sm capitalize text-slate-600">
          {needStatusLabel(need.status)}
        </span>
      </div>
      <p className="mt-2 text-sm text-slate-800">
        {need.offer_count} {need.offer_count === 1 ? 'offer' : 'offers'} ·
        {' '}Posted {new Date(need.created_at).toLocaleDateString()}
      </p>
      <Link
        href={`/needs/${need.request_id}/offers`}
        className="mt-3 inline-block text-sm font-semibold text-blue-700 hover:underline"
      >
        {need.status === 'open' ? 'Review offers' : 'View need activity'}
      </Link>
    </article>
  );
}

function OfferCard({ offer }: { offer: OfferActivity }) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap justify-between gap-2">
        <Link
          href={`/needs/${offer.request_id}`}
          className="font-semibold text-blue-800 hover:underline"
        >
          {offer.request_title}
        </Link>
        <span className="text-sm capitalize text-slate-600">
          {offerStatusLabel(offer)}
        </span>
      </div>
      <p className="mt-2 text-sm text-slate-800">
        {formatOfferPrice(offer.price)} · {offer.estimated_time} · Requester:{' '}
        {offer.requester_name}
      </p>
      {offer.status === 'accepted' && (
        <Link
          href={`/needs/${offer.request_id}/offers`}
          className="mt-3 inline-block text-sm font-semibold text-blue-700 hover:underline"
        >
          {offer.request_status === 'done'
            ? 'View completed deal'
            : 'Open deal progress'}
        </Link>
      )}
      {offer.status === 'pending' && offer.request_status === 'open' && (
        <p className="mt-3 text-sm text-slate-800">
          Waiting for the requester to choose an offer.
        </p>
      )}
      {offer.status === 'pending' && offer.request_status !== 'open' && (
        <p className="mt-3 text-sm text-slate-800">
          {offer.request_status === 'expired'
            ? 'This need passed its needed-by date; the offer can no longer be selected.'
            : 'This need is no longer open to offers.'}
        </p>
      )}
    </article>
  );
}

function DealCard({
  deal,
  userId,
  archived = false,
}: {
  deal: DealActivity;
  userId: number;
  archived?: boolean;
}) {
  const isRequester = deal.requester_id === userId;
  const deadline =
    deal.funding_status === 'delivered'
      ? deal.review_deadline_at
      : deal.delivery_deadline_at;
  const deadlineLabel =
    deal.funding_status === 'delivered'
      ? 'Review deadline'
      : 'Delivery deadline';
  const nextStep = getDealNextStep(deal, userId);

  return (
    <article className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-800">
            You are the {isRequester ? 'requester' : 'provider'}
          </p>
          <h3 className="mt-1 text-lg font-semibold">{deal.request_title}</h3>
        </div>
        <span className="rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold capitalize text-blue-800">
          {dealStatusLabel(deal.funding_status)}
        </span>
      </div>
      {archived ? (
        <p className="mt-3 text-slate-800">
          {deal.funding_status === 'paid_out'
            ? 'Provider payout completed; this deal is finished.'
            : 'The deal was refunded and is closed.'}
        </p>
      ) : (
        <div className="mt-3 rounded-xl bg-blue-50 p-4">
          <p className="font-semibold text-blue-900">{nextStep.title}</p>
          <p className="mt-1 text-slate-900">{nextStep.message}</p>
        </div>
      )}
      {!archived && deadline && (
        <p className="mt-2 text-sm text-slate-800">
          {deadlineLabel}: {new Date(deadline).toLocaleString()}
        </p>
      )}
      <Link
        href={`/needs/${deal.request_id}/offers`}
        className="mt-4 inline-flex rounded-xl bg-blue-700 px-4 py-2.5 font-semibold text-white hover:bg-blue-800"
      >
        {archived
          ? 'View deal history'
          : nextStep.title === 'Your action'
            ? 'Open deal to take action'
            : 'View deal status'}
      </Link>
    </article>
  );
}

export default function ActivityPage() {
  const { user, isLoading } = useAuth();
  const [needs, setNeeds] = useState<NeedActivity[]>([]);
  const [offers, setOffers] = useState<OfferActivity[]>([]);
  const [deals, setDeals] = useState<DealActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dealError, setDealError] = useState('');

  useEffect(() => {
    if (!user) {
      if (!isLoading) setLoading(false);
      return;
    }

    void (async () => {
      try {
        const [ownNeeds, ownOffers] = await Promise.all([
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
        ]);
        setNeeds(ownNeeds);
        setOffers(ownOffers);

        try {
          const response = await fetch('/api/transactions');
          const data = await response.json();
          if (!response.ok) {
            throw new Error(data.message || 'Could not load your deals.');
          }
          setDeals(
            data.filter(
              (deal: DealActivity) => deal.funding_status !== 'legacy'
            )
          );
        } catch (loadError) {
          setDealError(
            loadError instanceof Error
              ? loadError.message
              : 'Could not load your deals.'
          );
        }
      } catch (loadError) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'Could not load your activity.'
        );
      } finally {
        setLoading(false);
      }
    })();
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

  const { active: activeDeals, history: dealHistory } = splitActivity(
    deals,
    (deal) => isActiveDealStatus(deal.funding_status)
  );
  const { active: activeNeeds, history: needHistory } = splitActivity(
    needs,
    (need) => isActiveNeedStatus(need.status)
  );
  const { active: activeOffers, history: offerHistory } = splitActivity(
    offers,
    isActiveOffer
  );

  return (
    <div className="mx-auto max-w-6xl px-5 py-12">
      <p className="font-semibold text-blue-700">Your marketplace activity</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
        Your deals, needs, and offers
      </h1>
      <p className="mt-3 text-slate-900">
        Current work is shown first. Completed, cancelled, and expired activity
        is grouped in collapsible history sections.
      </p>
      {error && <p role="alert" className="mt-6 rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}

      <section className="mt-9">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">
              Active deals ({activeDeals.length})
            </h2>
            <p className="mt-1 text-sm text-slate-900">
              Current work and the next step for each participant.
            </p>
          </div>
        </div>
        {dealError && (
          <p role="alert" className="mt-4 rounded-xl bg-red-50 p-4 text-red-800">
            {dealError}
          </p>
        )}
        {!dealError &&
          (activeDeals.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-slate-800">
              No active deals yet. When an offer is funded, you can return to it
              here.
            </div>
          ) : (
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {activeDeals.map((deal) => (
                <DealCard
                  key={deal.transaction_id}
                  deal={deal}
                  userId={user.id}
                />
              ))}
            </div>
          ))}
        {!dealError && dealHistory.length > 0 && (
          <details className="mt-4 rounded-2xl border border-slate-200 bg-white p-5">
            <summary className="cursor-pointer font-semibold text-slate-900">
              Completed and refunded deals ({dealHistory.length})
            </summary>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {dealHistory.map((deal) => (
                <DealCard
                  key={deal.transaction_id}
                  deal={deal}
                  userId={user.id}
                  archived
                />
              ))}
            </div>
          </details>
        )}
      </section>

      <div className="mt-9 grid gap-8 lg:grid-cols-2">
        <section>
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-semibold">
              Open and active needs ({activeNeeds.length})
            </h2>
            <Link href="/needs/new" className="text-sm font-semibold text-blue-700 hover:underline">Post a need</Link>
          </div>
          {activeNeeds.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-slate-800">
              {needs.length === 0
                ? 'You have not posted a need yet.'
                : 'No open or in-progress needs.'}
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {activeNeeds.map((need) => (
                <NeedCard key={need.request_id} need={need} />
              ))}
            </div>
          )}
          {needHistory.length > 0 && (
            <details className="mt-4 rounded-2xl border border-slate-200 bg-white p-5">
              <summary className="cursor-pointer font-semibold text-slate-900">
                Completed, cancelled, and expired needs ({needHistory.length})
              </summary>
              <div className="mt-4 space-y-3">
                {needHistory.map((need) => (
                  <NeedCard key={need.request_id} need={need} />
                ))}
              </div>
            </details>
          )}
        </section>

        <section>
          <h2 className="text-xl font-semibold">
            Active offers ({activeOffers.length})
          </h2>
          {activeOffers.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-slate-800">
              {offers.length === 0 ? (
                <>
                  You have not made an offer yet.{' '}
                  <Link href="/needs" className="font-semibold text-blue-700 hover:underline">
                    Browse open needs
                  </Link>
                  .
                </>
              ) : (
                'No pending offers or active provider deals.'
              )}
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {activeOffers.map((offer) => (
                <OfferCard key={offer.proposal_id} offer={offer} />
              ))}
            </div>
          )}
          {offerHistory.length > 0 && (
            <details className="mt-4 rounded-2xl border border-slate-200 bg-white p-5">
              <summary className="cursor-pointer font-semibold text-slate-900">
                Completed and closed offers ({offerHistory.length})
              </summary>
              <div className="mt-4 space-y-3">
                {offerHistory.map((offer) => (
                  <OfferCard key={offer.proposal_id} offer={offer} />
                ))}
              </div>
            </details>
          )}
        </section>
      </div>
    </div>
  );
}
