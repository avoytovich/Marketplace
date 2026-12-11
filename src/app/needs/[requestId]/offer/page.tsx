'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useAuth } from '@/contexts/AuthContext';
import {
  formatNeedBudget,
  formatNeededBy,
  needConditionLabels,
  needDeliveryLabels,
} from '@/lib/requests/need-display';
import type { NeedCondition, NeedDeliveryMethod } from '@/lib/requests/need-schema';

const offerSchema = z.object({
  price: z.coerce.number().positive('Enter a price greater than zero.'),
  delivery_days: z.coerce.number().int().positive('Enter whole calendar days.'),
  estimated_time: z.string().trim().min(1, 'Add an estimated delivery time.'),
  message: z.string().trim().min(10, 'Explain your offer in at least 10 characters.'),
  accept_payment_terms: z.literal(true, {
    errorMap: () => ({ message: 'Accept the per-deal payment terms to continue.' }),
  }),
  portfolio_url: z.preprocess(
    (value) => (typeof value === 'string' && !value.trim() ? undefined : value),
    z.string().url('Enter a valid URL.').optional()
  ),
});

type OfferFormInput = z.input<typeof offerSchema>;
type OfferFormData = z.output<typeof offerSchema>;

interface Need {
  request_id: number;
  user_id: number;
  title: string;
  category: string;
  description: string;
  budget_min: number | null;
  budget_max: number | null;
  location: string | null;
  reference_url: string | null;
  quantity: number | null;
  condition: NeedCondition | null;
  delivery_method: NeedDeliveryMethod | null;
  needed_by: string | null;
  status: string;
}

const inputClass =
  'mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-slate-900 placeholder:text-slate-600 outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700';

