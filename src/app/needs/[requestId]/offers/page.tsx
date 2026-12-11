'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useDispatch, useSelector } from 'react-redux';
import type { AppDispatch, RootState } from '@/lib/store';
import {
  calculateDealPrice,
  formatPln,
  parsePlnToGrosz,
} from '@/lib/payments/pricing';
import { getDealNextStep } from '@/lib/activity/groups';
import {
  checkoutCleared,
  checkoutOutcomeStarted,
  checkoutRestored,
  checkoutStarted,
  paymentTransactionLoaded,
  paymentWorkflowFailed,
  type PaymentRecord,
} from '@/lib/payments/payment-slice';

interface Need {
  request_id: number;
  user_id: number;
  username: string;
  title: string;
  status: 'open' | 'in_progress' | 'done' | 'cancelled' | 'expired';
}

interface Offer {
  proposal_id: number;
  request_id: number;
  seller_id: number;
  provider_name?: string;
  price: string | number;
  estimated_time: string;
  delivery_days: number | null;
  message: string;
  portfolio_url: string | null;
  status: 'pending' | 'accepted' | 'rejected';
  created_at: string;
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

interface PaymentNotification {
  notification_id: number;
  notification_type: string;
  message: string;
  created_at: string;
  read_at: string | null;
}

interface Evidence {
  evidence_id: number;
  file_name: string;
  file_size: number;
  mime_type: string;
  uploader_name: string;
  uploaded_at: string;
}

type SimulationOutcome = 'success' | 'failure' | 'cancelled';

async function fetchJson(url: string, init?: RequestInit) {
  const response = await fetch(url, init);
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'The request could not be completed.');
  return data;
}

function priceFor(offer: Offer) {
  const grosz = parsePlnToGrosz(offer.price);
  return grosz === null ? null : calculateDealPrice(grosz);
}

