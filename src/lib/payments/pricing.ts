export const PAYMENT_TERMS_VERSION = 'marketplace-payment-terms-v1';
export const PLATFORM_COMMISSION_BPS = 1000;

export interface DealPrice {
  currency: 'PLN';
  offerAmountGrosz: number;
  commissionAmountGrosz: number;
  totalAmountGrosz: number;
}

export function parsePlnToGrosz(value: unknown): number | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const text = String(value).trim();
  const match = /^(0|[1-9]\d{0,7})(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) return null;

  const whole = Number(match[1]);
  const fraction = Number((match[2] || '').padEnd(2, '0'));
  const grosz = whole * 100 + fraction;
  return Number.isSafeInteger(grosz) && grosz > 0 ? grosz : null;
}

export function calculateDealPrice(offerAmountGrosz: number): DealPrice {
  if (!Number.isSafeInteger(offerAmountGrosz) || offerAmountGrosz <= 0) {
    throw new Error('Offer price must be a positive whole number of grosz.');
  }
  const commissionAmountGrosz = Math.round(
    (offerAmountGrosz * PLATFORM_COMMISSION_BPS) / 10000
  );
  return {
    currency: 'PLN',
    offerAmountGrosz,
    commissionAmountGrosz,
    totalAmountGrosz: offerAmountGrosz + commissionAmountGrosz,
  };
}

export function groszToDecimal(grosz: number): string {
  if (!Number.isSafeInteger(grosz) || grosz < 0) {
    throw new Error('Money must be a non-negative whole number of grosz.');
  }
  return `${Math.floor(grosz / 100)}.${String(grosz % 100).padStart(2, '0')}`;
}

export function formatPln(grosz: number, locale = 'pl-PL'): string {
  if (!Number.isSafeInteger(grosz) || grosz < 0) {
    throw new Error('Money must be a non-negative whole number of grosz.');
  }
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'PLN',
  }).format(grosz / 100);
}
