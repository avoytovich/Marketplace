'use client';

import React, { useState } from 'react';
import { DiffFile } from '@/utils/diff-parser';
import DiffViewer from './DiffViewer';

type State =
  | 'idle'
  | 'loading_plan'
  | 'reviewing_plan'
  | 'loading_implementation'
  | 'reviewing_diffs';

interface PlanChatProps {
  onComplete?: (diffs: DiffFile[]) => void;
}

export default function PlanChat({ onComplete }: PlanChatProps) {
  const [state, setState] = useState<State>('idle');
  const [userRequest, setUserRequest] = useState('');
  const [plan, setPlan] = useState('');
  const [diffs, setDiffs] = useState<DiffFile[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [planApproved, setPlanApproved] = useState(false);

  const parseResponse = async (response: Response) => {
    const text = await response.text();
    try {
      return JSON.parse(text);
    } catch {
      return { error: text || 'Unexpected server response' };
    }
  };

  const generatePlan = async () => {
    if (!userRequest.trim()) {
      setError('Please enter a request');
      return;
    }

    setLoading(true);
    setError('');
    setState('loading_plan');

    try {
      const response = await fetch('/api/ollama-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ request: userRequest }),
      });

      const data = await parseResponse(response);
      if (!response.ok) {
        throw new Error(data.error || 'Failed to generate plan');
      }

      setPlan(data.plan);
      setState('reviewing_plan');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
      setState('idle');
    } finally {
      setLoading(false);
    }
  };

  const approvePlan = () => {
    if (!plan.trim()) {
      setError('No plan to approve');
      return;
    }

    setPlanApproved(true);
    implementPlan();
  };

  const rejectPlan = () => {
    setPlan('');
    setUserRequest('');
    setState('idle');
    setPlanApproved(false);
  };

  const implementPlan = async () => {
    setLoading(true);
    setError('');
    setState('loading_implementation');

    try {
      const response = await fetch('/api/ollama-implement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan }),
      });

      const data = await parseResponse(response);
      if (!response.ok) {
        throw new Error(data.error || 'Failed to generate implementation');
      }

      setDiffs(data.files || []);
      setState('reviewing_diffs');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
      setState('reviewing_plan');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyDiff = (content: string) => {
    navigator.clipboard.writeText(content);
    // Could show toast notification here
  };

  const applyImplementation = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/ollama-apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ files: diffs }),
      });

      const data = await parseResponse(response);
      if (!response.ok)
        throw new Error(data.error || 'Failed to apply changes');

      const results = data.results || [];
      const summary = results
        .map(
          (r: any) =>
            `${r.filePath}: ${r.applied ? 'applied' : 'skipped'}${r.reason ? ` — ${r.reason}` : ''}`
        )
        .join('\n');

      // Show a simple alert with the results; keep UI simple for now
      alert('Apply Results:\n' + summary);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to apply changes');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const confirmImplementation = async () => {
    // Apply changes to the workspace
    const applied = await applyImplementation();
    if (applied && onComplete) {
      onComplete(diffs);
    }
    // Reset state
    reset();
  };

  const reset = () => {
    setUserRequest('');
    setPlan('');
    setDiffs([]);
    setState('idle');
    setPlanApproved(false);
    setError('');
  };

  return (
    <div className="w-full max-w-4xl mx-auto p-6">
      <div className="bg-white rounded-lg shadow-lg p-6">
        {/* Input State */}
        {state === 'idle' && (
          <div className="space-y-4">
            <h2 className="text-2xl font-bold text-gray-900">
              Plan Implementation
            </h2>
            <p className="text-gray-600">
              Describe what you want to implement, and Ollama will create a
              detailed plan.
            </p>

            <textarea
              value={userRequest}
              onChange={(e) => setUserRequest(e.target.value)}
              placeholder="e.g., Add a user dashboard page with charts showing recent activities"
              className="w-full h-32 p-3 border border-gray-300 rounded-lg font-mono text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />

            {error && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-800 text-sm">
                {error}
              </div>
            )}

            <button
              onClick={generatePlan}
              disabled={loading || !userRequest.trim()}
              className="px-6 py-2 bg-blue-600 text-white font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {loading ? 'Generating Plan...' : 'Generate Plan'}
            </button>
          </div>
        )}

        {/* Loading Plan State */}
        {state === 'loading_plan' && (
          <div className="space-y-4">
            <h2 className="text-2xl font-bold text-gray-900">
              Generating Plan...
            </h2>
            <div className="flex items-center justify-center py-8">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
            </div>
            <p className="text-gray-600 text-center">
              Ollama is analyzing your request and creating a detailed
              implementation plan. This may take a minute or two...
            </p>
          </div>
        )}

        {/* Review Plan State */}
        {state === 'reviewing_plan' && (
          <div className="space-y-4">
            <h2 className="text-2xl font-bold text-gray-900">Review Plan</h2>

            {error && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-800 text-sm">
                {error}
              </div>
            )}

            <div className="bg-gray-50 border border-gray-200 rounded-lg p-4 max-h-96 overflow-y-auto">
              <pre className="font-mono text-sm whitespace-pre-wrap break-words text-gray-800">
                {plan}
              </pre>
            </div>

            <div className="flex gap-4">
              <button
                onClick={approvePlan}
                disabled={loading}
                className="flex-1 px-6 py-2 bg-green-600 text-white font-semibold rounded-lg hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {loading
                  ? 'Generating Implementation...'
                  : 'Approve & Implement'}
              </button>
              <button
                onClick={rejectPlan}
                disabled={loading}
                className="flex-1 px-6 py-2 bg-gray-600 text-white font-semibold rounded-lg hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                Reject & Start Over
              </button>
            </div>
          </div>
        )}

        {/* Loading Implementation State */}
        {state === 'loading_implementation' && (
          <div className="space-y-4">
            <h2 className="text-2xl font-bold text-gray-900">
              Generating Implementation...
            </h2>
            <div className="flex items-center justify-center py-8">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
            </div>
            <p className="text-gray-600 text-center">
              Ollama is generating code and diffs for your implementation. This
              may take a few minutes...
            </p>
          </div>
        )}

        {/* Review Diffs State */}
        {state === 'reviewing_diffs' && (
          <div className="space-y-4">
            <h2 className="text-2xl font-bold text-gray-900">
              Review Implementation Diffs
            </h2>
            <p className="text-gray-600">
              Review the proposed changes below. Copy diffs as needed.
            </p>

            {error && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-800 text-sm">
                {error}
              </div>
            )}

            <div className="space-y-4">
              {diffs.length > 0 ? (
                diffs.map((file, idx) => (
                  <DiffViewer key={idx} file={file} onCopy={handleCopyDiff} />
                ))
              ) : (
                <div className="p-4 bg-yellow-50 border border-yellow-200 rounded-lg text-yellow-800 text-sm">
                  No implementation details were generated. Please try again.
                </div>
              )}
            </div>

            <div className="flex gap-4">
              <button
                onClick={confirmImplementation}
                className="flex-1 px-6 py-2 bg-green-600 text-white font-semibold rounded-lg hover:bg-green-700 transition-colors"
              >
                Done Reviewing
              </button>
              <button
                onClick={reset}
                className="flex-1 px-6 py-2 bg-gray-600 text-white font-semibold rounded-lg hover:bg-gray-700 transition-colors"
              >
                Start Over
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
