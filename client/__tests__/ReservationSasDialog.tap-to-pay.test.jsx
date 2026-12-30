// specs/sas/sas-card-opens-tap-to-pay.md — « CB » opens Tap to Pay with the recap's amount; the commit waits for the answer.
import { act, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';

import { api } from '../../sdk';
import { sasPayload, renderDialog, clickBtn, stayDue } from './sasFixtures';
import { departurePreviewLikeTheServer, previewLikeTheServer } from './sasPreviewFake';

// No other plugin's page or weather block: this suite is about the settlement only (and stays inside the SDK contract).
vi.mock('../../sdk', async (importOriginal) => ({ ...(await importOriginal()), useSlot: () => [], usePlugin: () => false }));

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(api, {
    getReservationSas: vi.fn(),
    previewArrivalSas: vi.fn(),
    previewDepartureSas: vi.fn(),
    commitArrivalSas: vi.fn().mockResolvedValue({ ok: true }),
    getReservationWeatherAlerts: vi.fn().mockResolvedValue({ configured: false, resolved: false, department: null, alerts: [] }),
  });
  vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone)');
  api.previewArrivalSas.mockImplementation(previewLikeTheServer(api));
  api.previewDepartureSas.mockImplementation(departurePreviewLikeTheServer(api));
});

async function openRecap() {
  api.getReservationSas.mockResolvedValue({
    ...sasPayload({ reservation: { cautionReceived: 1, complementAmount: 50 }, cleaning: { included: true, price: null } }),
    onSiteCardApp: { url: 'qonto://deeplinks?x', accountName: 'ACME' },
  });
  renderDialog({ mode: 'arrival' });
  await screen.findByText('Commencer');
  clickBtn('Commencer');
  await screen.findByText('Récapitulatif — complément à percevoir');
}
const commitButton = () => screen.getByRole('button', { name: 'Valider et terminer' });

test('« CB » shows the complement and the account; opening commits nothing and « Valider » waits for the answer', async () => {
  await openRecap();
  clickBtn('CB');
  expect(screen.getByText('À encaisser sur le compte ACME')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('link', { name: 'Ouvrir Tap to Pay' }));
  expect(await screen.findByText(/Paiement de 50,00.€ accepté \?/)).toBeInTheDocument();
  expect(commitButton()).toBeDisabled();
  expect(api.commitArrivalSas).not.toHaveBeenCalled();
  clickBtn('Oui');
  clickBtn('Valider et terminer');
  await waitFor(() => expect(api.commitArrivalSas).toHaveBeenCalledTimes(1));
  expect(api.commitArrivalSas.mock.calls[0][1].complementSettled).toBe(true);
});

test('leaving « CB » drops the pending question', async () => {
  await openRecap();
  clickBtn('CB');
  fireEvent.click(screen.getByRole('link'));
  await screen.findByRole('button', { name: 'Non' });
  clickBtn('Chèque');
  await waitFor(() => expect(commitButton()).toBeEnabled());
  clickBtn('CB');
  expect(screen.getByRole('link', { name: 'Ouvrir Tap to Pay' })).toBeInTheDocument();
});

test('going back keeps the pending question; a new amount drops the answer', async () => {
  api.getReservationSas.mockResolvedValue({
    ...sasPayload({ reservation: { cautionReceived: 1, complementAmount: 50 } }),
    onSiteCardApp: { url: 'qonto://deeplinks?x', accountName: 'ACME' },
  });
  renderDialog({ mode: 'arrival' });
  await screen.findByText('Commencer');
  clickBtn('Commencer');
  fireEvent.click(await screen.findByRole('button', { name: 'Non merci' }));
  await screen.findByRole('button', { name: 'Valider et terminer' });
  clickBtn('CB');
  fireEvent.click(screen.getByRole('link'));
  await screen.findByRole('button', { name: 'Oui' });

  clickBtn('Précédent');
  fireEvent.click(await screen.findByRole('button', { name: 'Non merci' }));
  expect(await screen.findByRole('button', { name: 'Oui' })).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: 'Valider et terminer' })).toBeDisabled();
  clickBtn('Oui');

  clickBtn('Précédent');
  fireEvent.click(await screen.findByRole('button', { name: 'Ajouter le ménage' }));
  expect(await screen.findByRole('link', { name: 'Ouvrir Tap to Pay' })).toBeInTheDocument();
  expect(screen.queryByText(/Paiement accepté/)).not.toBeInTheDocument();
  expect(screen.getByText(/^130,00/)).toBeInTheDocument();
});

