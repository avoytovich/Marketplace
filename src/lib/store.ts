import { configureStore } from '@reduxjs/toolkit';
import paymentWorkflowReducer from './payments/payment-slice';

export function makeStore() {
  return configureStore({
    reducer: {
      paymentWorkflow: paymentWorkflowReducer,
    },
  });
}

export type AppStore = ReturnType<typeof makeStore>;
export type RootState = ReturnType<AppStore['getState']>;
export type AppDispatch = AppStore['dispatch'];
