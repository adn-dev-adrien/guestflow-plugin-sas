// specs/sas/sas-card-opens-tap-to-pay.md — « CB » opens Tap to Pay with the recap's amount; the commit waits for the answer.
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { vi } from 'vitest';

import { reservationsApi } from '../../../services/reservationsApi';
import { sasPayload, renderDialog, clickBtn } from './sasFixtures';
import { previewLikeTheServer } from './sasPreviewFake';

const api = { ...reservationsApi };

vi.mock('../../../hooks/usePlugins', () => ({ usePlugin: () => true }));
vi.mock('../../../services/reservationsApi', () => ({
  reservationsApi: {
    getReservationSas: vi.fn(),
    previewArrivalSas: vi.fn(),
    previewDepartureSas: vi.fn(),
    commitArrivalSas: vi.fn().mockResolvedValue({ ok: true }),
    commitDepartureSas: vi.fn().mockResolvedValue({ ok: true }),
    getReservationWeatherAlerts: vi.fn().mockResolvedValue({ configured: false, resolved: false, department: null, alerts: [] }),
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone)');
  api.previewArrivalSas.mockImplementation(previewLikeTheServer(api));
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
  expect(commitButton()).toBeDisabled();
  clickBtn('Oui');

  clickBtn('Précédent');
  fireEvent.click(await screen.findByRole('button', { name: 'Ajouter le ménage' }));
  expect(await screen.findByRole('link', { name: 'Ouvrir Tap to Pay' })).toBeInTheDocument();
  expect(screen.queryByText(/Paiement accepté/)).not.toBeInTheDocument();
  expect(screen.getByText(/^130,00/)).toBeInTheDocument();
});
