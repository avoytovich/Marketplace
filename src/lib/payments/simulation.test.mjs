import assert from 'node:assert/strict';
import test from 'node:test';
import { executePaymentOperation } from './operations.ts';
import {
  createSimulationCheckout,
  resolveSimulationCheckout,
  SimulationError,
} from './simulation.ts';

async function withSimulation(callback) {
  const previousEnvironment = process.env.NODE_ENV;
  const previousMode = process.env.PAYMENTS_MODE;
  process.env.NODE_ENV = 'development';
  process.env.PAYMENTS_MODE = 'simulation';
  try {
    return await callback();
  } finally {
    if (previousEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnvironment;
    if (previousMode === undefined) delete process.env.PAYMENTS_MODE;
    else process.env.PAYMENTS_MODE = previousMode;
  }
}

test('simulation checkout outcome is restricted to the requester', async () => {
  await withSimulation(async () => {
    let queries = 0;
    const sql = {
      query: async () => {
        queries += 1;
        return [
          {
            attempt_id: 17,
            requester_id: 99,
            total_amount: '110.00',
            status: 'pending',
            provider_payment_link_id: 'simulation-link-17',
            capture_psp_reference: null,
          },
        ];
      },
    };

    await assert.rejects(
      resolveSimulationCheckout(sql, 8, 17, 'success'),
      (error) =>
        error instanceof SimulationError &&
        error.status === 403 &&
        error.message.includes('Only the requester')
    );
    assert.equal(queries, 1);
  });
});

test('duplicate simulation checkout reservation returns an actionable conflict', async () => {
  await withSimulation(async () => {
    const calls = [];
    const sql = {
      query: async (query, values) => {
        calls.push(query);
        if (query.includes('FROM proposals p')) {
          return [
            {
              proposal_id: 17,
              request_id: 31,
              price: '100.00',
              delivery_days: 5,
              provider_terms_version: 'marketplace-payment-terms-v1',
              provider_terms_accepted_at: '2026-01-01T00:00:00Z',
              requester_id: 8,
            },
          ];
        }
        if (query.includes("SET status = 'expired'")) return [];
        if (query.includes('INSERT INTO payment_checkout_attempts')) {
          assert.match(query, /ON CONFLICT \(request_id\)/);
          assert.match(query, /DO NOTHING/);
          return [];
        }
        if (query.includes('SELECT attempt_id, proposal_id, expires_at')) {
          assert.equal(values.length, 2);
          return [
            {
              attempt_id: 20,
              proposal_id: 18,
              status: 'creating',
              provider_reference: null,
            },
          ];
        }
        throw new Error('Unexpected query in duplicate checkout test.');
      },
    };

    await assert.rejects(
      createSimulationCheckout(sql, 8, 17),
      (error) =>
        error instanceof SimulationError &&
        error.status === 409 &&
        error.message.includes('already being created or reserved')
    );
    assert.equal(calls.length, 4);
  });
});

test('retries reuse the requester’s active simulated checkout', async () => {
  await withSimulation(async () => {
    const sql = {
      query: async (query) => {
        if (query.includes('FROM proposals p')) {
          return [
            {
              proposal_id: 17,
              request_id: 31,
              price: '100.00',
              delivery_days: 5,
              provider_terms_version: 'marketplace-payment-terms-v1',
              provider_terms_accepted_at: '2026-01-01T00:00:00Z',
              requester_id: 8,
            },
          ];
        }
        if (query.includes("SET status = 'expired'")) return [];
        if (query.includes('INSERT INTO payment_checkout_attempts')) return [];
        if (query.includes('SELECT attempt_id, proposal_id, expires_at')) {
          return [
            {
              attempt_id: 20,
              proposal_id: 17,
              status: 'pending',
              provider_reference: 'simulation-checkout-20',
              expires_at: '2026-01-02T00:00:00Z',
              offer_amount: '100.00',
              commission_amount: '10.00',
              total_amount: '110.00',
            },
          ];
        }
        throw new Error('Unexpected query in checkout retry test.');
      },
    };

    const result = await createSimulationCheckout(sql, 8, 17);
    assert.equal(result.attempt_id, 20);
    assert.equal(result.proposal_id, 17);
    assert.equal(result.price.total_amount, '110.00');
  });
});

test('checkout activation and its audit event are committed together', async () => {
  await withSimulation(async () => {
    const calls = [];
    const sql = {
      query: async (query) => {
        calls.push(query);
        if (query.includes('FROM proposals p')) {
          return [
            {
              proposal_id: 17,
              request_id: 31,
              price: '100.00',
              delivery_days: 5,
              provider_terms_version: 'marketplace-payment-terms-v1',
              provider_terms_accepted_at: '2026-01-01T00:00:00Z',
              requester_id: 8,
            },
          ];
        }
        if (query.includes("SET status = 'expired'")) return [];
        if (query.includes('INSERT INTO payment_checkout_attempts')) {
          return [{ attempt_id: 20 }];
        }
        if (query.includes('WITH updated AS')) {
          assert.match(query, /INSERT INTO payment_audit_log/);
          assert.match(query, /FROM updated/);
          assert.match(query, /'proposal_id', \$5::integer/);
          assert.match(query, /'offer_amount', \$6::numeric/);
          assert.match(query, /'commission_amount', \$7::numeric/);
          assert.match(query, /'total_amount', \$8::numeric/);
          assert.match(query, /'terms_version', \$9::text/);
          return [
            {
              attempt_id: 20,
              expires_at: '2026-01-02T00:00:00Z',
            },
          ];
        }
        throw new Error('Unexpected query in checkout activation test.');
      },
    };

    const result = await createSimulationCheckout(sql, 8, 17);
    assert.equal(result.attempt_id, 20);
    assert.equal(result.expires_at, '2026-01-02T00:00:00.000Z');
    assert.equal(calls.length, 4);
  });
});

test('simulated success derives its amount from the stored reservation', async () => {
  await withSimulation(async () => {
    const calls = [];
    const previousFetch = globalThis.fetch;
    globalThis.fetch = async () => {
      throw new Error('Simulation must not call a PSP.');
    };
    const sql = {
      query: async (query, values) => {
        calls.push({ query, values });
        if (query.includes("provider_reference LIKE 'simulation-checkout-%'")) {
          return [
            {
              attempt_id: 17,
              requester_id: 8,
              total_amount: '110.00',
              status: 'pending',
              provider_payment_link_id: 'simulation-link-17',
              capture_psp_reference: null,
            },
          ];
        }
        if (query.includes('SELECT status, capture_psp_reference')) {
          return [{ status: 'pending', capture_psp_reference: null }];
        }
        if (query.includes('WITH eligible AS')) {
          return [{ transaction_id: 41 }];
        }
        throw new Error('Unexpected query in simulation success test.');
      },
    };

    try {
      const result = await resolveSimulationCheckout(sql, 8, 17, 'success');
      assert.equal(result.status, 'funded');
      const capture = calls.find(({ query }) =>
        query.includes('WITH eligible AS')
      );
      assert.ok(capture);
      assert.equal(capture.values[1], '110.00');
      assert.equal(capture.values[3], 'simulation');
      assert.equal(capture.values[4], 'simulation-link-17');
    } finally {
      globalThis.fetch = previousFetch;
    }
  });
});

test('simulated failure releases the pending reservation', async () => {
  await withSimulation(async () => {
    const calls = [];
    const sql = {
      query: async (query, values) => {
        calls.push({ query, values });
        if (query.includes("provider_reference LIKE 'simulation-checkout-%'")) {
          return [
            {
              attempt_id: 17,
              requester_id: 8,
              total_amount: '110.00',
              status: 'pending',
              provider_payment_link_id: 'simulation-link-17',
              capture_psp_reference: null,
            },
          ];
        }
        if (query.includes('WITH updated AS')) return [{ attempt_id: 17 }];
        throw new Error('Unexpected query in simulation failure test.');
      },
    };

    const result = await resolveSimulationCheckout(sql, 8, 17, 'failure');
    assert.equal(result.status, 'failed');
    const update = calls.find(({ query }) => query.includes('WITH updated AS'));
    assert.ok(update);
    assert.equal(update.values[1], 'failed');
    assert.equal(update.values[2], 8);
  });
});

test('simulated payout completes without invoking a PSP request', async () => {
  await withSimulation(async () => {
    const previousFetch = globalThis.fetch;
    let fetchCalls = 0;
    globalThis.fetch = async () => {
      fetchCalls += 1;
      throw new Error('Simulation must not call a PSP.');
    };

    try {
      const sql = {
        query: async (query) => {
          if (query.includes('SELECT t.transaction_id')) {
            return [
              {
                transaction_id: 23,
                funding_status: 'payout_pending',
                currency: 'PLN',
                total_amount: '110.00',
                amount: '100.00',
                psp_capture_reference: 'simulation-capture-23',
                checkout_attempt_id: 23,
                provider_id: 12,
                psp_provider: 'simulation',
                balance_account_id: null,
                transfer_instrument_id: null,
                provider: null,
                onboarding_status: null,
                payouts_enabled: null,
              },
            ];
          }
          if (query.includes('SELECT status, idempotency_key, attempt_count')) {
            return [
              {
                status: 'pending',
                idempotency_key: 'payout-23',
                attempt_count: 0,
              },
            ];
          }
          if (query.includes("SET funding_status = 'paid_out'")) {
            return [{ transaction_id: 23 }];
          }
          return [];
        },
      };

      assert.equal(
        await executePaymentOperation(sql, 23, 'payout'),
        'completed'
      );
      assert.equal(fetchCalls, 0);
    } finally {
      globalThis.fetch = previousFetch;
    }
  });
});
