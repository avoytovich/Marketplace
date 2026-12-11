'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';

interface Dispute {
  dispute_id: number;
  transaction_id: number;
  status: string;
  opener_name: string;
  opener_reason: string;
  opened_at: string;
  respondent_name: string;
  respondent_response: string | null;
  response_deadline_at: string;
  admin_decision: string | null;
  admin_reason: string | null;
  amount: string;
  commission_amount: string;
  total_amount: string;
  currency: string;
  need_title: string;
}

interface Evidence {
  evidence_id: number;
  file_name: string;
  file_size: number;
  mime_type: string;
  uploader_name: string;
  uploaded_at: string;
}

interface PaymentAlerts {
  operations: Array<{
    transaction_id: number;
    operation_type: string;
    status: string;
    attempt_count: number;
    error_code: string | null;
  }>;
  checkout_attempts: Array<{
    attempt_id: number;
    proposal_id: number;
    status: string;
    error_code: string | null;
  }>;
  webhook_errors: Array<{
    event_type: string;
    provider_reference: string | null;
    processing_error: string;
    received_at: string;
  }>;
}

async function fetchJson(url: string, init?: RequestInit) {
  const response = await fetch(url, init);
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'The request could not be completed.');
  return data;
}

export default function AdminDisputesPage() {
  const { user, isLoading } = useAuth();
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const [alerts, setAlerts] = useState<PaymentAlerts | null>(null);
  const [evidence, setEvidence] = useState<Record<number, Evidence[]>>({});
  const [decisions, setDecisions] = useState<Record<number, string>>({});
  const [reasons, setReasons] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [workingId, setWorkingId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    if (!user) return;
    setError('');
    try {
      const [cases, paymentAlerts]: [Dispute[], PaymentAlerts] = await Promise.all([
        fetchJson('/api/admin/disputes'),
        fetchJson('/api/admin/payment-operations'),
      ]);
      setDisputes(cases);
      setAlerts(paymentAlerts);
      const evidenceEntries = await Promise.all(
        cases.map(async (dispute) => {
          const files: Evidence[] = await fetchJson(
            `/api/payments/evidence?dispute_id=${dispute.dispute_id}`
          );
          return [dispute.dispute_id, files] as const;
        })
      );
      setEvidence(Object.fromEntries(evidenceEntries));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load disputes.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) void load();
    else if (!isLoading) setLoading(false);
  }, [isLoading, load, user]);

  const decide = async (event: FormEvent<HTMLFormElement>, dispute: Dispute) => {
    event.preventDefault();
    const reason = reasons[dispute.transaction_id]?.trim() || '';
    if (reason.length < 10) {
      setError('Enter a reason of at least 10 characters for the decision.');
      return;
    }
    setWorkingId(dispute.transaction_id);
    setError('');
    setSuccess('');
    try {
      await fetchJson(`/api/admin/disputes/${dispute.transaction_id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision: decisions[dispute.transaction_id] || 'full_refund',
          reason,
        }),
      });
      setSuccess('Decision recorded. Settlement is pending PSP confirmation.');
      await load();
    } catch (decisionError) {
      setError(decisionError instanceof Error ? decisionError.message : 'Could not record decision.');
    } finally {
      setWorkingId(null);
    }
  };

  if (isLoading || loading) {
    return <p className="mx-auto max-w-5xl px-5 py-16 text-slate-900">Loading disputes…</p>;
  }
  if (!user) {
    return (
      <div className="mx-auto max-w-5xl px-5 py-16">
        <p>Sign in with an administrator account to review disputes.</p>
        <Link href="/signin" className="mt-3 inline-block font-semibold text-blue-700">Sign in</Link>
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-5xl px-5 py-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold">Payment disputes</h1>
        <Link href="/admin/payment-accounts" className="font-semibold text-blue-700 hover:underline">
          Provider payment accounts
        </Link>
      </div>
      <p className="mt-2 text-slate-900">
        Decisions are limited to full requester refunds or full provider payouts.
        Settlement is not complete until Adyen confirms it.
      </p>
      {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}
      {success && <p role="status" className="mt-5 rounded-xl bg-emerald-50 p-4 text-emerald-800">{success}</p>}
      {alerts && (
        <section className="mt-8 rounded-2xl border border-red-200 bg-red-50 p-6">
          <h2 className="text-xl font-semibold">Payment operations requiring attention</h2>
          <p className="mt-1 text-sm text-slate-900">
            Reconcile these with Adyen before manually retrying or changing payment state.
          </p>
          {alerts.operations.length + alerts.checkout_attempts.length + alerts.webhook_errors.length === 0 ? (
            <p className="mt-3 text-slate-900">No unresolved payment alerts.</p>
          ) : (
            <ul className="mt-4 space-y-2 text-sm text-slate-900">
              {alerts.operations.map((operation) => (
                <li key={`operation-${operation.transaction_id}-${operation.operation_type}`}>
                  Transaction {operation.transaction_id}: {operation.operation_type} {operation.status}
                  {' '}({operation.attempt_count} attempts){operation.error_code ? ` — ${operation.error_code}` : ''}
                </li>
              ))}
              {alerts.checkout_attempts.map((attempt) => (
                <li key={`attempt-${attempt.attempt_id}`}>
                  Checkout attempt {attempt.attempt_id}: {attempt.status}
                  {attempt.error_code ? ` — ${attempt.error_code}` : ''}
                </li>
              ))}
              {alerts.webhook_errors.map((webhook, index) => (
                <li key={`webhook-${webhook.provider_reference}-${webhook.event_type}-${index}`}>
                  Webhook {webhook.event_type} ({webhook.provider_reference || 'no reference'}): {webhook.processing_error}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {disputes.length === 0 ? (
        <p className="mt-8 rounded-xl border border-slate-200 bg-white p-6 text-slate-900">There are no unresolved disputes.</p>
      ) : (
        <div className="mt-8 space-y-5">
          {disputes.map((dispute) => (
            <article key={dispute.dispute_id} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="text-xl font-semibold">{dispute.need_title}</h2>
                  <p className="mt-1 text-sm text-slate-900">
                    Case #{dispute.dispute_id} · {dispute.status.replace(/_/g, ' ')}
                  </p>
                </div>
                <p className="font-semibold">{dispute.total_amount} {dispute.currency} charged</p>
              </div>
              <dl className="mt-5 grid gap-4 sm:grid-cols-2">
                <div>
                  <dt className="font-semibold">Opened by {dispute.opener_name}</dt>
                  <dd className="mt-1 whitespace-pre-wrap text-slate-900">{dispute.opener_reason}</dd>
                </div>
                <div>
                  <dt className="font-semibold">Response from {dispute.respondent_name}</dt>
                  <dd className="mt-1 whitespace-pre-wrap text-slate-900">
                    {dispute.respondent_response || 'No response recorded.'}
                  </dd>
                </div>
              </dl>
              <p className="mt-4 text-sm text-slate-900">
                Provider payout: {dispute.amount} {dispute.currency}; commission: {dispute.commission_amount} {dispute.currency}.
              </p>
              <div className="mt-5">
                <h3 className="font-semibold">Private evidence</h3>
                {(evidence[dispute.dispute_id] || []).length === 0 ? (
                  <p className="mt-1 text-sm text-slate-900">No files submitted.</p>
                ) : (
                  <ul className="mt-2 space-y-1">
                    {evidence[dispute.dispute_id].map((file) => (
                      <li key={file.evidence_id}>
                        <a
                          href={`/api/payments/evidence/${file.evidence_id}`}
                          className="font-medium text-blue-700 hover:underline"
                        >
                          {file.file_name}
                        </a>
                        <span className="ml-2 text-sm text-slate-900">
                          ({file.uploader_name}, {Math.ceil(file.file_size / 1024)} KB)
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {dispute.status !== 'decision_recorded' &&
                (dispute.status === 'awaiting_admin' ||
                  new Date(dispute.response_deadline_at).getTime() <= Date.now()) && (
                <form onSubmit={(event) => void decide(event, dispute)} className="mt-6 space-y-4 border-t border-slate-200 pt-5">
                  <div>
                    <label htmlFor={`decision-${dispute.transaction_id}`} className="font-semibold">Outcome</label>
                    <select
                      id={`decision-${dispute.transaction_id}`}
                      value={decisions[dispute.transaction_id] || 'full_refund'}
                      onChange={(event) => setDecisions((current) => ({ ...current, [dispute.transaction_id]: event.target.value }))}
                      className="mt-1 block rounded-xl border border-slate-300 px-4 py-3"
                    >
                      <option value="full_refund">Full requester refund</option>
                      <option value="full_payout">Full provider payout</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor={`reason-${dispute.transaction_id}`} className="font-semibold">Decision reason</label>
                    <textarea
                      id={`reason-${dispute.transaction_id}`}
                      rows={3}
                      value={reasons[dispute.transaction_id] || ''}
                      onChange={(event) => setReasons((current) => ({ ...current, [dispute.transaction_id]: event.target.value }))}
                      className="mt-1 w-full rounded-xl border border-slate-300 px-4 py-3"
                      minLength={10}
                      maxLength={5000}
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={workingId === dispute.transaction_id}
                    className="rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white disabled:opacity-60"
                  >
                    {workingId === dispute.transaction_id ? 'Submitting…' : 'Record final decision'}
                  </button>
                </form>
              )}
              {dispute.status === 'open' &&
                new Date(dispute.response_deadline_at).getTime() > Date.now() && (
                  <p className="mt-5 text-sm text-slate-900">
                    The respondent may reply until {new Date(dispute.response_deadline_at).toLocaleString()}.
                  </p>
                )}
              {dispute.status === 'decision_recorded' && (
                <p className="mt-5 rounded-xl bg-amber-50 p-4 text-amber-900">
                  {dispute.admin_decision?.replace(/_/g, ' ')}: {dispute.admin_reason}. Waiting for PSP settlement confirmation.
                </p>
              )}
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
