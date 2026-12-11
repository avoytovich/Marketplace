# Polish Marketplace Payment Provider Evaluation

**Status:** The user selected Stripe Connect as the preferred test integration
target on 2026-12-11. This is not approval for live payments or confirmation
that Stripe has approved the production funds flow.

**Reviewed:** 2026-12-10

## Requirements used for comparison

The approved marketplace payment specification requires a Polish PLN flow
with requester pay-ins, provider onboarding/KYC, platform commission, delayed
provider payout, full refunds, dispute handling, signed webhooks, and safe
reconciliation. It also requires legal/accounting review before live payments.

No public documentation can determine whether a provider will contract with
BuySellHub, approve this exact use case, support the required Polish payment
methods, or offer commercially viable pricing. Those points require written
confirmation and onboarding by the provider.

## Comparison

| Provider | Relevant documented capabilities | Gaps and conditions | Fit |
| --- | --- | --- | --- |
| **Mangopay** | Its e-wallet model is built for platforms mediating between payers and recipients. Wallets can hold funds, move money between users, and deduct fees. Its documentation lists PLN among supported API currencies and lists a domestic PLN payout rail. It identifies itself as a licensed EMI. | Its docs say payment methods and features depend on the platform contract and may need activation. Confirm PLN requester pay-in methods, provider verification, hold limits, refunds, webhook coverage, chargeback liability, and all fees during onboarding. Access to the full API guides requires sales onboarding. | **Recommended for qualification:** closest public match to a wallet-based marketplace hold/release flow. Do not integrate until Mangopay confirms the complete PLN flow and approves the business model. |
| **Adyen for Platforms** | Documents platform user verification, payment splits between provider balance accounts and the platform's liable account, holding users' funds, and managed/custom payouts. Poland is listed as a supported user country. | Custom payout and settlement configuration requires an Adyen account manager and contract setup. Confirm the exact hold duration and release semantics, PLN pay-in/payout support, liability for refunds/chargebacks, and commercial minimums. | Strong alternative, especially if Mangopay cannot contract or confirm PLN pay-ins. More account-manager/configuration-led. |
| **Stripe Connect** | Separate charges and transfers are documented for Poland. Stripe Checkout can host requester payment; Connect supports transfers to connected accounts and hosted onboarding. A standard Stripe account can use test mode. | The charge is on the platform account; the platform balance bears Stripe fees, refunds, and chargebacks. Stripe does not provide escrow. Funds segregation is private preview and Poland is not listed as an available country. Manual payouts to connected accounts are limited to **90 days** outside Thailand and the United States. Confirm whether Stripe permits the intended duration for funds retained in the platform balance, and obtain Polish legal/accounting approval. | **Selected by the user for test integration.** Production suitability remains unconfirmed because funds are not segregated in Poland and the platform assumes significant balance, refund, and dispute risk. |
| **PayU Europe** | Public Europe documentation describes buyer pay-ins, payment notifications, refunds, and payouts from the merchant's PayU balance to the merchant's bank account or card. | Public documentation reviewed did not establish marketplace provider onboarding, multi-party split/ledger accounts, or holding and releasing funds to individual providers. Request a written marketplace-product confirmation before treating it as a fit. | Strong local pay-in candidate, but not verified for this marketplace settlement model. |

## Selected test target: Stripe Connect

The user selected **Stripe Connect** after Adyen for Platforms account signup
was unavailable. Stripe documents self-service account registration and a
test mode. The proposed test flow is Stripe-hosted Checkout with separate
charges and transfers: charge the requester on the platform, then transfer
the provider amount to a connected account only after the approved acceptance
or timeout transition. The platform retains the commission.

This is not escrow. Before any production payment use, Stripe and qualified
Polish legal/accounting reviewers must confirm the platform may retain the
funds in its ordinary Stripe balance for the complete delivery and dispute
period. Stripe's funds-segregation feature is private preview and Poland is
not listed as an available country, so this implementation must not claim
funds are protected from other platform balance activity.

