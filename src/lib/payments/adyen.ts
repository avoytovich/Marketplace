import { createHmac, timingSafeEqual } from 'node:crypto';
import { getPaymentProviderMode } from './mode.ts';

export interface AdyenConfig {
  apiKey: string;
  merchantAccount: string;
  environment: 'test' | 'live';
  checkoutApiUrl: string;
  balanceApiUrl: string;
  hmacKey: string;
}

export interface AdyenSplit {
  amount: { currency: 'PLN'; value: number };
  type: 'BalanceAccount' | 'Commission';
  account?: string;
  reference: string;
}

export interface PaymentLinkInput {
  amountGrosz: number;
  countryCode: 'PL';
  description: string;
  expiresAt: string;
  reference: string;
  returnUrl: string;
  splits: AdyenSplit[];
}

export interface AdyenPaymentLink {
  id: string;
  url: string;
  reference: string;
}

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing payment configuration: ${name}`);
  return value;
}

function checkedBaseUrl(value: string, name: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} must be a valid HTTPS URL.`);
  }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error(`${name} must be an HTTPS URL without embedded credentials.`);
  }
  return url.toString().replace(/\/+$/, '');
}

export function getAdyenConfig(): AdyenConfig {
  if (getPaymentProviderMode() !== 'adyen') {
    throw new Error('Adyen is unavailable while another payment mode is active.');
  }
  if (process.env.PAYMENTS_ENABLED !== 'true') {
    throw new Error('Marketplace payments are disabled.');
  }

  const environment = process.env.ADYEN_ENVIRONMENT;
  if (environment !== 'test' && environment !== 'live') {
    throw new Error('ADYEN_ENVIRONMENT must be set to test or live.');
  }
  if (
    environment === 'live' &&
    process.env.PAYMENTS_LIVE_APPROVED !== 'true'
  ) {
    throw new Error('Live payments are disabled pending compliance approval.');
  }

  const defaultCheckoutUrl =
    environment === 'test'
      ? 'https://checkout-test.adyen.com/v72'
      : '';
  const defaultBalanceUrl =
    environment === 'test'
      ? 'https://balanceplatform-api-test.adyen.com/btl/v4'
      : '';

  const hmacKey = requiredEnv('ADYEN_HMAC_KEY');
  if (!/^[\da-fA-F]{64}$/.test(hmacKey)) {
    throw new Error('ADYEN_HMAC_KEY must be a 32-byte hexadecimal key.');
  }

  return {
    apiKey: requiredEnv('ADYEN_API_KEY'),
    merchantAccount: requiredEnv('ADYEN_MERCHANT_ACCOUNT'),
    environment,
    checkoutApiUrl: checkedBaseUrl(
      process.env.ADYEN_CHECKOUT_API_URL || defaultCheckoutUrl,
      'ADYEN_CHECKOUT_API_URL'
    ),
    balanceApiUrl: checkedBaseUrl(
      process.env.ADYEN_BALANCE_API_URL || defaultBalanceUrl,
      'ADYEN_BALANCE_API_URL'
    ),
    hmacKey,
  };
}

async function adyenRequest<T>(
  config: AdyenConfig,
  url: string,
  body: unknown,
  idempotencyKey: string
): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': config.apiKey,
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify(body),
    cache: 'no-store',
  });

  if (!response.ok) {
    const responseBody = await response.json().catch(() => null);
    const errorCode =
      typeof responseBody === 'object' &&
      responseBody !== null &&
      'errorCode' in responseBody &&
      typeof responseBody.errorCode === 'string'
        ? responseBody.errorCode
        : `HTTP_${response.status}`;
    throw new Error(`Adyen request failed (${errorCode}).`);
  }

  return (await response.json()) as T;
}

export async function createAdyenPaymentLink(
  config: AdyenConfig,
  input: PaymentLinkInput,
  idempotencyKey: string,
  shopperReference: string
): Promise<AdyenPaymentLink> {
  const result = await adyenRequest<{
    id?: unknown;
    url?: unknown;
    reference?: unknown;
  }>(
    config,
    `${config.checkoutApiUrl}/paymentLinks`,
    {
      amount: { currency: 'PLN', value: input.amountGrosz },
      countryCode: input.countryCode,
      description: input.description,
      expiresAt: input.expiresAt,
      merchantAccount: config.merchantAccount,
      reference: input.reference,
      returnUrl: input.returnUrl,
      reusable: false,
      shopperReference,
      splits: input.splits,
    },
    idempotencyKey
  );

  if (
    typeof result.id !== 'string' ||
    typeof result.url !== 'string' ||
    typeof result.reference !== 'string'
  ) {
    throw new Error('Adyen returned an incomplete payment link.');
  }
  return { id: result.id, url: result.url, reference: result.reference };
}

