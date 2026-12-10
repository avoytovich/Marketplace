import { ReactNode } from 'react';
import type { Metadata } from 'next';
import { Analytics } from "@vercel/analytics/react";
import './globals.css';
import ClientLayout from '../components/ClientLayout';

export const metadata: Metadata = {
  title: 'BuySellHub | Needs and Offers',
  description: 'Share what you need, compare offers, and choose what works for you.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <ClientLayout>
      {children}
      <Analytics />
    </ClientLayout>
  );
}