Stripe documents that separate charges and transfers make the platform
responsible for Stripe fees, refunds, and chargebacks. A connected-account
transfer and the later bank payout are separate states; completion must not
be recorded until the configured payout flow is confirmed. Manual payouts
to connected accounts have a 90-day limit in Poland. The implementation and
legal review must establish whether that limit affects the proposed funds
retention or payout schedule before live use.

Before any live payment use, obtain written confirmation for all of the
following:

1. A Polish platform can be onboarded for this services marketplace and
   commission model.
2. Requesters can pay in PLN using the required methods, and providers can
   receive PLN payouts to verified Polish bank accounts.
3. Stripe permits the platform to retain requester funds in its ordinary
   balance for the complete delivery and dispute timeline, and the proposed
   payout schedule complies with Stripe's holding-period limits.
4. The configured Connect account and hosted onboarding flow support provider
   verification, signed webhooks, idempotent transfers/refunds, reconciliation,
   and the chargeback responsibilities required by this flow.
5. The negotiated processing, payout, refund, and chargeback costs can be
   absorbed by the platform's 10% commission.
6. Qualified Polish legal/accounting review approves the custody/settlement
   arrangement, consumer terms, commission/VAT treatment, and evidence
   retention.

Do not accept live payments or configure production credentials until Stripe
approves the account, all required capabilities and currency methods are
confirmed, and the commercial/legal gates are cleared. Mangopay remains an
alternative if Stripe cannot approve or support the required funds flow.

Pricing was not compared: provider marketplace pricing is contract-specific
and must be requested from each shortlisted provider.

## Sources

- [Mangopay e-wallet system](https://docs.mangopay.com/guides/e-wallet-system.md)
- [Mangopay currency coverage](https://docs.mangopay.com/guides/currencies.md)
- [Mangopay PLN payout rails](https://docs.mangopay.com/guides/payouts.md)
- [Mangopay onboarding guide](https://docs.mangopay.com/onboarding.md)
- [Adyen for Platforms](https://docs.adyen.com/platforms/)
- [Adyen platform process payments and splits](https://docs.adyen.com/platforms/process-payments/)
- [Adyen payment link API and split parameter](https://docs.adyen.com/api-explorer/Checkout/latest/post/paymentLinks)
- [Adyen split refund instructions](https://docs.adyen.com/platforms/online-payments/split-transactions/split-refunds/)
- [Adyen account and balance structure](https://docs.adyen.com/platforms/account-structure-resources/)
- [Adyen custom payouts](https://docs.adyen.com/platforms/custom-payouts/)
- [Adyen custom settlement delay](https://docs.adyen.com/platforms/custom-payouts/configure-settlement-delay)
- [Adyen platform user verification](https://docs.adyen.com/platforms/verification-overview/)
- [Adyen secure webhooks and HMAC signatures](https://docs.adyen.com/development-resources/webhooks/secure-webhooks/)
- [Adyen on-demand payouts](https://docs.adyen.com/platforms/custom-payouts/on-demand-payouts/)
- [Adyen Transfers API](https://docs.adyen.com/api-explorer/transfers/latest/post/transfers)
- [Adyen platform onboarding and test-account prerequisites](https://docs.adyen.com/platforms/get-started/)
- [Stripe Connect hosted Checkout and separate charges/transfers](https://docs.stripe.com/connect/separate-charges-and-transfers.md?platform=web&integration=checkout&ui=stripe-hosted)
- [Stripe Connect platform onboarding guide](https://docs.stripe.com/connect/interactive-platform-guide)
- [Stripe manual payouts and holding-period limits](https://docs.stripe.com/connect/manual-payouts)
- [Stripe funds segregation availability and limitations](https://docs.stripe.com/connect/funds-segregation)
- [Stripe connected-account payout management](https://docs.stripe.com/connect/manage-connected-account-payouts)
- [Stripe test account registration](https://dashboard.stripe.com/register)
- [Stripe manual payouts and holding-period limits](https://docs.stripe.com/connect/manual-payouts)
- [PayU Europe services overview](https://developers.payu.com/europe/docs/)
- [PayU Europe payouts](https://developers.payu.com/europe/docs/payouts/)
- [PayU Europe payment flow](https://developers.payu.com/europe/docs/payment-flows/)
