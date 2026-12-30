// specs/sas/sas-card-opens-tap-to-pay.md rule 10 — the `sas.card` slot, with no real plugin: the contribution gets the recap's amount for
// each « CB »; a « pending » status holds the commit, another amount or method drops it.
import { act, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi } from 'vitest';

import { api } from '../../sdk';
import { sasPayload, renderDialog, clickBtn, stayDue } from './sasFixtures';
import { departurePreviewLikeTheServer, previewLikeTheServer } from './sasPreviewFake';

const euros = (amount) => `${amount.toFixed(2).replace('.', ',')} €`;
const FakeCard = ({ data, amount, disabled, status, onStatus, onRefuse }) => (
  <div data-testid="card">
    <p>{data.label}</p>
    <p data-testid="amount">{disabled ? '—' : euros(amount)}</p>
    {status === 'accepted' && <p>Collecté</p>}
    {!status && <button type="button" disabled={disabled} onClick={() => onStatus('pending')}>Collecter</button>}
    {status === 'pending' && <><button type="button" onClick={() => onStatus('accepted')}>Accepté</button><button type="button" onClick={onRefuse}>Refusé</button></>}
  </div>
);
const mockSlots = { 'sas.card': [{ key: 'silent', pluginId: 'silent', Component: () => <p>Jamais</p> }, { key: 'card', pluginId: 'fake-card', Component: FakeCard }] };
vi.mock('../../sdk', async (importOriginal) => ({ ...(await importOriginal()), useSlot: (name) => mockSlots[name] || [], usePlugin: () => false }));

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(api, {
    getReservationSas: vi.fn(),
    previewArrivalSas: vi.fn(),
    previewDepartureSas: vi.fn(),
    patchExtraLine: vi.fn(),
    commitArrivalSas: vi.fn().mockResolvedValue({ ok: true }),
    getReservationWeatherAlerts: vi.fn().mockResolvedValue({ configured: false, resolved: false, department: null, alerts: [] }),
  });
  api.previewArrivalSas.mockImplementation(previewLikeTheServer(api));
  api.previewDepartureSas.mockImplementation(departurePreviewLikeTheServer(api));
});

const CARD = { pluginData: { silent: { available: true }, 'fake-card': { card: { label: 'Lecteur' } } } };
const PLAIN = { reservation: { cautionReceived: 1, complementAmount: 50 }, cleaning: { included: true, price: null } };
const commitButton = () => screen.getByRole('button', { name: 'Valider et terminer' });
const amounts = () => screen.getAllByTestId('amount').map((el) => el.textContent);
const buttons = (name) => screen.getAllByRole('button', { name });

async function openArrival(over, extra = CARD) {
  api.getReservationSas.mockResolvedValue({ ...sasPayload({ ...PLAIN, ...over }), ...extra });
  renderDialog({ mode: 'arrival' });
  await screen.findByText('Commencer');
  clickBtn('Commencer');
  await screen.findByText(/^Récapitulatif — /);
  await waitFor(() => expect(buttons('CB')[0]).toBeEnabled());
}
async function openWithCleaningStep() {
  api.getReservationSas.mockResolvedValue({ ...sasPayload({ reservation: PLAIN.reservation }), ...CARD });
  renderDialog({ mode: 'arrival' });
  await screen.findByText('Commencer');
  clickBtn('Commencer');
  fireEvent.click(await screen.findByRole('button', { name: 'Non merci' }));
  await screen.findByRole('button', { name: 'Valider et terminer' });
  clickBtn('CB');
}

test('« CB » draws the contribution with its data and amount; « pending » holds the commit until « accepted »', async () => {
  await openArrival();
  expect(screen.queryByTestId('card')).not.toBeInTheDocument();
  clickBtn('CB');
  expect(screen.getByText('Lecteur')).toBeInTheDocument();
  expect(screen.queryByText('Jamais')).not.toBeInTheDocument();
  expect(amounts()).toEqual(['50,00 €']);
  expect(commitButton()).toBeEnabled();
  clickBtn('Collecter');
  expect(commitButton()).toBeDisabled();
  expect(api.commitArrivalSas).not.toHaveBeenCalled();
  clickBtn('Accepté');
  clickBtn('Valider et terminer');
  await waitFor(() => expect(api.commitArrivalSas).toHaveBeenCalledTimes(1));
  expect(api.commitArrivalSas.mock.calls[0][1].complementSettled).toBe(true);
});

test('no plugin offers a card: « CB » commits as before', async () => {
  await openArrival({}, {});
  clickBtn('CB');
  expect(screen.queryByTestId('card')).not.toBeInTheDocument();
  expect(commitButton()).toBeEnabled();
});

test('a refusal, or another method, drops the status and frees the commit', async () => {
  await openArrival();
  clickBtn('CB');
  clickBtn('Collecter');
  clickBtn('Refusé');
  expect(screen.queryByTestId('card')).not.toBeInTheDocument();
  expect(buttons('CB')[0]).toHaveAttribute('aria-pressed', 'false');
  expect(commitButton()).toBeEnabled();
  clickBtn('CB');
  clickBtn('Collecter');
  clickBtn('Chèque');
  await waitFor(() => expect(commitButton()).toBeEnabled());
  clickBtn('CB');
  expect(screen.getByRole('button', { name: 'Collecter' })).toBeInTheDocument();
});

