# Reception role (check-in / check-out only, no financials)

| Field | Value |
|---|---|
| **Status** | Implemented |
| **Split with** | `guestFlow`: rules 1-7, 10-12, 12bis, 12ter, 13-15, 17 |
| **Branch** | `feature/reception-role-checkin-only` _(user-managed)_ |
| **Created** | 2026-07-22 |
| **Author** | Adrien |
| **Related PR** | (link once opened) |

> **Reviewed 2026-11-26 (spec reorganization).** Code paths corrected to the current tree (SAS and accounting export now live under `server/src/plugins/`, `client/src/plugins/sas/`; `.js` components are `.jsx`) and relative links re-based for the folder move.

---

## 1. Context

GuestFlow has a fully-built multi-role system (specs/hosting/admin-account-management.md): roles live in the
`user_roles` join table, the server source of truth is `server/src/domains/settings/constants/roles.js`
(`admin`, `accountant`), mirrored client-side in `client/src/constants/roles.js`. Enforcement is
centralized:

- **Server:** a global `requireAuth` → `enforceRoleAccess` chain guards every `/api/*` route
  ([server/src/middleware/enforceRoleAccess.js](https://github.com/adn-dev-adrien/guestFlow/blob/master/server/src/middleware/enforceRoleAccess.js)).
  Today it is hard-coded: `admin` = unrestricted, `accountant` = read-only accounting + self
  endpoints, **any other role → fail-closed 403**.
- **Client:** `ROUTE_ROLES` + `canSeeRoute` filter the sidebar
  ([client/src/constants/roles.js](https://github.com/adn-dev-adrien/guestFlow/blob/master/client/src/constants/roles.js#L36)); an
  `AccountantConfinement` redirect in [client/src/App.jsx](https://github.com/adn-dev-adrien/guestFlow/blob/master/client/src/App.jsx#L694) confines
  non-admins client-side. Routes themselves are **not** individually guarded — hiding a sidebar
  entry is cosmetic; the real enforcement is the server 403 + the confinement redirect.

Adrien wants a collaborator who can **welcome guests on-site** (run the arrival / departure
check-in) **without ever seeing any financial data** (revenue, deposit, balance, total price,
accounting). Both operational surfaces this person needs — the **home page** (today
[client/src/pages/Dashboard.jsx](https://github.com/adn-dev-adrien/guestFlow/blob/master/client/src/pages/Dashboard.jsx), route `/`) and the **Planning**
([client/src/pages/PlanningPage.jsx](https://github.com/adn-dev-adrien/guestFlow/blob/master/client/src/pages/PlanningPage.jsx), route `/planning`, host of
the SAS wizard) — currently **leak financial data**:

- The Dashboard arrivals/departures tables show a **Paiements** column (remaining due, deposit,
  balance) and a caution column ([Dashboard.js:54-56](https://github.com/adn-dev-adrien/guestFlow/blob/master/client/src/pages/Dashboard.jsx#L54)).
- Both pages fetch reservations via `GET /reservations` + `GET /reservations/:id`, whose payloads
  carry the **full finance** (`totalPrice`, `depositAmount/Paid`, `balanceAmount/Paid`,
  `remainingDue`, platform commission, tourist tax, contributions…).

So a genuine restriction needs a new role **plus** a server-side finance-stripped reservation view
(fat backend), not just UI hiding.

## 2. Goal

Adrien can create an **« Accueil »** account (new role `reception`) that logs in to a
**finance-free home page listing only the day's arrivals and departures** and to the **Planning**,
where the person runs the full **arrival / departure SAS** (collecting caution + complement at the
door). That account can **never** reach clients, reservations sheets, finance, accounting, devis,
emails, settings, or any monetary figure beyond *the caution and complement to collect at check-in
/ check-out* — enforced on the server, not just hidden in the UI.

## 3. Functional rules

### 3.4 Planning for reception (`/planning`)

8. Reception runs the **arrival and departure SAS end-to-end** (all steps, incl. caution, complement
   line items, settlement buttons) and commits, exactly like an admin. The SAS payload
   (`GET /reservations/:id/sas`) is already finance-free (caution / options / cleaning price /
   complement / repair prices) — it is served to reception unchanged.
   **Narrowed 2026-08-04, then folded into [reception-sas-today-only.md](reception-sas-today-only.md)**
   (corrected at the 2026-10-27 spec review — the `reception-sas-lock-after-commit.md` spec this
   rule used to cite never existed under that name): only a SAS that has **never been committed**.
   Once `arrivalSasDoneAt` (resp. `departureSasDoneAt`) is set, the planning ✓ is disabled for
   reception and the commit endpoint answers **403 `{ error: 'SAS_LOCKED', reason: 'done' }`** —
   the re-edit of [reopen-completed-sas.md](reopen-completed-sas.md) stays admin-only.
9. Completing a SAS still validates the status flags per specs/sas/arrival-departure-sas.md §3.6
   (arrival → `checkInReady=1` + `checkInDone=1`; departure → `checkOutDone=1`). Reception commits
   set them identically.

### 3.6 Server enforcement (authoritative)
16. **The SAS refund refusal names no refund to reception (audit R25-A2, 2026-11-06).** A reception-only
    commit that would take a mark back past a book refund (reservation-refunds rule 52) answers the same
    409 `REFUND_BLOCKS_UNTICK`, with « Un remboursement bloque ce passage : à voir avec
    l’administrateur. » and no `refundIds`: refund amounts and dates are not door money (rule 12bis).
    Admin keeps the refusal naming each refund. Arrival and departure SAS alike.
    Test: `sas-prepaid-complement.unit.test.js`.
    *Reading of 2026-11-06 (audit R25 verification L1), accepted:* the departure branch is defensive. Its refusal
    needs an end-of-stay complement the departure SAS settled itself, so `departureSasDoneAt` is set and reception's
    SAS lock already answers `done` before the refund guard is reached; only the arrival branch is pinned by the test.

18. **A paid line at the SAS shows no amount to reception and cannot be forced** (added 2026-11-16, loop t7 A7-1; reading of
    pricing-components rules 105 and 107, `sas-offer-complement-lines.md` §4.3). The refusal a SAS commit meets on a paid line it offers or
    removes (409 `OVERPAID`, 409 `LINE_PAID`) is answered to a reception-only requester with the same `code` and « Ligne déjà payée : à voir avec
    l’administrateur. », no `overpaymentTtc`, no `refundCents`: what a line would owe back is not door money (rules 12bis, 16).
    `toReceptionSasCommit` drops `forceOverpayment` and the arrival and departure commits ignore it for a reception-only requester, so the
    refusal cannot be confirmed: nothing is written, no `lineLowered` obligation is opened. The dialog shows the refusal as is and offers no
    « Offrir · X à rembourser » confirmation when the 409 carries no amount. The admin flow is unchanged.
    Test: `reception-sas-paid-line-refusal.unit.test.js`, `ReservationSasDialog.reception-paid-line.test.jsx`.
    > **Reading of 2026-11-16 (stabilisation loop t8, A8-1 / A8-2 / A8-3) — both directions, both commits.** (a) The reverse gesture is
    > held too: an offered paid line whose freed money is owed back right now (an open `lineLowered` obligation, the admin confirmed the
    > trop-perçu) is shown to reception locked offered (`offerLocked`, no toggle) in the arrival and departure previews, and a reception
    > commit that bills it again (« Offert » unticked) answers 409 `LINE_OWED` with the same « Ligne déjà payée : à voir avec
    > l’administrateur. », no amount, nothing written: putting it back to billed would close the administrator's refund decision
    > (`paidLineJudgment.owedBackByKey`, `finish({ holdOwed })`). Keeping it offered goes through; the admin keeps the toggle and the way
    > back of pricing-components rule 109. (b) The reception refusal keeps `overpaymentKeys` — recap keys, no money — and the dialog puts
    > exactly those lines back to billed, as « Garder » does for the admin, so the next « Valider » goes through without guessing which line
    > blocked it. (c) The departure commit is pinned by the suite as the arrival is (offering a paid recalled line: 409 without amount,
    > forced still refused, the unpaid line offered freely).
    > **Reading of 2026-11-16 (stabilisation loop t9, A9-3 / A9-4) — the scope of (a), and its way out.** (a) holds every offered paid line,
    > not only the one whose money was confirmed: while ANY `lineLowered` obligation of the stay is open, every offered paid line is locked
    > for reception (`owedBackByKey` returns every key with note money beyond what its line charges), because billing any of them again takes
    > from the money owed back (the admin's twin un-offer of a line credited to the solde moves the obligation 30 → 10 €). The lock reads the
    > stored line, not the dialog's draft: a reception draft read before the admin offered the line still sees it offered and locked. A
    > reception commit refused 409 `LINE_OWED` names the locked lines' recap keys (`owedKeys`, no amount); the dialog puts exactly those back
    > to offered, so the next « Valider » goes through — the dialog is never stuck on a refusal it cannot read.
    > Tests: `reception-sas-owed-keys` (1), Vitest `ReservationSasDialog.reception-owed-keys` (1).

## 4. Architecture

### 4.1 Server side (`server/src/`)

| Layer | File | T/C | Responsibility in this change |
|---|---|---|---|
| `server/src/domains/reservations/controllers/` | `server/src/plugins/sas/controller.js` | T | `getSas`: when requester is reception-only, embed the reservation through `toReceptionReservationView` (rule 12, fixed 2026-09-07); `stayPayment`/`arrivalPayment` already carry their own reception guards. |
| `server/src/plugins/` | `server/src/plugins/sas/controller.js` | T | _(2026-11-16, rule 18)_ `paidLineAnswer`: a paid-line refusal answered to reception as « Ligne déjà payée : à voir avec l’administrateur. » + `code` + `overpaymentKeys` (no amount); `receptionPlanOptions` locks owed-back paid lines in the previews; both commits pass `holdOwedLines` and ignore `forceOverpayment` for reception; `LINE_OWED` names `owedKeys` (recap keys, no amount) through `runNamingPaidOffers` → `owedOfferKeysOf`, and the plan reads a locked line as stored. |

### 4.2 Client side (`client/src/`)

| Layer | File | T/C | Responsibility in this change |
|---|---|---|---|
| `client/src/components/sas/` | `client/src/plugins/sas/ReservationSasDialog.jsx` | T | Accept `canOpenReservation` / `canOpenClientFiche` (default `true`); hide « Ouvrir la fiche » + the client-name link when false. |

## 5. Data model

See the other half.

## 6. UI / UX

See the other half.

## 7. Test plan

### Client unit tests (vitest)
- [x] `plugins/sas/__tests__/ReservationSasDialog.reception-paid-line.test.jsx` (rule 18,
      2026-11-16) — the refusal reads « Ligne déjà payée : à voir avec l’administrateur. », inline
      and as a toast, with no confirmation; _(2026-11-16, loop t8 A8-2)_ a refusal naming one of two offered lines
      (`overpaymentKeys`) puts only that one back to billed, and the next « Valider » sends the other still offered (2).
- [x] `plugins/sas/__tests__/ReservationSasDialog.reception-owed-keys.test.jsx` (rule 18, 2026-11-16, loop t9 A9-4) — a
      `LINE_OWED` refusal puts exactly the `owedKeys` lines back to offered (1).

## 8. Out of scope

See the other half.

## 9. Open questions

See the other half.