export default function MakeOfferPage() {
  const { requestId } = useParams<{ requestId: string }>();
  const router = useRouter();
  const { user, token, isLoading } = useAuth();
  const [need, setNeed] = useState<Need | null>(null);
  const [pageError, setPageError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<OfferFormInput, unknown, OfferFormData>({
    resolver: zodResolver(offerSchema),
  });

  useEffect(() => {
    fetch(`/api/requests/${requestId}`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'Need not found.');
        return data;
      })
      .then(setNeed)
      .catch((error: unknown) => setPageError(error instanceof Error ? error.message : 'Could not load this need.'));
  }, [requestId]);

  const onSubmit = async (data: OfferFormData) => {
    setSubmitting(true);
    setPageError('');
    try {
      const response = await fetch('/api/proposals', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ ...data, request_id: requestId }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not submit this offer.');
      router.push('/activity');
    } catch (error) {
      setPageError(error instanceof Error ? error.message : 'Could not submit this offer.');
    } finally {
      setSubmitting(false);
    }
  };

  if (isLoading || (!need && !pageError)) {
    return <p className="mx-auto max-w-3xl px-5 py-16 text-slate-900">Loading…</p>;
  }
  if (!user) {
    return <div className="mx-auto max-w-3xl px-5 py-16"><Link href="/signin" className="font-semibold text-blue-700">Sign in to make an offer</Link></div>;
  }
  if (pageError && !need) {
    return <div role="alert" className="mx-auto max-w-3xl px-5 py-16 text-red-800">{pageError}</div>;
  }
  if (!need) return null;
  if (need.user_id === user.id) {
    return <div className="mx-auto max-w-3xl px-5 py-16">You cannot make an offer on your own need. <Link className="font-semibold text-blue-700" href={`/needs/${requestId}/offers`}>Review your offers</Link></div>;
  }
  if (need.status !== 'open') {
    return <div className="mx-auto max-w-3xl px-5 py-16">This need is no longer open to offers. <Link className="font-semibold text-blue-700" href={`/needs/${requestId}`}>View need</Link></div>;
  }

  return (
    <div className="mx-auto max-w-3xl px-5 py-10">
      <Link href={`/needs/${requestId}`} className="text-sm font-semibold text-blue-700 hover:underline">← Back to need</Link>
      <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
        <p className="font-semibold text-blue-700">Respond to a need</p>
        <h1 className="mt-2 text-3xl font-bold">Make an offer</h1>
        <div className="my-6 rounded-xl bg-slate-50 p-5">
          <p className="text-sm font-medium text-slate-900">{need.category}</p>
          <h2 className="mt-1 text-lg font-semibold">{need.title}</h2>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-900">{need.description}</p>
          <dl className="mt-4 grid gap-2 text-sm text-slate-800 sm:grid-cols-2">
            <div>
              <dt className="font-semibold">Budget</dt>
              <dd>{formatNeedBudget(need.budget_min, need.budget_max, 'Not specified')}</dd>
            </div>
            {need.location && <div><dt className="font-semibold">City or region</dt><dd>{need.location}</dd></div>}
            {need.quantity != null && <div><dt className="font-semibold">Quantity</dt><dd>{need.quantity}</dd></div>}
            {need.condition && <div><dt className="font-semibold">Condition</dt><dd>{needConditionLabels[need.condition]}</dd></div>}
            {need.delivery_method && <div><dt className="font-semibold">Delivery or fulfillment</dt><dd>{needDeliveryLabels[need.delivery_method]}</dd></div>}
            {need.needed_by && <div><dt className="font-semibold">Needed by</dt><dd>{formatNeededBy(need.needed_by)} (Warsaw time)</dd></div>}
          </dl>
          {need.reference_url && (
            <a
              href={need.reference_url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex font-semibold text-blue-800 underline"
            >
              View photo or reference link
            </a>
          )}
        </div>
        <p className="mb-6 text-sm leading-6 text-slate-900">Explain how your price, timing, and approach meet the requester’s requirements. The requester chooses the offer that works best for them.</p>
        {pageError && <p role="alert" className="mb-5 rounded-xl bg-red-50 p-4 text-sm text-red-800">{pageError}</p>}
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          <div>
            <label htmlFor="price" className="font-medium">Your price</label>
            <input id="price" type="number" min="0.01" step="0.01" {...register('price')} className={inputClass} placeholder="PLN" />
            {errors.price && <p className="mt-1 text-sm text-red-700">{errors.price.message}</p>}
          </div>
            <div>
              <label htmlFor="delivery_days" className="font-medium">Delivery period (calendar days)</label>
              <input id="delivery_days" type="number" min="1" step="1" {...register('delivery_days')} className={inputClass} placeholder="e.g. 5" />
              {errors.delivery_days && <p className="mt-1 text-sm text-red-700">{errors.delivery_days.message}</p>}
            </div>
          <div>
            <label htmlFor="estimated_time" className="font-medium">Estimated delivery time</label>
            <input id="estimated_time" {...register('estimated_time')} className={inputClass} placeholder="e.g. 5 business days" />
            {errors.estimated_time && <p className="mt-1 text-sm text-red-700">{errors.estimated_time.message}</p>}
          </div>
          <div>
            <label htmlFor="message" className="font-medium">Your approach and terms</label>
            <textarea id="message" rows={5} {...register('message')} className={inputClass} placeholder="How will you meet the requirements? Include anything the requester should consider." />
            {errors.message && <p className="mt-1 text-sm text-red-700">{errors.message.message}</p>}
          </div>
          <div>
            <label htmlFor="portfolio_url" className="font-medium">Portfolio link <span className="font-normal text-slate-900">(optional)</span></label>
            <input id="portfolio_url" type="url" {...register('portfolio_url')} className={inputClass} placeholder="https://" />
            {errors.portfolio_url && <p className="mt-1 text-sm text-red-700">{errors.portfolio_url.message}</p>}
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <label className="flex items-start gap-3 text-sm leading-6 text-slate-900">
              <input
                type="checkbox"
                {...register('accept_payment_terms')}
                className="mt-1"
              />
              <span>
                I accept the per-deal payment terms: the requester pays the
                offer price plus a 10% platform commission; my payout is the
                offer price after delivery is accepted or the review period
                ends, and refunds and disputes follow the platform rules.
              </span>
            </label>
            {errors.accept_payment_terms && <p className="mt-1 text-sm text-red-700">{errors.accept_payment_terms.message}</p>}
          </div>
          <button type="submit" disabled={submitting} className="w-full rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white hover:bg-green-800 disabled:opacity-60">
            {submitting ? 'Sending offer…' : 'Send offer'}
          </button>
        </form>
      </div>
    </div>
  );
}
