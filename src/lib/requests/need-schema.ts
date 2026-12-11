import { z } from 'zod';

export const needConditions = [
  'new',
  'used',
  'refurbished',
  'not_applicable',
] as const;

export const needDeliveryMethods = [
  'pickup',
  'shipping',
  'remote',
  'flexible',
] as const;

export type NeedCondition = (typeof needConditions)[number];
export type NeedDeliveryMethod = (typeof needDeliveryMethods)[number];

function emptyValueToUndefined(value: unknown) {
  if (
    value === null ||
    value === undefined ||
    (typeof value === 'string' && !value.trim())
  ) {
    return undefined;
  }
  return value;
}

function optionalInteger(minimum: number) {
  return z.preprocess(
    (value) => {
      const empty = emptyValueToUndefined(value);
      if (empty === undefined || typeof empty === 'number') return empty;
      if (typeof empty === 'string' && /^\d+$/.test(empty)) {
        return Number(empty);
      }
      return empty;
    },
    z
      .number()
      .int()
      .min(minimum)
      .max(2_147_483_647)
      .optional()
  );
}

function isValidDateOnly(value: string) {
  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

function isSafeReferenceUrl(value: string) {
  try {
    const url = new URL(value);
    return (
      ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

export function getWarsawDateString(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Warsaw',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type: 'year' | 'month' | 'day') =>
    parts.find((item) => item.type === type)?.value;
  const year = part('year');
  const month = part('month');
  const day = part('day');

  if (!year || !month || !day) {
    throw new Error('Unable to determine the current date in Europe/Warsaw.');
  }

  return `${year}-${month}-${day}`;
}

const optionalDate = z.preprocess(
  emptyValueToUndefined,
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a valid needed-by date.')
    .refine(isValidDateOnly, 'Choose a valid needed-by date.')
    .refine(
      (value) => value >= getWarsawDateString(),
      'Needed-by date cannot be in the past.'
    )
    .optional()
);

const optionalReferenceUrl = z.preprocess(
  emptyValueToUndefined,
  z
    .string()
    .trim()
    .max(2048, 'Reference URL must be 2048 characters or fewer.')
    .url('Enter a valid http or https URL.')
    .refine(
      isSafeReferenceUrl,
      'Reference URL must use http or https and cannot contain credentials.'
    )
    .optional()
);

const optionalChoice = <T extends readonly [string, ...string[]]>(
  choices: T,
  message: string
) =>
  z.preprocess(
    emptyValueToUndefined,
    z.enum(choices, { errorMap: () => ({ message }) }).optional()
  );

export const needSchema = z
  .object({
    title: z.string().trim().min(3, 'Add a short, descriptive title.').max(120),
    category: z.string().trim().min(1, 'Choose a category.').max(80),
    description: z
      .string()
      .trim()
      .min(10, 'Describe what you need in at least 10 characters.')
      .max(5000),
    location: z.preprocess(
      emptyValueToUndefined,
      z.string().trim().max(120).optional()
    ),
    budget_min: optionalInteger(0),
    budget_max: optionalInteger(0),
    reference_url: optionalReferenceUrl,
    quantity: optionalInteger(1),
    condition: optionalChoice(
      needConditions,
      'Choose a valid condition.'
    ),
    delivery_method: optionalChoice(
      needDeliveryMethods,
      'Choose a valid fulfillment method.'
    ),
    needed_by: optionalDate,
  })
  .refine(
    (data) =>
      data.budget_min === undefined ||
      data.budget_max === undefined ||
      data.budget_min <= data.budget_max,
    {
      message: 'Maximum budget must be greater than or equal to minimum budget.',
      path: ['budget_max'],
    }
  );

export type NeedFormInput = z.input<typeof needSchema>;
export type NeedFormData = z.output<typeof needSchema>;
