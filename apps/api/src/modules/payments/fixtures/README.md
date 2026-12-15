# Novac fixtures

Shaped exactly like the examples on developer.novacpayment.com (see PAYMENTS.md §3.1 for the page each comes from), with every value fake: no keys, no real names, accounts or phone numbers. `webhook-card.json` matches a real test-card payment (15 Dec), with ids and personal data replaced. The others are **not** recorded test-mode responses yet; replace each with a real one (personal data removed) once a test-mode call has been made, and fix `novac.ts` if a field differs.