export default function OffersPage() {
  const { requestId } = useParams<{ requestId: string }>();
  const { user, isLoading } = useAuth();
  const dispatch = useDispatch<AppDispatch>();
  const isLocalSimulationUiEnabled =
    process.env.NODE_ENV === 'development' &&
    process.env.NEXT_PUBLIC_PAYMENTS_MODE === 'simulation';
  const payment = useSelector((state: RootState) => state.paymentWorkflow.transaction);
  const checkout = useSelector((state: RootState) => state.paymentWorkflow);
  const [need, setNeed] = useState<Need | null>(null);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [review, setReview] = useState<Review | null>(null);
  const [notifications, setNotifications] = useState<PaymentNotification[]>([]);
  const [evidence, setEvidence] = useState<Evidence[]>([]);
  const [acceptedTerms, setAcceptedTerms] = useState<Record<number, boolean>>({});
  const [comment, setComment] = useState('');
  const [rating, setRating] = useState(5);
  const [messageText, setMessageText] = useState('');
  const [disputeReason, setDisputeReason] = useState('');
  const [disputeResponse, setDisputeResponse] = useState('');
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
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
        dispatch(paymentTransactionLoaded(null));
        setMessages([]);
        setReview(null);
        setEvidence([]);
        if (
          process.env.NODE_ENV === 'development' &&
          process.env.NEXT_PUBLIC_PAYMENTS_MODE === 'simulation' &&
          user.id === needData.user_id
        ) {
          const checkoutData = await fetchJson(
            `/api/payments/simulation?request_id=${requestId}`
          );
          dispatch(checkoutRestored(checkoutData.attempt));
        } else {
          dispatch(checkoutCleared());
        }
        return;
      }

      dispatch(checkoutCleared());
      const [payments, reviews, paymentNotifications] = await Promise.all([
        fetchJson(`/api/transactions?proposal_id=${selectedOffer.proposal_id}`),
        fetchJson(`/api/reviews?proposal_id=${selectedOffer.proposal_id}`),
        fetchJson('/api/payments/notifications'),
      ]);
      const currentPayment: PaymentRecord | null = payments[0] || null;
      const threadMessages: ThreadMessage[] =
        currentPayment && currentPayment.funding_status !== 'legacy'
          ? await fetchJson(`/api/messages?proposal_id=${selectedOffer.proposal_id}`)
          : [];
      dispatch(paymentTransactionLoaded(currentPayment));
      setMessages(threadMessages);
      setReview(reviews[0] || null);
      setNotifications(paymentNotifications);
      if (currentPayment?.dispute_id) {
        const files = await fetchJson(
          `/api/payments/evidence?dispute_id=${currentPayment.dispute_id}`
        );
        setEvidence(files);
      } else {
        setEvidence([]);
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load offers.');
    } finally {
      setLoading(false);
    }
  }, [dispatch, requestId, user]);

  useEffect(() => {
    if (user) void loadPage();
    else if (!isLoading) setLoading(false);
  }, [isLoading, loadPage, user]);

  const startCheckout = async (offer: Offer) => {
    if (!acceptedTerms[offer.proposal_id]) return;
    dispatch(checkoutStarted());
    setWorking(true);
    setError('');
    setSuccess('');
    try {
      const result = await fetchJson('/api/payments/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          proposal_id: offer.proposal_id,
          accept_terms: true,
        }),
      });
      if (result.mode === 'simulation') {
        dispatch(
          checkoutRestored({
            attempt_id: result.attempt_id,
            proposal_id: result.proposal_id,
            expires_at: result.expires_at,
            price: result.price,
          })
        );
        setSuccess('Local checkout is ready. Choose a simulated payment outcome.');
        setWorking(false);
        return;
      }
      dispatch(checkoutCleared());
      window.location.assign(result.checkout_url);
    } catch (checkoutError) {
      let message =
        checkoutError instanceof Error
          ? checkoutError.message
          : 'Could not start checkout.';
      if (isLocalSimulationUiEnabled && user?.id === need?.user_id) {
        try {
          const checkoutData = await fetchJson(
            `/api/payments/simulation?request_id=${requestId}`
          );
          if (checkoutData.attempt) {
            dispatch(checkoutRestored(checkoutData.attempt));
            setSuccess(
              'An active local checkout was found and restored. Choose a payment outcome below; no additional checkout was created.'
            );
            setWorking(false);
            return;
          }
        } catch (recoveryError) {
          const recoveryMessage =
            recoveryError instanceof Error
              ? recoveryError.message
              : 'Unable to verify an existing checkout.';
          message = `${message} We could not check for an existing checkout: ${recoveryMessage} Refresh this page before trying again.`;
        }
      }
      dispatch(paymentWorkflowFailed(message));
      setError(message);
      setWorking(false);
    }
  };

  const simulateCheckoutOutcome = async (outcome: SimulationOutcome) => {
    const activeCheckout = checkout.checkout;
    if (!activeCheckout) return;
    dispatch(checkoutOutcomeStarted());
    setWorking(true);
    setError('');
    setSuccess('');
    try {
      await fetchJson('/api/payments/simulation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          attempt_id: activeCheckout.attempt_id,
          outcome,
        }),
      });
      dispatch(checkoutCleared());
      setSuccess(
        outcome === 'success'
          ? 'Simulated payment succeeded. No real payment was made.'
          : outcome === 'failure'
            ? 'Simulated payment failed. The offer remains open.'
            : 'Simulated checkout was cancelled. The offer remains open.'
      );
      await loadPage();
    } catch (outcomeError) {
      const message =
        outcomeError instanceof Error
          ? outcomeError.message
          : 'Could not simulate this payment outcome.';
      dispatch(paymentWorkflowFailed(message));
      setError(message);
    } finally {
      setWorking(false);
    }
  };

  const rejectOffer = async (offer: Offer) => {
    setWorking(true);
    setError('');
    setSuccess('');
    try {
      await fetchJson(`/api/proposals/${offer.proposal_id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'rejected' }),
      });
      setSuccess('Offer declined.');
      await loadPage();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Could not decline this offer.');
    } finally {
      setWorking(false);
    }
  };

  const transactionAction = async (action: string, reason?: string) => {
    if (!payment) return;
    setWorking(true);
    setError('');
    setSuccess('');
    try {
      const result = await fetchJson(`/api/transactions/${payment.transaction_id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...(reason ? { reason } : {}) }),
      });
      setSuccess(
        result.message ||
          (action === 'accept_delivery'
            ? 'Payout requested. Waiting for PSP confirmation.'
            : 'Transaction updated.')
      );
      await loadPage();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Could not update this transaction.');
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

  const submitEvidence = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!payment?.dispute_id || !evidenceFile) return;
    setWorking(true);
    setError('');
    try {
      const form = new FormData();
      form.set('dispute_id', String(payment.dispute_id));
      form.set('file', evidenceFile);
      await fetchJson('/api/payments/evidence', { method: 'POST', body: form });
      setEvidenceFile(null);
      setSuccess('Private evidence uploaded.');
      await loadPage();
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Could not upload evidence.');
    } finally {
      setWorking(false);
    }
  };

  const markNotificationRead = async (notification: PaymentNotification) => {
    try {
      await fetchJson('/api/payments/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notification_id: notification.notification_id }),
      });
      await loadPage();
    } catch (notificationError) {
      setError(notificationError instanceof Error ? notificationError.message : 'Could not update notification.');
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
  const isParticipant =
    !!payment && (user.id === payment.requester_id || user.id === payment.provider_id);
  const isSimulatedPayment = payment?.psp_provider === 'simulation';
  const nextStep = payment ? getDealNextStep(payment, user.id) : null;

  return (
    <div className="mx-auto max-w-5xl px-5 py-10">
      <Link href={`/needs/${requestId}`} className="text-sm font-semibold text-blue-700 hover:underline">← Back to need</Link>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-semibold text-blue-700">{isRequester ? 'Your need' : 'Offer activity'}</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">{need.title}</h1>
        </div>
        <span className="rounded-full bg-slate-100 px-4 py-2 text-sm font-semibold capitalize text-slate-700">
          {need.status === 'in_progress'
            ? 'Offer selected'
            : need.status === 'expired'
              ? 'Expired'
              : need.status}
        </span>
      </div>

      {need.status === 'expired' && (
        <p role="status" className="mt-5 rounded-xl bg-amber-50 p-4 text-amber-950">
          This need passed its needed-by date. No new offer can be selected or paid.
        </p>
      )}
      {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}
      {success && <p role="status" className="mt-5 rounded-xl bg-emerald-50 p-4 text-emerald-800">{success}</p>}
      {checkout.error && (
        <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-red-800">
          {checkout.error}
        </p>
      )}
      {isLocalSimulationUiEnabled && (
        <p className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
          Local payment simulation is active. No real money is charged or paid
          out.
        </p>
      )}

      {notifications.filter((notification) => !notification.read_at).length > 0 && (
        <section aria-label="Payment notifications" className="mt-6 space-y-2">
          {notifications.filter((notification) => !notification.read_at).map((notification) => (
            <div key={notification.notification_id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 p-4 text-amber-950">
              <p>{notification.message}</p>
              <button onClick={() => void markNotificationRead(notification)} className="font-semibold underline">Mark read</button>
            </div>
          ))}
        </section>
      )}

      {!acceptedOffer && (
        <section className="mt-8">
          <div className="mb-5">
            <h2 className="text-xl font-semibold">{isRequester ? 'Offers received' : 'Your offers'}</h2>
            <p className="mt-1 text-slate-900">
              {isRequester ? 'Compare the terms and select one offer. The need remains open until payment is confirmed.' : 'The requester will choose the offer that best fits their requirements.'}
            </p>
          </div>
          {offers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-slate-900">
              {isRequester ? 'No offers yet. You will see them here when people respond.' : 'You have not made an offer on this need.'}
            </div>
          ) : (
            <div className="space-y-4">
              {offers.map((offer) => {
                const price = priceFor(offer);
                return (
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
                      <p><span className="font-medium">Offer price:</span> {price ? formatPln(price.offerAmountGrosz) : 'Invalid amount'}</p>
                      <p><span className="font-medium">Delivery period:</span> {offer.delivery_days ?? 'Not set'} calendar days</p>
                      <p><span className="font-medium">Estimated time:</span> {offer.estimated_time}</p>
                    </div>
                    <p className="mt-4 whitespace-pre-wrap leading-6 text-slate-900">{offer.message}</p>
                    {offer.portfolio_url && <a href={offer.portfolio_url} target="_blank" rel="noreferrer" className="mt-3 inline-block font-medium text-blue-700 hover:underline">View portfolio</a>}
                    {isRequester && offer.status === 'pending' && need.status === 'open' && price && (
                      <div className="mt-5 space-y-4 border-t border-slate-100 pt-4">
                        <dl className="grid gap-2 sm:grid-cols-2">
                          <div><dt className="font-medium">Offer price</dt><dd>{formatPln(price.offerAmountGrosz)}</dd></div>
                          <div><dt className="font-medium">Platform commission (10%)</dt><dd>{formatPln(price.commissionAmountGrosz)}</dd></div>
                          <div><dt className="font-semibold">Requester pays</dt><dd className="font-semibold">{formatPln(price.totalAmountGrosz)}</dd></div>
                          <div><dt className="font-medium">Provider payout</dt><dd>{formatPln(price.offerAmountGrosz)}</dd></div>
                        </dl>
                        <label className="flex items-start gap-3 text-sm leading-6 text-slate-900">
                          <input
                            type="checkbox"
                            checked={acceptedTerms[offer.proposal_id] || false}
                            onChange={(event) => setAcceptedTerms((current) => ({ ...current, [offer.proposal_id]: event.target.checked }))}
                            className="mt-1"
                          />
                          <span>
                            I accept the per-deal payment, payout, refund, and
                            dispute terms. The platform holds payout until I
                            accept delivery or my seven-day review period ends.
                          </span>
                        </label>
                        <div className="flex flex-wrap gap-3">
                          <button
                            disabled={working || !acceptedTerms[offer.proposal_id]}
                            onClick={() => void startCheckout(offer)}
                            className="rounded-xl bg-blue-700 px-5 py-2.5 font-semibold text-white hover:bg-green-800 disabled:opacity-60"
                          >
                            {isLocalSimulationUiEnabled
                              ? 'Start simulated checkout'
                              : 'Pay and reserve this offer'}
                          </button>
                          <button
                            disabled={working}
                            onClick={() => void rejectOffer(offer)}
                            className="rounded-xl border border-slate-300 px-5 py-2.5 font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-60"
                          >
                            Decline
                          </button>
                        </div>
                      </div>
                    )}
                    {isRequester &&
                      checkout.checkout?.proposal_id === offer.proposal_id && (
                        <div className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4">
                          <h3 className="font-semibold text-amber-950">
                            Simulated checkout
                          </h3>
                          <p className="mt-1 text-sm text-amber-950">
                            Requester total:{' '}
                            {formatPln(
                              parsePlnToGrosz(checkout.checkout.price.total_amount) ||
                                0
                            )}
                            . Select an outcome; this moves no real money.
                          </p>
                          <div className="mt-3 flex flex-wrap gap-2">
                            <button
                              disabled={working || checkout.checkoutStatus === 'submitting_outcome'}
                              onClick={() => void simulateCheckoutOutcome('success')}
                              className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white disabled:opacity-60"
                            >
                              Simulate success
                            </button>
                            <button
                              disabled={working || checkout.checkoutStatus === 'submitting_outcome'}
                              onClick={() => void simulateCheckoutOutcome('failure')}
                              className="rounded-lg border border-amber-700 px-4 py-2 font-semibold text-amber-950 disabled:opacity-60"
                            >
                              Simulate failure
                            </button>
                            <button
                              disabled={working || checkout.checkoutStatus === 'submitting_outcome'}
                              onClick={() => void simulateCheckoutOutcome('cancelled')}
                              className="rounded-lg border border-slate-400 px-4 py-2 font-semibold text-slate-900 disabled:opacity-60"
                            >
                              Cancel checkout
                            </button>
                          </div>
                        </div>
                      )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {acceptedOffer && payment && (
        <>
          <section className="mt-8 rounded-2xl border border-blue-100 bg-blue-50 p-6">
            <p className="text-sm font-semibold uppercase tracking-wide text-blue-800">Funded offer</p>
            <h2 className="mt-2 text-xl font-bold">{isRequester ? `From ${acceptedOffer.provider_name || 'your provider'}` : 'Your offer was selected'}</h2>
            <p className="mt-2 text-slate-900">
              {formatPln(parsePlnToGrosz(payment.amount) || 0)} · {acceptedOffer.delivery_days} calendar days
            </p>
            <p className="mt-2 text-sm text-slate-900">
              {formatPln(parsePlnToGrosz(payment.total_amount) || 0)} requester charge
              {' · '}{formatPln(parsePlnToGrosz(payment.commission_amount) || 0)} platform commission
            </p>
            <p className="mt-3 whitespace-pre-wrap text-slate-900">{acceptedOffer.message}</p>
          </section>

          <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold">
                  {isSimulatedPayment ? 'Local payment simulation' : 'Protected payment'}
                </h2>
                <p className="mt-1 text-slate-900">
                  {payment.funding_status === 'funded'
                    ? isSimulatedPayment
                      ? 'The local simulator marked payment successful. No real payment was made. The provider may start work; payout is not released yet.'
                      : 'Payment was confirmed by the payment provider. The provider may start work; payout is not released yet.'
                    : payment.funding_status === 'delivered'
                      ? 'Work was delivered. The requester has seven calendar days to accept or open a dispute.'
                      : payment.funding_status === 'payout_pending'
                        ? isSimulatedPayment
                          ? 'Simulated provider payout is being processed.'
                          : 'Provider payout is pending payment-provider confirmation.'
                        : payment.funding_status === 'paid_out'
                          ? isSimulatedPayment
                            ? 'The local simulator completed the provider payout. No real money moved; this deal is complete in the development database.'
                            : 'Provider payout is confirmed. This deal is complete.'
                          : payment.funding_status === 'refund_pending'
                            ? isSimulatedPayment
                              ? 'Simulated full refund is being processed.'
                              : 'A full refund is pending payment-provider confirmation.'
                            : payment.funding_status === 'refunded'
                              ? isSimulatedPayment
                                ? 'The local simulator completed a full refund. No real money moved.'
                                : 'The payment provider confirmed a full refund.'
                              : payment.funding_status === 'disputed'
                                ? 'Settlement is paused while this dispute is reviewed.'
                                : 'Payment status: ' + payment.funding_status}
                </p>
              </div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold capitalize">
                {payment.funding_status.replace(/_/g, ' ')}
              </span>
            </div>
            {isParticipant && nextStep && (
              <div className="mt-5 rounded-xl border border-blue-200 bg-blue-50 p-4">
                <p className="font-semibold text-blue-900">
                  Next step: {nextStep.title}
                </p>
                <p className="mt-1 text-slate-900">{nextStep.message}</p>
              </div>
            )}
            {payment.delivery_deadline_at && (
              <p className="mt-4 text-sm text-slate-900">
                Delivery deadline: {new Date(payment.delivery_deadline_at).toLocaleString()}
              </p>
            )}
            {payment.review_deadline_at && payment.funding_status === 'delivered' && (
              <p className="mt-2 text-sm text-slate-900">
                Review deadline: {new Date(payment.review_deadline_at).toLocaleString()}
              </p>
            )}
            {isParticipant && payment.funding_status === 'funded' &&
              user.id === payment.provider_id && payment.work_status === 'not_started' && (
                <button disabled={working} onClick={() => void transactionAction('start_work')} className="mt-5 rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white disabled:opacity-60">
                  Start work
                </button>
              )}
            {isParticipant && payment.funding_status === 'funded' &&
              user.id === payment.provider_id && payment.work_status === 'started' && (
                <button disabled={working} onClick={() => void transactionAction('deliver_work')} className="mt-5 rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white disabled:opacity-60">
                  Mark work delivered
                </button>
              )}
            {isParticipant && payment.funding_status === 'delivered' &&
              user.id === payment.requester_id && (
                <button disabled={working} onClick={() => void transactionAction('accept_delivery')} className="mt-5 rounded-xl bg-emerald-700 px-5 py-3 font-semibold text-white disabled:opacity-60">
                  Accept delivery and release payout
                </button>
              )}
            {isParticipant && payment.funding_status === 'funded' &&
              payment.work_status === 'not_started' && (
                <button disabled={working} onClick={() => {
                  const reason = window.prompt('Reason for cancelling this deal?');
                  if (reason) void transactionAction('cancel', reason);
                }} className="ml-3 mt-5 rounded-xl border border-slate-300 px-5 py-3 font-semibold text-slate-900 disabled:opacity-60">
                  Cancel before work starts
                </button>
              )}
          </section>

          {payment.dispute_id && (
            <section className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-6">
              <h2 className="text-xl font-semibold">Dispute</h2>
              <p className="mt-2 font-medium">Opened reason</p>
              <p className="whitespace-pre-wrap">{payment.opener_reason}</p>
              <p className="mt-4 font-medium">Response</p>
              <p className="whitespace-pre-wrap">{payment.respondent_response || 'No response received yet.'}</p>
              {payment.response_deadline_at && payment.dispute_status === 'open' && (
                <p className="mt-3 text-sm">Response deadline: {new Date(payment.response_deadline_at).toLocaleString()}</p>
              )}
              {payment.dispute_status === 'open' &&
                payment.respondent_user_id === user.id && (
                  <form onSubmit={(event) => {
                    event.preventDefault();
                    void transactionAction('respond_to_dispute', disputeResponse);
                    setDisputeResponse('');
                  }} className="mt-5 space-y-3">
                    <label htmlFor="dispute-response" className="font-medium">Your response</label>
                    <textarea id="dispute-response" value={disputeResponse} onChange={(event) => setDisputeResponse(event.target.value)} minLength={10} maxLength={5000} required className="w-full rounded-xl border border-slate-300 px-4 py-3" rows={4} />
                    <button disabled={working} className="rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white disabled:opacity-60">Submit response</button>
                  </form>
                )}
              <form onSubmit={(event) => void submitEvidence(event)} className="mt-5 space-y-3">
                <label htmlFor="dispute-evidence" className="block font-medium">Private evidence (PDF, JPEG, or PNG; max 10 MB)</label>
                <input id="dispute-evidence" type="file" accept="application/pdf,image/jpeg,image/png" onChange={(event) => setEvidenceFile(event.target.files?.[0] || null)} />
                <button disabled={working || !evidenceFile} className="rounded-xl border border-slate-300 px-4 py-2 font-semibold disabled:opacity-60">Upload evidence</button>
              </form>
              {evidence.length > 0 && (
                <ul className="mt-4 space-y-1">
                  {evidence.map((file) => (
                    <li key={file.evidence_id}>
                      <a href={`/api/payments/evidence/${file.evidence_id}`} className="font-medium text-blue-700 underline">{file.file_name}</a>
                      <span className="ml-2 text-sm">({file.uploader_name})</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {!payment.dispute_id &&
            ['funded', 'delivered'].includes(payment.funding_status) && (
              <form onSubmit={(event) => {
                event.preventDefault();
                void transactionAction('open_dispute', disputeReason);
                setDisputeReason('');
              }} className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <h2 className="text-xl font-semibold">Open a dispute</h2>
                <p className="mt-1 text-slate-900">
                  Use this for rejected delivery, post-start cancellation, or
                  missed delivery. Settlement pauses for administrator review.
                </p>
                <label htmlFor="dispute-reason" className="mt-4 block font-medium">Reason</label>
                <textarea id="dispute-reason" value={disputeReason} onChange={(event) => setDisputeReason(event.target.value)} minLength={10} maxLength={5000} required className="mt-1 w-full rounded-xl border border-slate-300 px-4 py-3" rows={4} />
                <button disabled={working} className="mt-3 rounded-xl border border-amber-300 px-5 py-3 font-semibold text-amber-900 disabled:opacity-60">Open dispute</button>
              </form>
            )}

          <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-xl font-semibold">Conversation</h2>
            {payment.funding_status === 'legacy' ? (
              <p className="mt-2 text-slate-900">This is a historical off-platform payment. Messaging is unavailable for legacy transactions.</p>
            ) : (
              <>
                <p className="mt-1 text-slate-900">Messaging is available to the requester and selected provider after payment confirmation.</p>
                <div className="mt-5 max-h-80 space-y-3 overflow-y-auto rounded-xl bg-slate-50 p-4">
                  {messages.length === 0 ? <p className="text-sm text-slate-900">No messages yet. Use this thread to coordinate the work.</p> : messages.map((message) => (
                    <div key={message.message_id} className="rounded-lg bg-white p-3 shadow-sm">
                      <div className="flex justify-between gap-4 text-xs text-slate-900">
                        <span className="font-semibold">{message.sender_id === user.id ? 'You' : message.sender_name}</span>
                        <time>{new Date(message.created_at).toLocaleString()}</time>
                      </div>
                      <p className="mt-2 whitespace-pre-wrap text-sm leading-6">{message.message}</p>
                    </div>
                  ))}
                </div>
                <form onSubmit={sendMessage} className="mt-4 flex flex-col gap-3 sm:flex-row">
                  <label htmlFor="message" className="sr-only">Write a message</label>
                  <input id="message" value={messageText} onChange={(event) => setMessageText(event.target.value)} className="min-w-0 flex-1 rounded-xl border border-slate-300 px-4 py-3" placeholder="Write a message…" maxLength={4000} />
                  <button disabled={working || !messageText.trim()} className="rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white disabled:opacity-60">Send</button>
                </form>
              </>
            )}
          </section>

          {isRequester && need.status === 'done' && payment.funding_status === 'paid_out' && !review && (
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
                <button disabled={working} className="rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white disabled:opacity-60">Submit review</button>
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