test('going back keeps the status; a new amount drops it', async () => {
  await openWithCleaningStep();
  clickBtn('Collecter');
  clickBtn('Précédent');
  fireEvent.click(await screen.findByRole('button', { name: 'Non merci' }));
  expect(await screen.findByRole('button', { name: 'Accepté' })).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: 'Valider et terminer' })).toBeDisabled();
  clickBtn('Accepté');

  clickBtn('Précédent');
  fireEvent.click(await screen.findByRole('button', { name: 'Ajouter le ménage' }));
  expect(await screen.findByRole('button', { name: 'Collecter' })).toBeInTheDocument();
  expect(amounts()).toEqual(['130,00 €']);
});

test('one payment for the stay and the complement gets their total', async () => {
  await openArrival({ stayPayment: stayDue() });
  clickBtn('CB');
  expect(amounts()).toEqual(['530,00 €']);
});

test('two separate « CB » keep their own amount and status: « Valider » waits for both', async () => {
  await openArrival({ stayPayment: stayDue() });
  clickBtn('Régler séparément');
  for (const button of buttons('CB')) fireEvent.click(button);
  expect(amounts().sort()).toEqual(['480,00 €', '50,00 €']);
  for (const button of buttons('Collecter')) fireEvent.click(button);
  fireEvent.click(buttons('Accepté')[1]);
  expect(screen.getByText('Collecté')).toBeInTheDocument();
  expect(commitButton()).toBeDisabled();
  clickBtn('Accepté');
  expect(commitButton()).toBeEnabled();
});

test('a complement already paid is not asked again', async () => {
  await openArrival({ reservation: { ...PLAIN.reservation, complementPaid: 1 }, stayPayment: stayDue(), arrivalPayment: { complementOpen: false, group: null } });
  for (const button of buttons('CB')) fireEvent.click(button);
  expect(amounts()).toEqual(['480,00 €']);
});

test('while the recap recomputes, and after a failed recompute, the contribution is disabled', async () => {
  await openWithCleaningStep();
  clickBtn('Précédent');
  let fail;
  api.previewArrivalSas.mockImplementation(() => new Promise((_, reject) => { fail = reject; }));
  fireEvent.click(await screen.findByRole('button', { name: 'Ajouter le ménage' }));
  await waitFor(() => expect(fail).toBeDefined());
  expect(amounts()).toEqual(['—']);
  await act(async () => { fail(Object.assign(new Error('Service indisponible'), { status: 503 })); });
  expect(amounts()).toEqual(['—']);
});

test('the departure hands its grand total, and its commit waits too', async () => {
  api.getReservationSas.mockResolvedValue({ ...sasPayload({ reservation: { cautionAmount: 0 }, extinguisherCheck: false }), ...CARD });
  renderDialog({ mode: 'departure' });
  await screen.findByText('Commencer');
  clickBtn('Commencer');
  await screen.findByText(/fait correctement/);
  clickBtn('Pas OK');
  await screen.findByText(/sont-ils tous là/);
  clickBtn('Oui');
  await screen.findByText(/Clés du logement récupérées/);
  clickBtn('Oui');
  await screen.findByText(/Total à percevoir : 80,00/);
  clickBtn('CB');
  expect(amounts()).toEqual(['80,00 €']);
  clickBtn('Collecter');
  expect(commitButton()).toBeDisabled();
});

test('a sale collected now: the older amount is not offered while the line moves, nor when the SAS read after it fails', async () => {
  const staySales = {
    title: 'Ventes du séjour — au départ', groups: [], totalCents: 800, dueCents: 800,
    lines: [{ ref: 'option:1', label: 'Vente', totalCents: 800, statusLabel: 'À payer au départ', sourceLabel: 'Fiche', block: 'due' }],
  };
  await openArrival({ staySales });
  clickBtn('CB');
  expect(amounts()).toEqual(['50,00 €']);
  let moved;
  api.patchExtraLine.mockImplementation(() => new Promise((resolve) => { moved = resolve; }));
  api.getReservationSas.mockRejectedValue(new Error('Réseau indisponible'));
  const previews = api.previewArrivalSas.mock.calls.length;
  let answer;
  api.previewArrivalSas.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
  fireEvent.click(await screen.findByRole('button', { name: 'Percevoir maintenant' }));
  await waitFor(() => expect(amounts()).toEqual(['—']));
  await act(async () => { moved({}); });
  await waitFor(() => expect(api.previewArrivalSas.mock.calls.length).toBe(previews + 1));
  expect(answer).toBeDefined();
  expect(amounts()).toEqual(['—']);
});

test('the plugin stops offering its card while a status is pending: the commit is freed', async () => {
  let refresh;
  mockSlots['sas.arrival.steps'] = [{ key: 'refresher', pluginId: 'fake-step', title: 'Relire', isShown: () => true, Component: ({ onRefresh }) => { refresh = onRefresh; return <p>Étape</p>; } }];
  try {
    api.getReservationSas.mockResolvedValue({ ...sasPayload(PLAIN), ...CARD });
    renderDialog({ mode: 'arrival' });
    await screen.findByText('Commencer');
    clickBtn('Commencer');
    await screen.findByText('Étape');
    clickBtn('Suivant');
    await screen.findByRole('button', { name: 'Valider et terminer' });
    clickBtn('CB');
    clickBtn('Collecter');
    expect(commitButton()).toBeDisabled();
    clickBtn('Précédent');
    await screen.findByText('Étape');
    api.getReservationSas.mockResolvedValue(sasPayload(PLAIN));
    await act(async () => { await refresh(); });
    clickBtn('Suivant');
    await screen.findByRole('button', { name: 'Valider et terminer' });
    await waitFor(() => expect(commitButton()).toBeEnabled());
    expect(buttons('CB')[0]).toHaveAttribute('aria-pressed', 'true');
  } finally { delete mockSlots['sas.arrival.steps']; }
});
