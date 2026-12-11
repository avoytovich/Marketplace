export function splitActivity<T extends { created_at: string }>(
  items: T[],
  isActive: (item: T) => boolean
) {
  const sortNewestFirst = (values: T[]) =>
    [...values].sort(
      (left, right) =>
        new Date(right.created_at).getTime() -
        new Date(left.created_at).getTime()
    );

  return {
    active: sortNewestFirst(items.filter(isActive)),
    history: sortNewestFirst(items.filter((item) => !isActive(item))),
  };
}

export function isActiveNeedStatus(status: string) {
  return status === 'open' || status === 'in_progress';
}

export function isActiveDealStatus(status: string) {
  return status !== 'paid_out' && status !== 'refunded' && status !== 'legacy';
}

export function isActiveOffer(offer: {
  status: string;
  request_status: string;
}) {
  if (offer.status === 'pending') return offer.request_status === 'open';
  return (
    offer.status === 'accepted' &&
    offer.request_status !== 'done' &&
    offer.request_status !== 'cancelled' &&
    offer.request_status !== 'expired'
  );
}

export interface DealNextStepState {
  requester_id: number;
  funding_status: string;
  work_status: string;
  dispute_status?: string | null;
  opener_user_id?: number | null;
  respondent_user_id?: number | null;
}

export function getDealNextStep(deal: DealNextStepState, userId: number) {
  if (deal.funding_status === 'funded') {
    if (deal.work_status === 'not_started') {
      return deal.requester_id === userId
        ? {
            title: 'Waiting for provider',
            message:
              'Your provider must open this deal and click "Start work". No action is needed from you now. After delivery, review it here.',
          }
        : {
            title: 'Your action',
            message:
              'Open this deal and click "Start work" when you begin. When finished, return here and click "Mark work delivered". The requester is waiting for you to start.',
          };
    }

    return deal.requester_id === userId
      ? {
          title: 'Waiting for provider',
          message:
            'Your provider has started work. They must click "Mark work delivered" here when finished. No action is needed from you yet.',
        }
      : {
          title: 'Your action',
          message:
            'Finish the work, then click "Mark work delivered" below. The requester will then have 7 calendar days to review it.',
        };
  }

  if (deal.funding_status === 'delivered') {
    return deal.requester_id === userId
      ? {
          title: 'Your action',
          message:
            'Review the delivery below. Click "Accept delivery and release payout" to finish, or open a dispute within 7 calendar days.',
        }
      : {
          title: 'Waiting for requester',
          message:
            'Your requester must review within 7 calendar days. They can accept delivery or open a dispute. No action is needed from you unless a dispute response is requested.',
        };
  }

  if (deal.funding_status === 'disputed') {
    if (deal.dispute_status === 'awaiting_admin') {
      return {
        title: 'Waiting for administrator',
        message:
          'No participant action is needed while an administrator reviews the dispute.',
      };
    }
    if (
      deal.dispute_status === 'open' &&
      deal.respondent_user_id === userId
    ) {
      return {
        title: 'Your action',
        message:
          'Open the Dispute section below, submit your response, and add any evidence before the response deadline.',
      };
    }
    if (
      deal.dispute_status === 'open' &&
      deal.opener_user_id === userId
    ) {
      return {
        title: 'Waiting for other participant',
        message:
          'The other participant must submit a response. You can add private evidence in the Dispute section.',
      };
    }
    return {
      title: 'Dispute in progress',
      message:
        'Settlement is paused. Open the deal and follow the instructions in the Dispute section.',
    };
  }

  if (
    deal.funding_status === 'payout_pending' ||
    deal.funding_status === 'refund_pending'
  ) {
    return {
      title: 'System processing',
      message:
        'No participant action is needed while settlement is being finalized.',
    };
  }

  if (deal.funding_status === 'paid_out') {
    return deal.requester_id === userId
      ? {
          title: 'Deal complete',
          message:
            'The provider has been paid. You can leave a review below if you have not already.',
        }
      : {
          title: 'Deal complete',
          message: 'The provider payout is complete. No further action is needed.',
        };
  }

  if (deal.funding_status === 'refunded') {
    return {
      title: 'Deal refunded',
      message: 'The deal is closed. No further action is needed.',
    };
  }

  return {
    title: 'Review deal status',
    message: 'Open this deal to review its current status and next step.',
  };
}
