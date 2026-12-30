// specs/sas/sas-card-opens-tap-to-pay.md §4.3 — the SAS read serves `onSiteCardApp` from the payment provider and answers without it.

const test = require('node:test');
const assert = require('node:assert/strict');

const Module = require('module');

require('../../sdk/registry').configure({ isActive: () => true, allows: () => true });

const APP = { url: 'qonto://deeplinks?action=charge.payments&organization_slug=acme-1&amount=12.50', accountName: 'ACME' };
const RESERVATION = { id: 1, propertyId: 7, startDate: '2026-07-19', endDate: '2026-07-26', options: [], resources: [], nights: [] };

async function readSas(provider) {
  const model = new Proxy({}, { get: (_, k) => {
    if (k === 'getByIdWithDetails') return () => RESERVATION;
    if (k === 'getSasUpsellOptions') return () => ({ cleaning: {}, bathLinen: {}, bathrobe: {} });
    if (k === 'getBathLinenOfferForReservation' || k === 'getBathrobeOfferForReservation') return () => ({ available: false });
    return () => null;
  } });
  const mocks = {
    '../../domains/reservations/models/reservationsModel': model,
    '../../domains/catalogue/models/linenItemsModel': { list: () => [] },
    '../../domains/settings/models/settingsModel': { read: () => ({ portalCode: '' }) },
    '../../domains/catalogue/models/breakfastModel': { getForReservation: () => ({ applicable: false }) },
    '../../domains/reservations/models/repairAmountsModel': { list: () => [] },
    '../../domains/payments/utils/paymentSettlementService': { listFor: () => [] },
    '../../domains/payments/utils/paymentProviders': { active: () => provider },
  };
  const origRequire = Module.prototype.require;
  Module.prototype.require = function patched(id) {
    return Object.prototype.hasOwnProperty.call(mocks, id) ? mocks[id] : origRequire.call(this, id);
  };
  let controller;
  try {
    delete require.cache[require.resolve('../controller')];
    controller = require('../controller');
  } finally {
    Module.prototype.require = origRequire;
    delete require.cache[require.resolve('../controller')];
  }
  const res = { body: null, status() { return this; }, json(body) { this.body = body; return this; } };
  await controller.getSas({ params: { id: 1 }, query: {}, user: { roles: ['admin'] } }, res);
  return res.body;
}

test('the provider’s address and account name are served as they are', async () => {
  assert.deepEqual((await readSas({ onSiteCardApp: async () => APP })).onSiteCardApp, APP);
});

test('rule 8 — no provider, a provider without the method, or a failing one: null, and the SAS still answers', async () => {
  for (const provider of [null, {}, { onSiteCardApp: async () => { throw new Error('down'); } }]) {
    const body = await readSas(provider);
    assert.equal(body.onSiteCardApp, null);
    assert.equal(body.reservation.id, 1);
  }
});
