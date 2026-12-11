import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

export interface CheckoutPrice {
  currency: 'PLN';
  offer_amount: string;
  commission_amount: string;
  total_amount: string;
  provider_payout: string;
}

export interface SimulationCheckout {
  attempt_id: number;
  proposal_id: number;
  expires_at: string;
  price: CheckoutPrice;
}

export interface PaymentRecord {
  transaction_id: number;
  requester_id: number;
  provider_id: number;
  amount: string;
  commission_amount: string;
  total_amount: string;
  currency: string;
  funding_status: string;
  work_status: string;
  work_started_at: string | null;
  delivered_at: string | null;
  delivery_deadline_at: string | null;
  review_deadline_at: string | null;
  dispute_id: number | null;
  dispute_status: string | null;
  opener_user_id: number | null;
  opener_reason: string | null;
  respondent_user_id: number | null;
  respondent_response: string | null;
  response_deadline_at: string | null;
  psp_provider: string | null;
}

interface PaymentWorkflowState {
  checkoutStatus:
    | 'idle'
    | 'starting'
    | 'awaiting_outcome'
    | 'submitting_outcome';
  checkout: SimulationCheckout | null;
  transaction: PaymentRecord | null;
  error: string | null;
}

const initialState: PaymentWorkflowState = {
  checkoutStatus: 'idle',
  checkout: null,
  transaction: null,
  error: null,
};

const paymentSlice = createSlice({
  name: 'paymentWorkflow',
  initialState,
  reducers: {
    checkoutStarted(state) {
      state.checkoutStatus = 'starting';
      state.checkout = null;
      state.error = null;
    },
    checkoutRestored(state, action: PayloadAction<SimulationCheckout | null>) {
      state.checkout = action.payload;
      state.checkoutStatus = action.payload ? 'awaiting_outcome' : 'idle';
      state.error = null;
    },
    checkoutOutcomeStarted(state) {
      state.checkoutStatus = 'submitting_outcome';
      state.error = null;
    },
    checkoutCleared(state) {
      state.checkoutStatus = 'idle';
      state.checkout = null;
      state.error = null;
    },
    paymentTransactionLoaded(
      state,
      action: PayloadAction<PaymentRecord | null>
    ) {
      state.transaction = action.payload;
    },
    paymentWorkflowFailed(state, action: PayloadAction<string>) {
      state.checkoutStatus = state.checkout ? 'awaiting_outcome' : 'idle';
      state.error = action.payload;
    },
  },
});

export const {
  checkoutStarted,
  checkoutRestored,
  checkoutOutcomeStarted,
  checkoutCleared,
  paymentTransactionLoaded,
  paymentWorkflowFailed,
} = paymentSlice.actions;

export default paymentSlice.reducer;
