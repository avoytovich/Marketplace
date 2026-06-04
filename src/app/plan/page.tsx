'use client';

import React from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import PlanChat from '@/components/PlanChat';

export default function PlanPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  // Redirect if not authenticated
  React.useEffect(() => {
    if (!isLoading && !user) {
      router.push('/signin');
    }
  }, [user, isLoading, router]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (!user) {
    return null; // Will redirect via useEffect
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 py-8">
      <div className="container mx-auto">
        <div className="mb-8">
          <h1 className="text-4xl font-bold text-gray-900">
            Implementation Planner
          </h1>
          <p className="text-lg text-gray-600 mt-2">
            Use the /plan command to create detailed implementation plans with
            Ollama
          </p>
        </div>

        <PlanChat
          onComplete={(diffs) => {
            // Handle completion if needed
            console.log('Implementation reviewed', diffs);
          }}
        />
      </div>
    </div>
  );
}
