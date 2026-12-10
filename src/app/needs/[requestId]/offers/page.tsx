'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';

interface Need {
  request_id: number;
  user_id: number;
  username: string;
  title: string;
  status: 'open' | 'in_progress' | 'done' | 'cancelled';
}

interface Offer {
  proposal_id: number;
  request_id: number;
  seller_id: number;
  provider_name?: string;
  price: number;
  estimated_time: string;
  message: string;
  portfolio_url: string | null;
  status: 'pending' | 'accepted' | 'rejected';
  created_at: string;
}

interface PaymentRecord {
  transaction_id: number;
  requester_id: number;
  provider_id: number;
  amount: number;
  payment_status: 'pending' | 'completed' | 'failed';
}

interface ThreadMessage {
  message_id: number;
  sender_id: number;
  sender_name: string;
  message: string;
  created_at: string;
}

interface Review {
  review_id: number;
  rating: number;
  comment: string | null;
  provider_name: string;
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
  const [payment, setPayment] = useState<PaymentRecord | null>(null);
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [review, setReview] = useState<Review | null>(null);
  const [comment, setComment] = useState('');
  const [rating, setRating] = useState(5);
  const [messageText, setMessageText] = useState('');
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadPage = useCallback(async () => {
    if (!user) return;
    setError('');
    try {
      const [needData, offerData] = await Promise.all([
        fetchJson(`/api/requests/${requestId}`),
        fetchJson(`/api/proposals?request_id=${requestId}`),
      ]);
      setNeed(needData);
      setOffers(offerData);
      const selectedOffer: Offer | undefined = offerData.find(
        (offer: Offer) => offer.status === 'accepted'
      );
      if (!selectedOffer) {
        setPayment(null);
        setMessages([]);
        setReview(null);
        return;
      }

      const [payments, threadMessages, reviews] = await Promise.all([
        fetchJson(`/api/transactions?proposal_id=${selectedOffer.proposal_id}`),
        fetchJson(`/api/messages?proposal_id=${selectedOffer.proposal_id}`),
        fetchJson(`/api/reviews?proposal_id=${selectedOffer.proposal_id}`),
      ]);
      setPayment(payments[0] || null);
      setMessages(threadMessages);
      setReview(reviews[0] || null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load offers.');
    } finally {
      setLoading(false);
    }
  }, [requestId, user]);

  useEffect(() => {
    if (user) void loadPage();
    else if (!isLoading) setLoading(false);
  }, [isLoading, loadPage, user]);

  const updateOffer = async (offer: Offer, status: 'accepted' | 'rejected') => {
    if (status === 'accepted' && !window.confirm('Accept this offer? Other pending offers will be rejected and this need will close to new offers.')) {
      return;
    }
    setWorking(true);
    setError('');
    setSuccess('');
    try {
      await fetchJson(`/api/proposals/${offer.proposal_id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      setSuccess(status === 'accepted' ? 'Offer accepted. Other offers have been closed.' : 'Offer declined.');
      await loadPage();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Could not update this offer.');
    } finally {
      setWorking(false);
    }
  };

  const confirmPayment = async () => {
    if (!payment) return;
    setWorking(true);
    setError('');
    setSuccess('');
    try {
      await fetchJson(`/api/transactions/${payment.transaction_id}`, { method: 'PATCH' });
      setSuccess('Payment receipt confirmed.');
      await loadPage();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Could not confirm payment.');
    } finally {
      setWorking(false);
    }
  };

  const markComplete = async () => {
    setWorking(true);
    setError('');
    setSuccess('');
    try {
      await fetchJson(`/api/requests/${requestId}`, { method: 'PATCH' });
      setSuccess('Need marked complete. You can now review the provider.');
      await loadPage();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Could not complete this need.');
    } finally {
      setWorking(false);
    }
  };

  const sendMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!acceptedOffer || !messageText.trim()) return;
    setWorking(true);
    setError('');
    try {
      await fetchJson('/api/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proposal_id: acceptedOffer.proposal_id, message: messageText }),
      });
      setMessageText('');
      await loadPage();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Could not send this message.');
    } finally {
      setWorking(false);
    }
  };

  const submitReview = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!acceptedOffer) return;
    setWorking(true);
    setError('');
    setSuccess('');
    try {
      await fetchJson('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proposal_id: acceptedOffer.proposal_id, rating, comment }),
      });
      setSuccess('Your review has been submitted.');
      await loadPage();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Could not submit your review.');
    } finally {
      setWorking(false);
    }
  };

  if (isLoading || loading) {
    return <p className="mx-auto max-w-5xl px-5 py-16 text-slate-900">Loading offer activity…</p>;
  }
  if (!user) {
    return (
      <div className="mx-auto max-w-5xl px-5 py-16">
        <p>Sign in to view offer activity.</p>
        <Link href="/signin" className="mt-3 inline-block font-semibold text-blue-700">Sign in</Link>
      </div>
    );
  }
  if (error && !need) {
    return <div role="alert" className="mx-auto max-w-5xl px-5 py-16 text-red-800">{error}</div>;
  }
  if (!need) return null;

  const isRequester = user.id === need.user_id;
  const acceptedOffer = offers.find((offer) => offer.status === 'accepted');

  return (
    <div className="mx-auto max-w-5xl px-5 py-10">
      <Link href={`/needs/${requestId}`} className="text-sm font-semibold text-blue-700 hover:underline">← Back to need</Link>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-semibold text-blue-700">{isRequester ? 'Your need' : 'Offer activity'}</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">{need.title}</h1>
        </div>
        <span className="rounded-full bg-slate-100 px-4 py-2 text-sm font-semibold capitalize text-slate-700">
          {need.status === 'in_progress' ? 'Offer selected' : need.status}
        </span>
      </div>

      {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}
      {success && <p role="status" className="mt-5 rounded-xl bg-emerald-50 p-4 text-emerald-800">{success}</p>}

      {!acceptedOffer && (
        <section className="mt-8">
          <div className="mb-5">
            <h2 className="text-xl font-semibold">{isRequester ? 'Offers received' : 'Your offers'}</h2>
            <p className="mt-1 text-slate-900">
              {isRequester ? 'Compare the terms and decide which offer best meets your requirements.' : 'The requester will choose the offer that best fits their requirements.'}
            </p>
          </div>
          {offers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-slate-900">
              {isRequester ? 'No offers yet. You will see them here when people respond.' : 'You have not made an offer on this need.'}
            </div>
          ) : (
            <div className="space-y-4">
              {offers.map((offer) => (
                <article key={offer.proposal_id} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <p className="font-semibold">{isRequester ? `Offer from ${offer.provider_name || 'provider'}` : 'Your offer'}</p>
                      <p className="mt-1 text-sm text-slate-900">Sent {new Date(offer.created_at).toLocaleDateString()}</p>
                    </div>
                    <span className={`rounded-full px-3 py-1 text-sm font-semibold capitalize ${offer.status === 'pending' ? 'bg-amber-50 text-amber-800' : 'bg-red-50 text-red-800'}`}>
                      {offer.status}
                    </span>
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <p><span className="font-medium">Price:</span> ${offer.price}</p>
                    <p><span className="font-medium">Estimated time:</span> {offer.estimated_time}</p>
                  </div>
                  <p className="mt-4 whitespace-pre-wrap leading-6 text-slate-900">{offer.message}</p>
                  {offer.portfolio_url && <a href={offer.portfolio_url} target="_blank" rel="noreferrer" className="mt-3 inline-block font-medium text-blue-700 hover:underline">View portfolio</a>}
                  {isRequester && offer.status === 'pending' && need.status === 'open' && (
                    <div className="mt-5 flex flex-wrap gap-3 border-t border-slate-100 pt-4">
                      <button disabled={working} onClick={() => updateOffer(offer, 'accepted')} className="rounded-xl bg-blue-700 px-5 py-2.5 font-semibold text-white hover:bg-green-800 disabled:opacity-60">Choose this offer</button>
                      <button disabled={working} onClick={() => updateOffer(offer, 'rejected')} className="rounded-xl border border-slate-300 px-5 py-2.5 font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-60">Decline</button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {acceptedOffer && (
        <>
          <section className="mt-8 rounded-2xl border border-blue-100 bg-blue-50 p-6">
            <p className="text-sm font-semibold uppercase tracking-wide text-blue-800">Selected offer</p>
            <h2 className="mt-2 text-xl font-bold">{isRequester ? `From ${acceptedOffer.provider_name || 'your provider'}` : 'Your offer was selected'}</h2>
            <p className="mt-2 text-slate-900">${acceptedOffer.price} · {acceptedOffer.estimated_time}</p>
            <p className="mt-3 whitespace-pre-wrap text-slate-900">{acceptedOffer.message}</p>
          </section>

          <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold">Payment</h2>
                <p className="mt-1 text-slate-900">Pay the provider outside BuySellHub. The provider confirms when they have received payment.</p>
              </div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold capitalize">{payment?.payment_status || 'pending'}</span>
            </div>
            {payment?.payment_status === 'pending' && user.id === payment.provider_id && (
              <button disabled={working} onClick={confirmPayment} className="mt-5 rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white hover:bg-green-800 disabled:opacity-60">Confirm payment received</button>
            )}
            {payment?.payment_status === 'pending' && user.id === payment.requester_id && (
              <p className="mt-4 rounded-xl bg-amber-50 p-4 text-amber-900">Once you have paid your provider directly, wait for them to confirm receipt here.</p>
            )}
            {payment?.payment_status === 'completed' && <p className="mt-4 text-emerald-800">The provider confirmed they received payment.</p>}
          </section>

          <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-xl font-semibold">Conversation</h2>
            <p className="mt-1 text-slate-900">Messaging is available to the requester and selected provider.</p>
            <div className="mt-5 max-h-80 space-y-3 overflow-y-auto rounded-xl bg-slate-50 p-4">
              {messages.length === 0 ? <p className="text-sm text-slate-900">No messages yet. Use this thread to coordinate the work.</p> : messages.map((message) => (
                <div key={message.message_id} className="rounded-lg bg-white p-3 shadow-sm">
                  <div className="flex justify-between gap-4 text-xs text-slate-900">
                    <span className="font-semibold text-slate-900">{message.sender_id === user.id ? 'You' : message.sender_name}</span>
                    <time>{new Date(message.created_at).toLocaleString()}</time>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6">{message.message}</p>
                </div>
              ))}
            </div>
            <form onSubmit={sendMessage} className="mt-4 flex flex-col gap-3 sm:flex-row">
              <label htmlFor="message" className="sr-only">Write a message</label>
              <input id="message" value={messageText} onChange={(event) => setMessageText(event.target.value)} className="min-w-0 flex-1 rounded-xl border border-slate-300 px-4 py-3" placeholder="Write a message…" maxLength={4000} />
              <button disabled={working || !messageText.trim()} className="rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white hover:bg-green-800 disabled:opacity-60">Send</button>
            </form>
          </section>

          <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-xl font-semibold">Work completion</h2>
            {need.status === 'done' ? (
              <p className="mt-2 text-emerald-800">The requester marked this need complete.</p>
            ) : isRequester && payment?.payment_status === 'completed' ? (
              <>
                <p className="mt-2 text-slate-900">When the agreed work is complete, confirm it here.</p>
                <button disabled={working} onClick={markComplete} className="mt-4 rounded-xl bg-emerald-700 px-5 py-3 font-semibold text-white hover:bg-green-800 disabled:opacity-60">Mark work complete</button>
              </>
            ) : (
              <p className="mt-2 text-slate-900">The requester can mark the work complete after the provider confirms payment was received.</p>
            )}
          </section>

          {isRequester && need.status === 'done' && !review && (
            <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-xl font-semibold">Review your provider</h2>
              <form onSubmit={submitReview} className="mt-4 space-y-4">
                <div>
                  <label htmlFor="rating" className="font-medium">Rating</label>
                  <select id="rating" value={rating} onChange={(event) => setRating(Number(event.target.value))} className="mt-1 block rounded-xl border border-slate-300 px-4 py-3">
                    {[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value} / 5</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="review-comment" className="font-medium">Comment <span className="font-normal text-slate-900">(optional)</span></label>
                  <textarea id="review-comment" rows={3} value={comment} onChange={(event) => setComment(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-4 py-3" maxLength={2000} />
                </div>
                <button disabled={working} className="rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white hover:bg-green-800 disabled:opacity-60">Submit review</button>
              </form>
            </section>
          )}
          {review && (
            <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-xl font-semibold">Requester review</h2>
              <p className="mt-2 font-semibold">{review.rating} / 5</p>
              {review.comment && <p className="mt-2 whitespace-pre-wrap text-slate-900">{review.comment}</p>}
            </section>
          )}
        </>
      )}
    </div>
  );
}
