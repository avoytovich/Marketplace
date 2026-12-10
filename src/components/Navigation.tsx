'use client';

import Link from 'next/link';
import { useAuth } from '../contexts/AuthContext';

export default function Navigation() {
  const { user, signout } = useAuth();

  return (
    <header className="border-b border-slate-200 bg-white shadow-sm">
      <nav className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-4">
        <Link href="/" className="text-xl font-bold tracking-tight text-blue-800">
          BuySellHub
        </Link>
        <ul className="flex flex-wrap items-center gap-3 text-sm font-medium text-slate-900 sm:gap-6">
          <li>
            <Link href="/needs" className="hover:text-green-800">
              Browse needs
            </Link>
          </li>
          {user ? (
            <>
              <li>
                <Link href="/needs/new" className="hover:text-green-800">
                  Post a need
                </Link>
              </li>
              <li>
                <Link href="/activity" className="hover:text-green-800">
                  My activity
                </Link>
              </li>
              <li>
                <button
                  onClick={signout}
                  className="text-slate-900 hover:text-green-800"
                >
                  Sign out
                </button>
              </li>
              <li>
                <span className="rounded-full bg-blue-50 px-3 py-1.5 text-blue-800">
                  {user.username}
                </span>
              </li>
            </>
          ) : (
            <>
              <li>
                <Link href="/signin" className="hover:text-green-800">
                  Sign in
                </Link>
              </li>
              <li>
                <Link
                  href="/signup"
                  className="rounded-lg bg-blue-700 px-4 py-2 text-white hover:bg-green-800"
                >
                  Create account
                </Link>
              </li>
            </>
          )}
        </ul>
      </nav>
    </header>
  );
}
