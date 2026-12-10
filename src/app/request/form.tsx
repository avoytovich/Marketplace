'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useAuth } from '@/contexts/AuthContext';

const needSchema = z
  .object({
    title: z.string().trim().min(3, 'Add a short, descriptive title.'),
    category: z.string().trim().min(1, 'Choose a category.'),
    location: z.string().trim().optional(),
    budget_min: z.preprocess(
      (value) => (value === '' || value === undefined ? undefined : Number(value)),
      z.number().int().min(0).optional()
    ),
    budget_max: z.preprocess(
      (value) => (value === '' || value === undefined ? undefined : Number(value)),
      z.number().int().min(0).optional()
    ),
    description: z.string().trim().min(10, 'Describe what you need in at least 10 characters.'),
  })
  .refine(
    (data) =>
      data.budget_min === undefined ||
      data.budget_max === undefined ||
      data.budget_min <= data.budget_max,
    { message: 'Maximum budget must be greater than or equal to minimum budget.', path: ['budget_max'] }
  );

type NeedFormInput = z.input<typeof needSchema>;
type NeedFormData = z.output<typeof needSchema>;

const inputClass =
  'mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500';

export default function NeedForm() {
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { token } = useAuth();
  const router = useRouter();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<NeedFormInput, unknown, NeedFormData>({
    resolver: zodResolver(needSchema),
  });

  const onSubmit = async (data: NeedFormData) => {
    setSubmitting(true);
    setFormError('');
    try {
      const response = await fetch('/api/requests', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          ...data,
          budget_min: data.budget_min ?? null,
          budget_max: data.budget_max ?? null,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not post your need.');
      router.push(`/needs/${result.request_id}/offers`);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not post your need.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
      {formError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{formError}</p>}
      <div>
        <label htmlFor="title" className="font-medium">What do you need?</label>
        <input id="title" {...register('title')} className={inputClass} placeholder="e.g. A custom logo for my small business" />
        {errors.title && <p className="mt-1 text-sm text-red-700">{errors.title.message}</p>}
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="category" className="font-medium">Category</label>
          <input id="category" {...register('category')} className={inputClass} placeholder="Design, repairs, tutoring…" />
          {errors.category && <p className="mt-1 text-sm text-red-700">{errors.category.message}</p>}
        </div>
        <div>
          <label htmlFor="location" className="font-medium">Location <span className="font-normal text-slate-900">(optional)</span></label>
          <input id="location" {...register('location')} className={inputClass} placeholder="City, region, or remote" />
        </div>
      </div>
      <div>
        <p className="font-medium">Budget range <span className="font-normal text-slate-900">(optional)</span></p>
        <p className="mt-1 text-sm text-slate-900">Share a guide, or leave these blank and decide based on the offers you receive.</p>
        <div className="mt-2 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="budget_min" className="text-sm text-slate-900">Minimum</label>
            <input id="budget_min" type="number" min="0" step="1" {...register('budget_min')} className={inputClass} placeholder="$0" />
            {errors.budget_min && <p className="mt-1 text-sm text-red-700">{errors.budget_min.message}</p>}
          </div>
          <div>
            <label htmlFor="budget_max" className="text-sm text-slate-900">Maximum</label>
            <input id="budget_max" type="number" min="0" step="1" {...register('budget_max')} className={inputClass} placeholder="No limit" />
            {errors.budget_max && <p className="mt-1 text-sm text-red-700">{errors.budget_max.message}</p>}
          </div>
        </div>
      </div>
      <div>
        <label htmlFor="description" className="font-medium">Requirements and details</label>
        <textarea id="description" rows={6} {...register('description')} className={inputClass} placeholder="What should the result include? What matters most to you?" />
        {errors.description && <p className="mt-1 text-sm text-red-700">{errors.description.message}</p>}
      </div>
      <div className="flex flex-col-reverse justify-between gap-3 border-t border-slate-200 pt-5 sm:flex-row">
        <button type="button" onClick={() => router.back()} className="rounded-xl border border-slate-300 px-5 py-3 font-semibold text-slate-900 hover:bg-slate-50">
          Cancel
        </button>
        <button type="submit" disabled={submitting} className="rounded-xl bg-blue-700 px-6 py-3 font-semibold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-60">
          {submitting ? 'Posting…' : 'Post need'}
        </button>
      </div>
    </form>
  );
}
