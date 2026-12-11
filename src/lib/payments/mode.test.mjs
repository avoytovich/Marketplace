import assert from 'node:assert/strict';
import test from 'node:test';
import { getAdyenConfig } from './adyen.ts';
import { getActivePaymentProvider, getPaymentProviderMode } from './mode.ts';

function withMode(environment, configuredMode, callback) {
  const previousEnvironment = process.env.NODE_ENV;
  const previousMode = process.env.PAYMENTS_MODE;
  process.env.NODE_ENV = environment;
  if (configuredMode === undefined) delete process.env.PAYMENTS_MODE;
  else process.env.PAYMENTS_MODE = configuredMode;
  try {
    callback();
  } finally {
    if (previousEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnvironment;
    if (previousMode === undefined) delete process.env.PAYMENTS_MODE;
    else process.env.PAYMENTS_MODE = previousMode;
  }
}

test('simulation is active only in development when explicitly selected', () => {
  withMode('development', 'simulation', () => {
    assert.equal(getPaymentProviderMode(), 'simulation');
    assert.equal(getActivePaymentProvider(), 'simulation');
  });
  withMode('production', 'simulation', () => {
    assert.equal(getPaymentProviderMode(), 'disabled');
    assert.equal(getActivePaymentProvider(), null);
  });
});

test('Adyen remains the default provider and unknown modes fail closed', () => {
  withMode('development', undefined, () => {
    assert.equal(getPaymentProviderMode(), 'adyen');
    assert.equal(getActivePaymentProvider(), 'adyen');
  });
  withMode('development', 'unknown', () => {
    assert.equal(getPaymentProviderMode(), 'disabled');
    assert.equal(getActivePaymentProvider(), null);
  });
});

test('Adyen configuration is unavailable while simulation mode is selected', () => {
  withMode('development', 'simulation', () => {
    assert.throws(
      () => getAdyenConfig(),
      /Adyen is unavailable while another payment mode is active/
    );
  });
});