const CARD_APP = { onSiteCardApp: { url: 'qonto://deeplinks?x', accountName: 'ACME' } };
const openTapToPay = (link) => fireEvent.click(link);
async function openArrival(over) {
  api.getReservationSas.mockResolvedValue({
    ...sasPayload({ reservation: { cautionReceived: 1, complementAmount: 50 }, cleaning: { included: true, price: null }, ...over }), ...CARD_APP,
  });
  renderDialog({ mode: 'arrival' });
  await screen.findByText('Commencer');
  clickBtn('Commencer');
  await screen.findByText(/^Récapitulatif — /);
  await waitFor(() => expect(screen.getAllByRole('button', { name: 'CB' })[0]).toBeEnabled());
}

test('one payment for the stay and the complement shows their total', async () => {
  await openArrival({ stayPayment: stayDue() });
  clickBtn('CB');
  expect(within(screen.getByText('À encaisser sur le compte ACME').parentElement).getByText(/^530,00/)).toBeInTheDocument();
});

test('two separate « CB » keep their own amount and answer: « Valider » waits for both', async () => {
  await openArrival({ stayPayment: stayDue() });
  clickBtn('Régler séparément');
  for (const button of screen.getAllByRole('button', { name: 'CB' })) fireEvent.click(button);
  const amounts = screen.getAllByText('À encaisser sur le compte ACME').map((label) => label.nextSibling.textContent.replace(/\s/g, ' '));
  expect(amounts.sort()).toEqual(['480,00 €', '50,00 €']);

  const links = screen.getAllByRole('link', { name: 'Ouvrir Tap to Pay' });
  openTapToPay(links[0]);
  await screen.findByRole('button', { name: 'Oui' });
  openTapToPay(screen.getByRole('link', { name: 'Ouvrir Tap to Pay' }));
  await waitFor(() => expect(screen.getAllByRole('button', { name: 'Oui' })).toHaveLength(2));
  fireEvent.click(screen.getAllByRole('button', { name: 'Oui' })[1]);
  expect(screen.getByText(/Paiement accepté/)).toBeInTheDocument();
  expect(commitButton()).toBeDisabled();
  clickBtn('Oui');
  expect(screen.getAllByText(/Paiement accepté/)).toHaveLength(2);
  expect(commitButton()).toBeEnabled();
});

test('a complement already paid is not asked again', async () => {
  await openArrival({ reservation: { cautionReceived: 1, complementAmount: 50, complementPaid: 1 }, stayPayment: stayDue(), arrivalPayment: { complementOpen: false, group: null } });
  for (const button of screen.getAllByRole('button', { name: 'CB' })) fireEvent.click(button);
  expect(screen.getAllByText('À encaisser sur le compte ACME')).toHaveLength(1);
  expect(screen.getByText('À encaisser sur le compte ACME').nextSibling).toHaveTextContent(/^480,00/);
});

test('a recompute that fails leaves no amount and no address', async () => {
  api.getReservationSas.mockResolvedValue({ ...sasPayload({ reservation: { cautionReceived: 1, complementAmount: 50 } }), ...CARD_APP });
  renderDialog({ mode: 'arrival' });
  await screen.findByText('Commencer');
  clickBtn('Commencer');
  fireEvent.click(await screen.findByRole('button', { name: 'Non merci' }));
  await screen.findByRole('button', { name: 'Valider et terminer' });
  clickBtn('CB');
  clickBtn('Précédent');
  let fail;
  api.previewArrivalSas.mockImplementation(() => new Promise((_, reject) => { fail = reject; }));
  fireEvent.click(await screen.findByRole('button', { name: 'Ajouter le ménage' }));
  await waitFor(() => expect(fail).toBeDefined());
  const amount = () => screen.getByText('À encaisser sur le compte ACME').nextSibling;
  expect(amount()).toHaveTextContent(/^—$/);
  await act(async () => { fail(Object.assign(new Error('Service indisponible'), { status: 503 })); });
  expect(amount()).toHaveTextContent(/^—$/);
  expect(screen.queryByRole('link', { name: 'Ouvrir Tap to Pay' })).not.toBeInTheDocument();
});

test('the departure shows its grand total, and its commit waits for the answer', async () => {
  api.getReservationSas.mockResolvedValue({ ...sasPayload({ reservation: { cautionAmount: 0 }, extinguisherCheck: false }), ...CARD_APP });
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
  expect(screen.getByText('À encaisser sur le compte ACME').nextSibling).toHaveTextContent(/^80,00/);
  openTapToPay(screen.getByRole('link', { name: 'Ouvrir Tap to Pay' }));
  await screen.findByRole('button', { name: 'Oui' });
  expect(commitButton()).toBeDisabled();
});