export async function requestAdyenRefund(
  config: AdyenConfig,
  paymentReference: string,
  idempotencyKey: string,
  amountGrosz: number,
  splits: AdyenSplit[],
  reference: string
): Promise<{ pspReference: string }> {
  const result = await adyenRequest<{ pspReference?: unknown }>(
    config,
    `${config.checkoutApiUrl}/payments/${encodeURIComponent(paymentReference)}/refunds`,
    {
      merchantAccount: config.merchantAccount,
      amount: { currency: 'PLN', value: amountGrosz },
      reference,
      splits,
    },
    idempotencyKey
  );
  if (typeof result.pspReference !== 'string') {
    throw new Error('Adyen returned no refund reference.');
  }
  return { pspReference: result.pspReference };
}

export async function requestAdyenPayout(
  config: AdyenConfig,
  input: {
    amountGrosz: number;
    balanceAccountId: string;
    transferInstrumentId: string;
    reference: string;
  },
  idempotencyKey: string
): Promise<{ id: string }> {
  const result = await adyenRequest<{ id?: unknown }>(
    config,
    `${config.balanceApiUrl}/transfers`,
    {
      amount: { currency: 'PLN', value: input.amountGrosz },
      balanceAccountId: input.balanceAccountId,
      category: 'bank',
      counterparty: { transferInstrumentId: input.transferInstrumentId },
      priority: 'regular',
      reference: input.reference,
      referenceForBeneficiary: 'BuySellHubPayout',
      type: 'bankTransfer',
    },
    idempotencyKey
  );
  if (typeof result.id !== 'string') {
    throw new Error('Adyen returned no payout reference.');
  }
  return { id: result.id };
}

interface StandardNotification {
  additionalData?: { hmacSignature?: unknown };
  pspReference?: unknown;
  originalReference?: unknown;
  merchantAccountCode?: unknown;
  merchantReference?: unknown;
  amount?: { value?: unknown; currency?: unknown };
  eventCode?: unknown;
  success?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function safeEqualBase64(expected: string, actual: unknown): boolean {
  if (typeof actual !== 'string') return false;
  const expectedBuffer = Buffer.from(expected, 'base64');
  const actualBuffer = Buffer.from(actual, 'base64');
  return (
    expectedBuffer.length === actualBuffer.length &&
    timingSafeEqual(expectedBuffer, actualBuffer)
  );
}

function calculateStandardSignature(
  config: AdyenConfig,
  item: StandardNotification
): string | null {
  const amount = item.amount;
  if (!amount || typeof amount !== 'object') return null;
  const fields = [
    item.pspReference,
    item.originalReference,
    item.merchantAccountCode,
    item.merchantReference,
    amount.value,
    amount.currency,
    item.eventCode,
    item.success,
  ];
  if (fields.some((field) => field === undefined || field === null)) return null;
  const payload = fields
    .map((field) => String(field).replace(/\\/g, '\\\\').replace(/:/g, '\\:'))
    .join(':');

  return createHmac('sha256', Buffer.from(config.hmacKey, 'hex'))
    .update(payload, 'utf8')
    .digest('base64');
}

export function verifyAdyenStandardNotification(
  config: AdyenConfig,
  item: StandardNotification
): boolean {
  const expected = calculateStandardSignature(config, item);
  return expected !== null &&
    safeEqualBase64(expected, item.additionalData?.hmacSignature);
}

export function verifyAdyenRawBodyHmac(
  config: AdyenConfig,
  rawBody: string,
  signature: string | null
): boolean {
  if (!signature) return false;
  const expected = createHmac('sha256', Buffer.from(config.hmacKey, 'hex'))
    .update(rawBody, 'utf8')
    .digest('base64');
  return safeEqualBase64(expected, signature);
}

export function isAdyenStandardNotification(
  value: unknown
): value is {
  live?: unknown;
  notificationItems: Array<{ NotificationRequestItem: StandardNotification }>;
} {
  if (
    !isRecord(value) ||
    !Array.isArray(value.notificationItems) ||
    value.notificationItems.length === 0
  ) {
    return false;
  }
  return value.notificationItems.every(
    (entry) =>
      isRecord(entry) &&
      isRecord(entry.NotificationRequestItem)
  );
}
