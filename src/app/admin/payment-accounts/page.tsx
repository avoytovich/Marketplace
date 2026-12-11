'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';

interface ProviderAccount {
  user_id: number;
  username: string;
  provider_account_id: string;
  balance_account_id: string;
  transfer_instrument_id: string;
  onboarding_status: 'pending' | 'active' | 'rejected';
  payouts_enabled: boolean;
}

async function fetchJson(url: string, init?: RequestInit) {
  const response = await fetch(url, init);
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'The request could not be completed.');
  return data;
}

export default function AdminPaymentAccountsPage() {
  const { user, isLoading } = useAuth();
  const [accounts, setAccounts] = useState<ProviderAccount[]>([]);
  const [userId, setUserId] = useState('');
  const [providerAccountId, setProviderAccountId] = useState('');
  const [balanceAccountId, setBalanceAccountId] = useState('');
  const [transferInstrumentId, setTransferInstrumentId] = useState('');
  const [verified, setVerified] = useState<Record<number, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    if (!user) return;
    try {
      setAccounts(await fetchJson('/api/admin/payment-accounts'));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load provider accounts.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) void load();
    else if (!isLoading) setLoading(false);
  }, [isLoading, load, user]);

  const mapAccount = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setWorking(true);
    setError('');
    setSuccess('');
    try {
      await fetchJson('/api/admin/payment-accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: userId,
          provider_account_id: providerAccountId,
          balance_account_id: balanceAccountId,
          transfer_instrument_id: transferInstrumentId,
        }),
      });
      setSuccess('Account mapped as pending; checkout remains disabled until verified.');
      setUserId('');
      setProviderAccountId('');
      setBalanceAccountId('');
      setTransferInstrumentId('');
      await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not map provider account.');
    } finally {
      setWorking(false);
    }
  };

  const updateAccount = async (
    account: ProviderAccount,
    status: 'pending' | 'active' | 'rejected'
  ) => {
    if (status === 'active' && !verified[account.user_id]) {
      setError('Confirm that the account and payout instrument were verified in the Adyen dashboard.');
      return;
    }
    setWorking(true);
    setError('');
    setSuccess('');
    try {
      await fetchJson(`/api/admin/payment-accounts/${account.user_id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          onboarding_status: status,
          payouts_enabled: status === 'active',
          verified_in_adyen: verified[account.user_id] === true,
        }),
      });
      setSuccess('Provider payment account updated.');
      await load();
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : 'Could not update provider account.');
    } finally {
      setWorking(false);
    }
  };

  if (isLoading || loading) {
    return <p className="mx-auto max-w-5xl px-5 py-16 text-slate-900">Loading provider accounts…</p>;
  }
  if (!user) {
    return (
      <div className="mx-auto max-w-5xl px-5 py-16">
        <p>Sign in with an administrator account to manage provider payment accounts.</p>
        <Link href="/signin" className="mt-3 inline-block font-semibold text-blue-700">Sign in</Link>
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-5xl px-5 py-10">
      <Link href="/admin/disputes" className="text-sm font-semibold text-blue-700 hover:underline">← Payment disputes</Link>
      <h1 className="mt-4 text-3xl font-bold">Provider payment accounts</h1>
      <p className="mt-2 text-slate-900">
        Map only Adyen account identifiers. Activate an account only after
        verifying onboarding, payout capability, and the transfer instrument
        in Adyen. This administrative check does not replace Adyen KYC or
        production compliance approval.
      </p>
      {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}
      {success && <p role="status" className="mt-5 rounded-xl bg-emerald-50 p-4 text-emerald-800">{success}</p>}

      <form onSubmit={mapAccount} className="mt-7 grid gap-4 rounded-2xl border border-slate-200 bg-white p-6 sm:grid-cols-2">
        <div>
          <label htmlFor="provider-user-id" className="font-semibold">Provider user id</label>
          <input id="provider-user-id" value={userId} onChange={(event) => setUserId(event.target.value)} inputMode="numeric" required className="mt-1 w-full rounded-xl border border-slate-300 px-4 py-3" />
        </div>
        <div>
          <label htmlFor="provider-account-id" className="font-semibold">Adyen account holder id</label>
          <input id="provider-account-id" value={providerAccountId} onChange={(event) => setProviderAccountId(event.target.value)} required className="mt-1 w-full rounded-xl border border-slate-300 px-4 py-3" />
        </div>
        <div>
          <label htmlFor="balance-account-id" className="font-semibold">Balance account id</label>
          <input id="balance-account-id" value={balanceAccountId} onChange={(event) => setBalanceAccountId(event.target.value)} required className="mt-1 w-full rounded-xl border border-slate-300 px-4 py-3" />
        </div>
        <div>
          <label htmlFor="transfer-instrument-id" className="font-semibold">Verified transfer instrument id</label>
          <input id="transfer-instrument-id" value={transferInstrumentId} onChange={(event) => setTransferInstrumentId(event.target.value)} required className="mt-1 w-full rounded-xl border border-slate-300 px-4 py-3" />
        </div>
        <button disabled={working} className="rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white disabled:opacity-60 sm:col-span-2">
          Map as pending
        </button>
      </form>

      <section className="mt-8 space-y-4">
        {accounts.map((account) => (
          <article key={account.user_id} className="rounded-2xl border border-slate-200 bg-white p-6">
            <div className="flex flex-wrap justify-between gap-3">
              <h2 className="text-lg font-semibold">{account.username} (user {account.user_id})</h2>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold capitalize">
                {account.onboarding_status}{account.payouts_enabled ? ' · payouts enabled' : ''}
              </span>
            </div>
            <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
              <div><dt className="font-semibold">Account holder</dt><dd>{account.provider_account_id}</dd></div>
              <div><dt className="font-semibold">Balance account</dt><dd>{account.balance_account_id}</dd></div>
              <div><dt className="font-semibold">Transfer instrument</dt><dd>{account.transfer_instrument_id}</dd></div>
            </dl>
            <label className="mt-4 flex items-start gap-3 text-sm leading-6 text-slate-900">
              <input
                type="checkbox"
                checked={verified[account.user_id] || false}
                onChange={(event) => setVerified((current) => ({ ...current, [account.user_id]: event.target.checked }))}
                className="mt-1"
              />
              I verified the provider account, active KYC and payout capability,
              and the linked transfer instrument in Adyen.
            </label>
            <div className="mt-4 flex flex-wrap gap-3">
              <button disabled={working} onClick={() => void updateAccount(account, 'active')} className="rounded-xl bg-emerald-700 px-4 py-2 font-semibold text-white disabled:opacity-60">Enable payouts</button>
              <button disabled={working} onClick={() => void updateAccount(account, 'pending')} className="rounded-xl border border-slate-300 px-4 py-2 font-semibold disabled:opacity-60">Disable payouts</button>
              <button disabled={working} onClick={() => void updateAccount(account, 'rejected')} className="rounded-xl border border-red-300 px-4 py-2 font-semibold text-red-800 disabled:opacity-60">Reject account</button>
            </div>
          </article>
        ))}
      </section>
    </main>
  );
}
