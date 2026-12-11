import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getDealNextStep,
  isActiveDealStatus,
  isActiveNeedStatus,
  isActiveOffer,
  splitActivity,
} from './groups.ts';

test('splits activity and sorts each group newest first', () => {
  const items = [
    { status: 'done', created_at: '2026-01-01T00:00:00Z' },
    { status: 'open', created_at: '2026-01-02T00:00:00Z' },
    { status: 'open', created_at: '2026-01-03T00:00:00Z' },
  ];

  const result = splitActivity(items, (item) => item.status === 'open');

  assert.deepEqual(
    result.active.map((item) => item.created_at),
    ['2026-01-03T00:00:00Z', '2026-01-02T00:00:00Z']
  );
  assert.deepEqual(
    result.history.map((item) => item.status),
    ['done']
  );
});

test('describes the provider action and requester wait after funding', () => {
  const deal = {
    requester_id: 8,
    funding_status: 'funded',
    work_status: 'not_started',
  };

  const requesterStep = getDealNextStep(deal, 8);
  assert.equal(requesterStep.title, 'Waiting for provider');
  assert.match(requesterStep.message, /click "Start work". No action is needed/);

  const providerStep = getDealNextStep(deal, 12);
  assert.match(providerStep.message, /click "Start work"/);
  assert.match(providerStep.message, /"Mark work delivered"/);
});

test('describes the requester review action and dispute responsibility', () => {
  const delivered = {
    requester_id: 8,
    funding_status: 'delivered',
    work_status: 'delivered',
  };
  assert.match(getDealNextStep(delivered, 8).message, /Accept delivery/);
  assert.match(getDealNextStep(delivered, 8).message, /7 calendar days/);
  assert.equal(getDealNextStep(delivered, 12).title, 'Waiting for requester');

  const disputed = {
    requester_id: 8,
    funding_status: 'disputed',
    work_status: 'disputed',
    dispute_status: 'open',
    respondent_user_id: 12,
    opener_user_id: 8,
  };
  assert.equal(getDealNextStep(disputed, 12).title, 'Your action');
  assert.equal(
    getDealNextStep(disputed, 8).title,
    'Waiting for other participant'
  );
  assert.equal(
    getDealNextStep({ ...disputed, dispute_status: 'awaiting_admin' }, 12)
      .title,
    'Waiting for administrator'
  );
});

test('classifies live needs, deals, and offers separately from history', () => {
  assert.equal(isActiveNeedStatus('open'), true);
  assert.equal(isActiveNeedStatus('in_progress'), true);
  assert.equal(isActiveNeedStatus('expired'), false);

  assert.equal(isActiveDealStatus('funded'), true);
  assert.equal(isActiveDealStatus('paid_out'), false);
  assert.equal(isActiveDealStatus('refunded'), false);

  assert.equal(isActiveOffer({ status: 'pending', request_status: 'open' }), true);
  assert.equal(
    isActiveOffer({ status: 'accepted', request_status: 'in_progress' }),
    true
  );
  assert.equal(
    isActiveOffer({ status: 'accepted', request_status: 'done' }),
    false
  );
  assert.equal(
    isActiveOffer({ status: 'pending', request_status: 'expired' }),
    false
  );
  assert.equal(
    isActiveOffer({ status: 'rejected', request_status: 'open' }),
    false
  );
});
