import type { NeedCondition, NeedDeliveryMethod } from './need-schema';

export const needConditionLabels: Record<NeedCondition, string> = {
  new: 'New',
  used: 'Used',
  refurbished: 'Refurbished',
  not_applicable: 'Not applicable',
};

export const needDeliveryLabels: Record<NeedDeliveryMethod, string> = {
  pickup: 'Pickup',
  shipping: 'Shipping',
  remote: 'Remote',
  flexible: 'Flexible',
};

export function formatPln(amount: number | string) {
  return new Intl.NumberFormat('pl-PL', {
    style: 'currency',
    currency: 'PLN',
    maximumFractionDigits: 2,
  }).format(Number(amount));
}

export function formatNeedBudget(
  minimum: number | null,
  maximum: number | null,
  emptyLabel: string
) {
  if (minimum == null && maximum == null) return emptyLabel;
  if (minimum != null && maximum != null) {
    return `${formatPln(minimum)}–${formatPln(maximum)}`;
  }
  return minimum != null
    ? `From ${formatPln(minimum)}`
    : maximum != null
      ? `Up to ${formatPln(maximum)}`
      : emptyLabel;
}

export function formatNeededBy(date: string) {
  const dateAtNoonUtc = new Date(`${date.slice(0, 10)}T12:00:00.000Z`);
  return new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'long',
    timeZone: 'Europe/Warsaw',
  }).format(dateAtNoonUtc);
}
