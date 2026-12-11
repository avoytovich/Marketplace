import assert from 'node:assert/strict';
import test from 'node:test';
import {
  verifyAdyenRawBodyHmac,
  verifyAdyenStandardNotification,
} from './adyen.ts';
import { createHmac } from 'node:crypto';

const config = {
  apiKey: 'unused',
  merchantAccount: 'TestMerchant',
  environment: 'test',
  checkoutApiUrl: 'https://checkout-test.adyen.com/v72',
  balanceApiUrl: 'https://balanceplatform-api-test.adyen.com/btl/v4',
  hmacKey: '44782DEF547AAA06C910C43932B1EB0C71FC68D9D0C057550C48EC2ACF6BA056',
};

test('verifies Adyen standard webhook signatures', () => {
  const item = {
    pspReference: '7914073381342284',
    originalReference: '',
    merchantAccountCode: 'TestMerchant',
    merchantReference: 'TestPayment-1407325143704',
    amount: { value: 1130, currency: 'EUR' },
    eventCode: 'AUTHORISATION',
    success: 'true',
    additionalData: {
      hmacSignature: 'coqCmt/IZ4E3CzPvMY8zTjQVL5hYJUiBRg8UU+iCWo0=',
    },
  };
  assert.equal(verifyAdyenStandardNotification(config, item), true);
  assert.equal(
    verifyAdyenStandardNotification(config, {
      ...item,
      amount: { value: 1131, currency: 'EUR' },
    }),
    false
  );
});

test('verifies raw-body HMAC signatures for Adyen platform webhooks', () => {
  const rawBody = '{"type":"balancePlatform.transfer.updated"}';
  const signature = createHmac('sha256', Buffer.from(config.hmacKey, 'hex'))
    .update(rawBody, 'utf8')
    .digest('base64');
  assert.equal(verifyAdyenRawBodyHmac(config, rawBody, signature), true);
  assert.equal(verifyAdyenRawBodyHmac(config, `${rawBody} `, signature), false);
  assert.equal(verifyAdyenRawBodyHmac(config, rawBody, null), false);
});
