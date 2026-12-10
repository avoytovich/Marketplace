'use client';

import Link from 'next/link';
import NeedForm from '@/app/request/form';
import { useAuth } from '@/contexts/AuthContext';

export default function NewNeedPage() {
  const { user, isLoading } = useAuth();

  return (
    <div className="mx-auto max-w-3xl px-5 py-12">
      <Link href="/needs" className="text-sm font-semibold text-blue-700 hover:underline">← Browse needs</Link>
      <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
        <p className="font-semibold text-blue-700">Start with what you need</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight">Post a need</h1>
        <p className="mt-3 mb-8 leading-7 text-slate-900">
          Be clear about your requirements. People can offer their own price and terms, and you decide which offer fits best.
        </p>
        {isLoading ? (
          <p className="text-slate-900">Checking your account…</p>
        ) : user ? (
          <NeedForm />
        ) : (
          <div className="rounded-xl bg-blue-50 p-5">
            <p className="text-slate-900">Create an account or sign in to post a need.</p>
            <div className="mt-4 flex gap-3">
              <Link href="/signup" className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white">Create account</Link>
              <Link href="/signin" className="rounded-lg border border-blue-200 px-4 py-2 font-semibold text-blue-800">Sign in</Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
