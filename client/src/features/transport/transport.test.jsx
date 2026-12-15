import { describe, it, expect, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp } from '../../test/render.jsx';
import { mockApi, ok } from '../../test/mockApi.js';
import { countByStatus, sortBuses } from './transport.js';

// Leaflet needs a real browser layout; the map is replaced by a list of what it would draw.
vi.mock('./components/TransportMapInner.jsx', () => ({
  default: ({ buses, onSelectBus, tripShape }) => (
    <div data-testid="map" data-shape={tripShape?.length ?? 0}>
      {buses.filter((b) => b.location).map((b) => (
        <button key={b.tripId} type="button" onClick={() => onSelectBus(b.tripId)}>
          {`marker ${b.plateNumber}`}
        </button>
      ))}
    </div>
  ),
}));

const ID = (n) => String(n).padStart(24, 'a');
const recent = () => new Date(Date.now() - 8_000).toISOString();
const route = (n, name, stops = []) => ({ id: ID(n), name, origin: null, destination: null, distanceKm: 18, estimatedMinutes: 40, stops });
const stop = (n, name, sequence) => ({ id: ID(n), name, lat: 16.2 + n / 1000, lng: 80.6, sequence });
const bus = (n, status, over = {}) => ({
  tripId: ID(n), busId: ID(n + 50), routeId: ID(1), plateNumber: `AP07 TA ${1000 + n}`, routeName: 'Tenali → Vignan',
  startPoint: 'Tenali', destination: 'Vignan', location: { lat: 16.25, lng: 80.63 }, accuracyM: 10, speedKmh: status === 'running' ? 32 : 0,
  heading: null, lastFixAt: recent(), gps: status === 'offline' ? 'stale' : 'live', status, ...over,
});
const network = () => ok({ routes: [route(1, 'Tenali → Vignan', [stop(11, 'Market', 1), stop(12, 'Bus Stand', 2)]), route(2, 'Guntur → Vignan')], stops: [], upstream: 'ok', fetchedAt: recent() });
const live = (buses, upstream = 'ok') => ok({ buses, staleAfterSeconds: 120, upstream, fetchedAt: recent() });

