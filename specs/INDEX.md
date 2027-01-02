# Specs — index

The specs of what this repository does: the spec answers *why*, the code answers *what*. Paths and method are those of
GuestFlow ([specs/README.md](https://github.com/adn-dev-adrien/guestFlow/blob/master/specs/README.md)); a spec cited but absent here is one of GuestFlow.
Paths `server/src/plugins/…` and `client/src/plugins/…` are where GuestFlow lays this repository.

## linen

- `sas-bath-linen-upsell` — Arrival SAS offers bath linen (per person) when not booked and adds it as a fiche option; payment is settled at the recap, never deferred as a parallel end-of-stay line. Code: `server/src/plugins/sas/controller.js`, `server/src/domains/reservations/models/reservationsModel.js`.

## options

- `breakfast-offer-price-server-side` — The SAS breakfast offer price/total is computed by the server, not React. Code: `server/src/domains/reservations/utils/sasOptionSale.js`, `server/src/plugins/sas/controller.js`.

## payments

- `single-payment-at-check-in` — stay and complement settled in one gesture at check-in, grouped as one arrival payment. Code: `server/src/domains/pricing/utils/arrivalPaymentGroup.js`, `server/src/plugins/sas/`.

## platforms

- `airbnb-no-checkout-chores` — platform setting « Sans corvées de départ »: the arrival SAS never offers a checkout chore on such a platform. Code: `server/src/domains/calendar/controllers/platformsController.js`, `client/src/plugins/sas/ReservationSasDialog.jsx`.

## sas

- `arrival-departure-sas` — guided arrival/departure wizard: pages, caution, options, linen, cleaning, single commit, history audit. The `sas` plugin owns routes; core commits. Code: `server/src/plugins/sas/controller.js`, `client/src/plugins/sas/ReservationSasDialog.jsx`.
- `reception-role-checkin-only` — "Accueil" role: finance-free home, Planning and SAS only, no financial reads. Code: `server/src/domains/reservations/utils/receptionView.js`, `client/src/constants/receptionSasLock.js`.
- `reception-sas-today-only` — reception commits a SAS only on its day and only once; server refuses the rest, admins unaffected. Code: `server/src/plugins/sas/controller.js`, `client/src/constants/receptionSasLock.js`.
- `reopen-completed-sas` — green check reopens the wizard pre-filled; re-commit is idempotent (no duplicate lines, no doubled amount). Code: `server/src/plugins/sas/controller.js`, `client/src/plugins/sas/ReservationSasDialog.jsx`.
- `sas-hide-settled-steps` — caution page hidden once received, ménage page hidden when cleaning already included; reminder moves to recap. Code: `client/src/plugins/sas/ReservationSasDialog.jsx`, `server/src/plugins/sas/controller.js`.
- `sas-departure-mode-param` — SAS read carries `?mode=arrival|departure` so a ménage already sold is not re-asked at check-out. Code: `server/src/plugins/sas/controller.js`, `client/src/services/reservationsApi.js`.
- `sas-arrival-total-server-side` — arrival recap lines, total and one-gesture-or-two decision come from the server preview, same code as the commit. Code: `server/src/plugins/sas/arrivalRecap.js`, `server/src/domains/reservations/utils/arrivalSasPlan.js`.
- `sas-departure-recap-server-side` — check-out recap lines, totals and settlement ask computed by the server, same code as the commit. Code: `server/src/plugins/sas/departureRecap.js`, `server/src/domains/reservations/utils/departureSasPlan.js`.
- `sas-recap-payment-buttons` — recap settles through single-select buttons: CB, Chèque (with its planned bank date), Payé en liquide (caisse interne), En fin de séjour (arrival only). Code: `client/src/plugins/sas/ReservationSasDialog.jsx`.
- `sas-offer-complement-lines` — operator offers any billable recap line (geste commercial): 0 €, real price struck through, one input. Code: `client/src/plugins/sas/OfferableLine.jsx`, `server/src/plugins/sas/controller.js`.
- `sas-upsells-activate-catalogue-option` — ménage and linge de toilette added in the SAS become the real catalogue option, still collected in the arrival complement. Code: `server/src/domains/reservations/utils/sasOptionSale.js`.
- `sas-breakfast-and-catering-upsell` — sell breakfast (chosen mornings) and catering at end of check-in; becomes a real reservation line in the complement. Code: `client/src/plugins/sas/ReservationSasDialog.jsx`, `server/src/domains/reservations/utils/sasOptionSale.js`.
- `sas-breakfast-milk-and-food` — breakfast step adds milk, viennoiseries and cereal counts; time shown large; counts on planning breakfast card. Code: `client/src/plugins/sas/ReservationSasDialog.jsx`, `server/src/domains/catalogue/models/breakfastModel.js`.
- `collect-stay-payment-at-check-in` — arrival SAS collects the stay's acompte and solde (direct channel only); the 2026-08-30 unified one-payment settlement is in `single-payment-at-check-in`. Code: `client/src/plugins/sas/ReservationSasDialog.jsx` (recap), `server/src/domains/reservations/models/reservationsModel.js`.
