export type PaymentProviderMode = 'adyen' | 'simulation' | 'disabled';
export type ActivePaymentProvider = Exclude<PaymentProviderMode, 'disabled'>;

export function getPaymentProviderMode(): PaymentProviderMode {
  const configuredMode = process.env.PAYMENTS_MODE?.trim();

  if (configuredMode === 'simulation') {
    return process.env.NODE_ENV === 'development' ? 'simulation' : 'disabled';
  }
  if (!configuredMode || configuredMode === 'adyen') return 'adyen';
  return 'disabled';
}

export function isSimulationModeEnabled(): boolean {
  return getPaymentProviderMode() === 'simulation';
}

export function getActivePaymentProvider(): ActivePaymentProvider | null {
  const mode = getPaymentProviderMode();
  return mode === 'disabled' ? null : mode;
}