describe('Campus Transport', () => {
  it('shows live buses with their status, routes and pickup points', async () => {
    mockApi({
      'GET /transport/network': network,
      'GET /transport/live': () => live([bus(3, 'offline'), bus(1, 'running'), bus(2, 'stopped', { routeId: ID(2), routeName: 'Guntur → Vignan' })]),
    });
    renderApp('/transport');
    expect(await screen.findByRole('heading', { level: 1, name: 'Campus Transport' })).toBeInTheDocument();
    const cards = await screen.findAllByRole('button', { name: /AP07 TA/, pressed: false });
    // Running first, then stopped, then offline.
    expect(cards.map((c) => c.textContent.match(/AP07 TA \d+/)[0])).toEqual(['AP07 TA 1001', 'AP07 TA 1002', 'AP07 TA 1003']);
    expect(cards[0]).toHaveTextContent('Running');
    expect(cards[0]).toHaveTextContent('32 km/h');
    expect(cards[1]).toHaveTextContent('Stopped');
    expect(cards[2]).toHaveTextContent('Offline');
    expect(screen.getByLabelText('Buses by status')).toHaveTextContent(/1 running.*1 stopped.*1 offline/);
    expect(screen.getByText(/Live · updated/)).toHaveAttribute('role', 'status');
    expect(screen.getByRole('region', { name: 'Routes and pickup points' })).toHaveTextContent(/Market.*Bus Stand/);
  });

  it('filters by route and keeps the choice in the address', async () => {
    const user = userEvent.setup();
    mockApi({
      'GET /transport/network': network,
      'GET /transport/live': () => live([bus(1, 'running'), bus(2, 'running', { routeId: ID(2), routeName: 'Guntur → Vignan' })]),
    });
    renderApp('/transport');
    const routes = await screen.findByRole('group', { name: 'Routes' });
    await user.click(within(routes).getByRole('button', { name: 'Guntur → Vignan' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: /Buses on Guntur → Vignan/ })).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /AP07 TA 1001/, pressed: false })).toBeNull();
    expect(screen.getByRole('button', { name: /AP07 TA 1002/, pressed: false })).toBeInTheDocument();
  });

  it('a chosen bus shows its next stop, ETA and stop timeline', async () => {
    const user = userEvent.setup();
    const eta = new Date(Date.now() + 22 * 60_000).toISOString();
    mockApi({
      'GET /transport/network': network,
      'GET /transport/live': () => live([bus(1, 'running')]),
      'GET /transport/trips/:id': () =>
        ok({
          ...bus(1, 'running'), active: true, upstream: 'ok', fetchedAt: recent(),
          journey: {
            progressPercent: 40, totalKm: 18, remainingKm: 10.8, etaMinutes: 22, etaAt: eta, avgSpeedKmh: 30, currentPlace: 'Chinaravuru', onRoads: true,
            nextStop: { name: 'Bus Stand', lat: 16.2, lng: 80.6, sequence: 2, passed: false, etaMinutes: 4, etaAt: eta, distanceKm: 1.9 },
            stops: [
              { name: 'Market', lat: 16.2, lng: 80.6, sequence: 1, passed: true, etaMinutes: null, etaAt: null, distanceKm: 0 },
              { name: 'Bus Stand', lat: 16.2, lng: 80.6, sequence: 2, passed: false, etaMinutes: 4, etaAt: eta, distanceKm: 1.9 },
            ],
            shape: [[16.2, 80.6], [16.21, 80.61]],
          },
        }),
    });
    renderApp('/transport');
    await user.click(await screen.findByRole('button', { name: 'marker AP07 TA 1001' }));
    const detail = await screen.findByRole('region', { name: 'Bus AP07 TA 1001' });
    await waitFor(() => expect(within(detail).getByText('in about 4 min')).toBeInTheDocument());
    expect(within(detail).getByText('Bus Stand', { selector: 'dd' })).toBeInTheDocument();
    expect(within(detail).getByText('10.8 km to go')).toBeInTheDocument();
    expect(within(detail).getByText('Near Chinaravuru')).toBeInTheDocument();
    expect(within(detail).getByRole('progressbar', { name: 'Trip progress' })).toHaveAttribute('aria-valuenow', '40');
    const timeline = within(detail).getByRole('list', { name: 'Stops and arrival times' });
    expect(within(timeline).getAllByRole('listitem')[0]).toHaveTextContent('Passed');
    await waitFor(() => expect(screen.getByTestId('map')).toHaveAttribute('data-shape', '2'));

    await user.click(within(detail).getByRole('button', { name: 'Close bus details' }));
    expect(screen.queryByRole('region', { name: 'Bus AP07 TA 1001' })).toBeNull();
  });

  it('says when no bus is on the road, and still lists the routes', async () => {
    mockApi({ 'GET /transport/network': network, 'GET /transport/live': () => live([]) });
    renderApp('/transport');
    expect(await screen.findByText('No buses on the road right now')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Routes and pickup points' })).toBeInTheDocument();
  });

  it('shows last known positions when the bus service is unreachable', async () => {
    mockApi({ 'GET /transport/network': network, 'GET /transport/live': () => live([bus(1, 'running')], 'stale') });
    renderApp('/transport');
    expect(await screen.findByText(/Bus tracking is not reachable\. Showing positions from/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /AP07 TA 1001/, pressed: false })).toBeInTheDocument();
  });

  it('explains when bus tracking is unavailable, with Retry', async () => {
    const down = { status: 503, body: { success: false, error: { code: 'SERVICE_UNAVAILABLE', message: 'x' } } };
    mockApi({ 'GET /transport/network': () => down, 'GET /transport/live': () => down });
    renderApp('/transport');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("Bus tracking isn't available right now");
    expect(within(alert).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('shows an empty state before any route or bus exists', async () => {
    mockApi({ 'GET /transport/network': () => ok({ routes: [], stops: [], upstream: 'ok' }), 'GET /transport/live': () => live([]) });
    renderApp('/transport');
    expect(await screen.findByText('No college buses yet')).toBeInTheDocument();
  });
});

describe('transport helpers', () => {
  it('counts and orders buses by status', () => {
    const buses = [bus(2, 'offline'), bus(3, 'running'), bus(1, 'running'), bus(4, 'stopped')];
    expect(countByStatus(buses)).toEqual({ running: 2, stopped: 1, offline: 1 });
    expect(sortBuses(buses).map((b) => b.tripId)).toEqual([ID(1), ID(3), ID(4), ID(2)]);
  });
});
