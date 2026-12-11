'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useAuth } from '@/contexts/AuthContext';
import {
  needConditions,
  needDeliveryMethods,
  needSchema,
  type NeedFormData,
  type NeedFormInput,
} from '@/lib/requests/need-schema';
import {
  needConditionLabels,
  needDeliveryLabels,
} from '@/lib/requests/need-display';

const inputClass =
  'mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-slate-900 placeholder:text-slate-600 outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700';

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
          location: data.location || null,
          reference_url: data.reference_url ?? null,
          quantity: data.quantity ?? null,
          condition: data.condition ?? null,
          delivery_method: data.delivery_method ?? null,
          needed_by: data.needed_by ?? null,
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
      {formError && (
        <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">
          {formError}
        </p>
      )}
      <div>
        <label htmlFor="title" className="font-medium">
          Title <span className="text-slate-700">(required)</span>
        </label>
        <input
          id="title"
          required
          maxLength={120}
          aria-invalid={Boolean(errors.title)}
          aria-describedby={errors.title ? 'title-error' : undefined}
          {...register('title')}
          className={inputClass}
          placeholder="e.g. A custom logo for my small business"
        />
        {errors.title && (
          <p id="title-error" role="alert" className="mt-1 text-sm text-red-800">
            {errors.title.message}
          </p>
        )}
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="category" className="font-medium">
            Category <span className="text-slate-700">(required)</span>
          </label>
          <input
            id="category"
            required
            maxLength={80}
            aria-invalid={Boolean(errors.category)}
            aria-describedby={errors.category ? 'category-error' : undefined}
            {...register('category')}
            className={inputClass}
            placeholder="Design, repairs, tutoring..."
          />
          {errors.category && (
            <p id="category-error" role="alert" className="mt-1 text-sm text-red-800">
              {errors.category.message}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="location" className="font-medium">
            City or region <span className="text-slate-700">(optional)</span>
          </label>
          <input
            id="location"
            maxLength={120}
            aria-invalid={Boolean(errors.location)}
            aria-describedby={errors.location ? 'location-error' : undefined}
            {...register('location')}
            className={inputClass}
            placeholder="e.g. Warsaw, Mazowieckie"
          />
          {errors.location && (
            <p id="location-error" role="alert" className="mt-1 text-sm text-red-800">
              {errors.location.message}
            </p>
          )}
        </div>
      </div>
      <div>
        <p className="font-medium">
          Budget range <span className="text-slate-700">(optional)</span>
        </p>
        <p className="mt-1 text-sm text-slate-800">
          Enter amounts in PLN, or leave these blank and decide based on the offers you receive.
        </p>
        <div className="mt-2 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="budget_min" className="text-sm font-medium">
              Minimum (PLN)
            </label>
            <input
              id="budget_min"
              type="number"
              min="0"
              step="1"
              aria-invalid={Boolean(errors.budget_min)}
              aria-describedby={errors.budget_min ? 'budget-min-error' : undefined}
              {...register('budget_min')}
              className={inputClass}
              placeholder="e.g. 100"
            />
            {errors.budget_min && (
              <p id="budget-min-error" role="alert" className="mt-1 text-sm text-red-800">
                {errors.budget_min.message}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="budget_max" className="text-sm font-medium">
              Maximum (PLN)
            </label>
            <input
              id="budget_max"
              type="number"
              min="0"
              step="1"
              aria-invalid={Boolean(errors.budget_max)}
              aria-describedby={errors.budget_max ? 'budget-max-error' : undefined}
              {...register('budget_max')}
              className={inputClass}
              placeholder="e.g. 500"
            />
            {errors.budget_max && (
              <p id="budget-max-error" role="alert" className="mt-1 text-sm text-red-800">
                {errors.budget_max.message}
              </p>
            )}
          </div>
        </div>
      </div>
      <div>
        <label htmlFor="description" className="font-medium">
          Description <span className="text-slate-700">(required)</span>
        </label>
        <textarea
          id="description"
          rows={6}
          minLength={10}
          maxLength={5000}
          required
          aria-invalid={Boolean(errors.description)}
          aria-describedby={errors.description ? 'description-error' : undefined}
          {...register('description')}
          className={inputClass}
          placeholder="What should the result include? What matters most to you?"
        />
        {errors.description && (
          <p id="description-error" role="alert" className="mt-1 text-sm text-red-800">
            {errors.description.message}
          </p>
        )}
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="reference_url" className="font-medium">
            Photo or reference link <span className="text-slate-700">(optional)</span>
          </label>
          <input
            id="reference_url"
            type="url"
            maxLength={2048}
            aria-invalid={Boolean(errors.reference_url)}
            aria-describedby={
              errors.reference_url
                ? 'reference-url-help reference-url-error'
                : 'reference-url-help'
            }
            {...register('reference_url')}
            className={inputClass}
            placeholder="https://example.com/photo"
          />
          <p id="reference-url-help" className="mt-1 text-sm text-slate-800">
            Add a public http or https link. File uploads are not available.
          </p>
          {errors.reference_url && (
            <p id="reference-url-error" role="alert" className="mt-1 text-sm text-red-800">
              {errors.reference_url.message}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="delivery_method" className="font-medium">
            Delivery or fulfillment <span className="text-slate-700">(optional)</span>
          </label>
          <select
            id="delivery_method"
            aria-invalid={Boolean(errors.delivery_method)}
            aria-describedby={
              errors.delivery_method ? 'delivery-method-error' : undefined
            }
            {...register('delivery_method')}
            className={inputClass}
            defaultValue=""
          >
            <option value="">Choose if known</option>
            {needDeliveryMethods.map((method) => (
              <option key={method} value={method}>
                {needDeliveryLabels[method]}
              </option>
            ))}
          </select>
          {errors.delivery_method && (
            <p id="delivery-method-error" role="alert" className="mt-1 text-sm text-red-800">
              {errors.delivery_method.message}
            </p>
          )}
        </div>
      </div>
      <div className="grid gap-5 sm:grid-cols-3">
        <div>
          <label htmlFor="quantity" className="font-medium">
            Quantity <span className="text-slate-700">(optional)</span>
          </label>
          <input
            id="quantity"
            type="number"
            min="1"
            step="1"
            aria-invalid={Boolean(errors.quantity)}
            aria-describedby={errors.quantity ? 'quantity-error' : undefined}
            {...register('quantity')}
            className={inputClass}
            placeholder="e.g. 2"
          />
          {errors.quantity && (
            <p id="quantity-error" role="alert" className="mt-1 text-sm text-red-800">
              {errors.quantity.message}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="condition" className="font-medium">
            Condition <span className="text-slate-700">(optional)</span>
          </label>
          <select
            id="condition"
            aria-invalid={Boolean(errors.condition)}
            aria-describedby={errors.condition ? 'condition-error' : undefined}
            {...register('condition')}
            className={inputClass}
            defaultValue=""
          >
            <option value="">Choose if known</option>
            {needConditions.map((condition) => (
              <option key={condition} value={condition}>
                {needConditionLabels[condition]}
              </option>
            ))}
          </select>
          {errors.condition && (
            <p id="condition-error" role="alert" className="mt-1 text-sm text-red-800">
              {errors.condition.message}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="needed_by" className="font-medium">
            Needed by <span className="text-slate-700">(optional)</span>
          </label>
          <input
            id="needed_by"
            type="date"
            aria-invalid={Boolean(errors.needed_by)}
            aria-describedby={
              errors.needed_by
                ? 'needed-by-help needed-by-error'
                : 'needed-by-help'
            }
            {...register('needed_by')}
            className={inputClass}
          />
          <p id="needed-by-help" className="mt-1 text-sm text-slate-800">
            Open needs close at the end of this date in Warsaw time.
          </p>
          {errors.needed_by && (
            <p id="needed-by-error" role="alert" className="mt-1 text-sm text-red-800">
              {errors.needed_by.message}
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-col-reverse justify-between gap-3 border-t border-slate-200 pt-5 sm:flex-row">
        <button
          type="button"
          onClick={() => router.back()}
          className="rounded-xl border border-slate-300 px-5 py-3 font-semibold text-slate-900 hover:bg-slate-50"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="rounded-xl bg-blue-700 px-6 py-3 font-semibold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? 'Posting…' : 'Post need'}
        </button>
      </div>
    </form>
  );
}
