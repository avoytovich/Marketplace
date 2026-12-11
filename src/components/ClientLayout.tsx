'use client';

import { ReactNode } from 'react';
import Navigation from './Navigation';
import { AuthProvider } from '../contexts/AuthContext';
import StoreProvider from './StoreProvider';

function ClientLayoutContent({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
        <Navigation />
        <main className="flex-1 w-full">{children}</main>
        <footer className="border-t bg-white px-4 py-5 text-center text-sm text-slate-900">
          © {new Date().getFullYear()} BuySellHub. Share a need, compare offers,
          choose what works for you.
        </footer>
      </body>
    </html>
  );
}

export default function ClientLayout({ children }: { children: ReactNode }) {
  return (
    <StoreProvider>
      <AuthProvider>
        <ClientLayoutContent>{children}</ClientLayoutContent>
      </AuthProvider>
    </StoreProvider>
  );
}
