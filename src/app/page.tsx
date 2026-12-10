'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '../contexts/AuthContext';

export default function HomePage() {
  const { user } = useAuth();

  useEffect(() => {
    fetch('/api/init-tables');
  }, []);

  return (
    <div className="mx-auto max-w-7xl px-5 py-16 sm:py-24">
      <section className="rounded-3xl bg-gradient-to-br from-blue-950 via-blue-900 to-indigo-800 px-7 py-14 text-white shadow-xl sm:px-14 sm:py-20">
        <p className="mb-4 text-sm font-semibold uppercase tracking-[0.18em] text-blue-200">
          BuySellHub
        </p>
        <h1 className="max-w-3xl text-4xl font-bold leading-tight sm:text-6xl">
          Get what you need, on terms that work for you.
        </h1>
        <p className="mt-6 max-w-2xl text-lg leading-8 text-blue-100">
          Describe what you are looking for. People who can help will send
          offers. Compare the details and choose the one that best fits your
          requirements.
        </p>
        <div className="mt-9 flex flex-wrap gap-3">
          <Link
            href="/needs"
            className="rounded-xl bg-white px-6 py-3 font-semibold text-blue-900 hover:bg-blue-50"
          >
            Browse needs
          </Link>
          <Link
            href={user ? '/needs/new' : '/signup'}
            className="rounded-xl border border-blue-200 px-6 py-3 font-semibold text-white hover:bg-white/10"
          >
            Post a need
          </Link>
        </div>
      </section>

      <section className="grid gap-5 py-14 sm:grid-cols-3">
        {[
          {
            step: '01',
            title: 'Share your need',
            description: 'Explain what you want, what matters, and your budget if you have one.',
          },
          {
            step: '02',
            title: 'Compare offers',
            description: 'Review each provider’s price, timing, message, and portfolio.',
          },
          {
            step: '03',
            title: 'Choose your fit',
            description: 'You decide which offer meets your requirements best—not an automatic ranking.',
          },
        ].map((item) => (
          <article key={item.step} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <p className="text-sm font-bold text-blue-700">{item.step}</p>
            <h2 className="mt-3 text-xl font-semibold">{item.title}</h2>
            <p className="mt-2 leading-7 text-slate-900">{item.description}</p>
          </article>
        ))}
      </section>
    </div>
  );
}
