import { describe, it, expect, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp } from '../../test/render.jsx';
import { mockApi, ok, sampleUser } from '../../test/mockApi.js';
import { countByStatus, filterRoutes, placeSuggestions, searchBuses, sortBuses, STAFF_LINKS, WIMB_URL } from './transport.js';

// Leaflet needs a real browser layout; the map is replaced by a list of what it would draw.
vi.mock('./components/TransportMapInner.jsx', () => ({
  default: ({ buses, stops, onSelectBus, tripShape }) => (
    <div data-testid="map" data-shape={tripShape?.length ?? 0} data-stops={stops?.length ?? 0}>
      {buses
        .filter((b) => b.location)
        .map((b) => (
          <button key={b.tripId} type="button" onClick={() => onSelectBus(b.tripId)}>
            {`marker ${b.plateNumber}`}
          </button>
        ))}
    </div>
  ),
}));

const PAGE = '/transport/where-is-my-bus';
const ID = (n) => String(n).padStart(24, 'a');
const recent = () => new Date(Date.now() - 8_000).toISOString();
const route = (n, name, stops = []) => ({ id: ID(n), name, origin: null, destination: null, distanceKm: 18, estimatedMinutes: 40, stops });
const stop = (n, name, sequence) => ({ id: ID(n), name, lat: 16.2 + n / 1000, lng: 80.6, sequence });
const bus = (n, status, over = {}) => ({
  tripId: ID(n),
  busId: ID(n + 50),
  routeId: ID(1),
  plateNumber: `AP07 TA ${1000 + n}`,
  routeName: 'Tenali → Vignan',
  startPoint: 'Tenali',
  destination: 'Vignan',
  location: { lat: 16.25, lng: 80.63 },
  accuracyM: 10,
  speedKmh: status === 'running' ? 32 : 0,
  heading: null,
  lastFixAt: recent(),
  gps: status === 'offline' ? 'stale' : 'live',
  status,
  ...over,
});
const guntur = { routeId: ID(2), routeName: 'Guntur → Vignan', startPoint: 'Guntur' };
const network = () =>
  ok({
    routes: [route(1, 'Tenali → Vignan', [stop(11, 'Market', 1), stop(12, 'Bus Stand', 2)]), route(2, 'Guntur → Vignan', [stop(13, 'Lodge Centre', 1)])],
    stops: [],
    upstream: 'ok',
    fetchedAt: recent(),
  });
const noRoutes = () => ok({ routes: [], stops: [], upstream: 'ok', fetchedAt: recent() });
const live = (buses, upstream = 'ok') => ok({ buses, staleAfterSeconds: 120, upstream, fetchedAt: recent() });
const plates = () => screen.getAllByRole('button', { name: /^AP07 TA \d+/, pressed: false }).map((c) => c.textContent.match(/AP07 TA \d+/)[0]);

describe('Where Is My Bus in Mana Vignan', () => {
  it('Campus Transport opens Where Is My Bus', async () => {
    const user = userEvent.setup();
    mockApi({ 'GET /transport/network': network, 'GET /transport/live': () => live([]) });
    renderApp('/transport');
    expect(await screen.findByRole('heading', { level: 1, name: 'Campus Transport' })).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: /Where Is My Bus/ }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Where Is My Bus' })).toBeInTheDocument();
  });

  it('is native: no frame, no second sign-in, only this app’s own API', async () => {
    const { calls } = mockApi({ 'GET /transport/network': network, 'GET /transport/live': () => live([bus(1, 'running')]) });
    const { container } = renderApp(PAGE);
    await screen.findByRole('button', { name: /^AP07 TA 1001/, pressed: false });
    expect(container.querySelector('iframe')).toBeNull();
    expect(container.querySelector('input[type="password"]')).toBeNull();
    // Only transport reads through this app's API (plus its own app-wide reads); no SSO ticket.
    expect(calls.some((c) => c.path === '/transport/wimb-ticket')).toBe(false);
    expect(calls.filter((c) => c.path.startsWith('/transport')).every((c) => c.method === 'GET')).toBe(true);
    // Mana Vignan's own bottom navigation stays.
    expect(screen.getAllByRole('navigation').length).toBeGreaterThan(0);
  });

  it('shows live buses with their status, routes and stops', async () => {
    mockApi({
      'GET /transport/network': network,
      'GET /transport/live': () => live([bus(3, 'offline'), bus(1, 'running'), bus(2, 'stopped', guntur)]),
    });
    renderApp(PAGE);
    await screen.findAllByRole('button', { name: /^AP07 TA/, pressed: false });
    // Running first, then stopped, then offline.
    expect(plates()).toEqual(['AP07 TA 1001', 'AP07 TA 1002', 'AP07 TA 1003']);
    const cards = screen.getAllByRole('button', { name: /^AP07 TA \d+/, pressed: false });
    expect(cards[0]).toHaveTextContent('Running');
    expect(cards[0]).toHaveTextContent('32 km/h');
    expect(cards[1]).toHaveTextContent('Stopped');
    expect(cards[2]).toHaveTextContent('Offline');
    expect(screen.getByLabelText('Buses by status')).toHaveTextContent(/1 running.*1 stopped.*1 offline/);
    expect(screen.getByText(/Live · updated/)).toHaveAttribute('role', 'status');
    const routes = screen.getByRole('region', { name: 'Routes and pickup points' });
    expect(within(routes).getByRole('list', { name: 'Stops on Tenali → Vignan' })).toHaveTextContent(/Market.*Bus Stand/);
  });

  it('filters by route and keeps the choice in the address', async () => {
    const user = userEvent.setup();
    mockApi({ 'GET /transport/network': network, 'GET /transport/live': () => live([bus(1, 'running'), bus(2, 'running', guntur)]) });
    renderApp(PAGE);
    const chips = await screen.findByRole('group', { name: 'Routes' });
    await user.click(within(chips).getByRole('button', { name: 'Guntur → Vignan' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: /Buses on Guntur → Vignan/ })).toBeInTheDocument());
    expect(plates()).toEqual(['AP07 TA 1002']);
    // The map shows only that route's stops.
    expect(screen.getByTestId('map')).toHaveAttribute('data-stops', '1');
  });

  it('"Show on map" on a route picks it', async () => {
    const user = userEvent.setup();
    mockApi({ 'GET /transport/network': network, 'GET /transport/live': () => live([bus(1, 'running'), bus(2, 'running', guntur)]) });
    renderApp(PAGE);
    const routes = await screen.findByRole('region', { name: 'Routes and pickup points' });
    await user.click(within(routes).getAllByRole('button', { name: 'Show on map' })[1]);
    await waitFor(() => expect(plates()).toEqual(['AP07 TA 1002']));
  });

  it('finds buses by From / To, swaps, and never hides every bus on a typo', async () => {
    const user = userEvent.setup();
    mockApi({ 'GET /transport/network': network, 'GET /transport/live': () => live([bus(1, 'running'), bus(2, 'running', guntur)]) });
    renderApp(PAGE);
    await screen.findAllByRole('button', { name: /^AP07 TA/, pressed: false });
    const search = screen.getByRole('search', { name: 'Find your bus' });
    await user.type(within(search).getByRole('combobox', { name: 'From' }), 'guntur');
    await waitFor(() => expect(plates()).toEqual(['AP07 TA 1002']));
    await user.type(within(search).getByRole('combobox', { name: 'To' }), 'vignan');
    expect(plates()).toEqual(['AP07 TA 1002']);

    // Swap exchanges the two places.
    await user.click(within(search).getByRole('button', { name: 'Swap From and To' }));
    expect(within(search).getByRole('combobox', { name: 'From' })).toHaveValue('vignan');
    expect(within(search).getByRole('combobox', { name: 'To' })).toHaveValue('guntur');

    // A place no bus serves: every bus is shown, and it says why.
    await user.click(within(search).getByRole('button', { name: 'Clear To' }));
    await user.type(within(search).getByRole('combobox', { name: 'To' }), 'ponnurr');
    await waitFor(() => expect(plates()).toEqual(['AP07 TA 1001', 'AP07 TA 1002']));
    expect(screen.getByText(/No bus matches that trip right now/)).toBeInTheDocument();

    await user.click(within(search).getByRole('button', { name: 'Clear From' }));
    await user.click(within(search).getByRole('button', { name: 'Clear To' }));
    expect(screen.queryByText(/No bus matches that trip right now/)).toBeNull();
  });

  it('a stop on a route finds that route’s buses', async () => {
    const user = userEvent.setup();
    mockApi({ 'GET /transport/network': network, 'GET /transport/live': () => live([bus(1, 'running'), bus(2, 'running', guntur)]) });
    renderApp(PAGE);
    await screen.findAllByRole('button', { name: /^AP07 TA/, pressed: false });
    await user.type(screen.getByRole('combobox', { name: 'From' }), 'lodge centre');
    await waitFor(() => expect(plates()).toEqual(['AP07 TA 1002']));
    // And the routes list narrows to the routes that stop there.
    const routes = screen.getByRole('region', { name: 'Routes and pickup points' });
    expect(within(routes).queryByText('Tenali → Vignan')).toBeNull();
    expect(within(routes).getByText('Guntur → Vignan')).toBeInTheDocument();
  });

  it('a chosen bus shows its next stop, ETA and stop timeline', async () => {
    const user = userEvent.setup();
    const eta = new Date(Date.now() + 22 * 60_000).toISOString();
    mockApi({
      'GET /transport/network': network,
      'GET /transport/live': () => live([bus(1, 'running')]),
      'GET /transport/trips/:id': () =>
        ok({
          ...bus(1, 'running'),
          active: true,
          upstream: 'ok',
          fetchedAt: recent(),
          journey: {
            progressPercent: 40,
            totalKm: 18,
            remainingKm: 10.8,
            etaMinutes: 22,
            etaAt: eta,
            avgSpeedKmh: 30,
            currentPlace: 'Chinaravuru',
            onRoads: true,
            nextStop: { name: 'Bus Stand', lat: 16.2, lng: 80.6, sequence: 2, passed: false, etaMinutes: 4, etaAt: eta, distanceKm: 1.9 },
            stops: [
              { name: 'Market', lat: 16.2, lng: 80.6, sequence: 1, passed: true, etaMinutes: null, etaAt: null, distanceKm: 0 },
              { name: 'Bus Stand', lat: 16.2, lng: 80.6, sequence: 2, passed: false, etaMinutes: 4, etaAt: eta, distanceKm: 1.9 },
            ],
            shape: [
              [16.2, 80.6],
              [16.21, 80.61],
            ],
          },
        }),
    });
    renderApp(PAGE);
    await user.click(await screen.findByRole('button', { name: /^AP07 TA 1001/, pressed: false }));
    const detail = await screen.findByRole('region', { name: 'Bus AP07 TA 1001' });
    await waitFor(() => expect(within(detail).getByText('in about 4 min')).toBeInTheDocument());
    expect(within(detail).getByText('Bus Stand', { selector: 'dd' })).toBeInTheDocument();
    expect(within(detail).getByText('10.8 km to go')).toBeInTheDocument();
    expect(within(detail).getByText('Near Chinaravuru')).toBeInTheDocument();
    expect(within(detail).getByRole('progressbar', { name: 'Trip progress' })).toHaveAttribute('aria-valuenow', '40');
    const timeline = within(detail).getByRole('list', { name: 'Stops and arrival times' });
    expect(within(timeline).getAllByRole('listitem')[0]).toHaveTextContent('Passed');
    await waitFor(() => expect(screen.getByTestId('map')).toHaveAttribute('data-shape', '2'));
    expect(screen.getByRole('button', { name: /^AP07 TA 1001/, pressed: true })).toBeInTheDocument();

    await user.click(within(detail).getByRole('button', { name: 'Close bus details' }));
    expect(screen.queryByRole('region', { name: 'Bus AP07 TA 1001' })).toBeNull();
  });

  it('a trip without a saved route still shows the bus, and says why there are no times', async () => {
    const user = userEvent.setup();
    const free = bus(5, 'offline', { routeId: null, routeName: 'Tenali → Ponnur', destination: 'Ponnur' });
    const emptyJourney = { progressPercent: null, totalKm: 0, remainingKm: null, etaMinutes: null, etaAt: null, avgSpeedKmh: 30, currentPlace: null, onRoads: false, nextStop: null, stops: [], shape: [] };
    mockApi({
      'GET /transport/network': noRoutes,
      'GET /transport/live': () => live([free]),
      'GET /transport/trips/:id': () => ok({ ...free, active: true, upstream: 'ok', fetchedAt: recent(), journey: emptyJourney }),
    });
    renderApp(PAGE);
    await user.click(await screen.findByRole('button', { name: 'marker AP07 TA 1005' }));
    const detail = await screen.findByRole('region', { name: 'Bus AP07 TA 1005' });
    await waitFor(() => expect(within(detail).getByText(/no saved stops, so arrival times aren/)).toBeInTheDocument());
    expect(within(detail).getByText('Tenali → Ponnur')).toBeInTheDocument();
    // No routes yet: said once, kindly, under the buses; no route chips.
    expect(screen.getByText(/Routes and their stops appear here once the transport office adds them/)).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Routes' })).toBeNull();
  });

  it('says when no bus is on the road, and still lists the routes', async () => {
    mockApi({ 'GET /transport/network': network, 'GET /transport/live': () => live([]) });
    renderApp(PAGE);
    expect(await screen.findByText('No buses on the road right now')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Routes and pickup points' })).toHaveTextContent('Tenali → Vignan');
  });

  it('shows last known positions when the bus service is unreachable', async () => {
    mockApi({ 'GET /transport/network': network, 'GET /transport/live': () => live([bus(1, 'running')], 'stale') });
    renderApp(PAGE);
    expect(await screen.findByText(/Bus tracking is not reachable\. Showing positions from/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^AP07 TA 1001/, pressed: false })).toBeInTheDocument();
  });

  it('while the bus service wakes up it says so, and Retry really asks again and recovers', async () => {
    const user = userEvent.setup();
    const waking = { status: 503, body: { success: false, error: { code: 'SERVICE_UNAVAILABLE', message: 'x', details: { reason: 'waking' } } } };
    let up = false;
    const { calls } = mockApi({ 'GET /transport/network': () => (up ? noRoutes() : waking), 'GET /transport/live': () => (up ? live([bus(1, 'running')]) : waking) });
    renderApp(PAGE);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Bus tracking is starting up');
    expect(alert).toHaveTextContent('tries again on its own');
    // The search stays usable while the service starts.
    expect(screen.getByRole('combobox', { name: 'From' })).toBeEnabled();
    const before = calls.filter((c) => c.path === '/transport/live').length;
    up = true;
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: /^AP07 TA 1001/, pressed: false })).toBeInTheDocument();
    expect(calls.filter((c) => c.path === '/transport/live').length).toBeGreaterThan(before);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('never shows students a "not set up" placeholder: an unconfigured server is an outage with Retry', async () => {
    const fail = (reason) => ({ status: 503, body: { success: false, error: { code: 'SERVICE_UNAVAILABLE', message: 'x', details: { reason } } } });
    mockApi({ 'GET /transport/network': () => fail('not_configured'), 'GET /transport/live': () => fail('not_configured') });
    const { unmount } = renderApp(PAGE);
    const down = await screen.findByRole('alert');
    expect(down).toHaveTextContent("Bus tracking isn't reachable right now");
    expect(down).not.toHaveTextContent(/set up/i);
    expect(within(down).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Driver sign-in|Admin sign-in/ })).not.toBeInTheDocument();
    unmount();
    vi.restoreAllMocks();
    mockApi({ 'GET /transport/network': network, 'GET /transport/live': () => fail('unreachable') });
    renderApp(PAGE);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("Bus tracking isn't reachable right now");
    expect(within(alert).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('when no driver is sharing GPS it says that, not "unavailable"', async () => {
    const old = new Date(Date.now() - 2 * 86_400_000).toISOString();
    mockApi({ 'GET /transport/network': noRoutes, 'GET /transport/live': () => live([bus(1, 'offline', { lastFixAt: old, routeId: null })]) });
    renderApp(PAGE);
    expect(await screen.findByText('No driver is sharing GPS right now. These are the last positions received.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^AP07 TA 1001/, pressed: false })).toHaveTextContent('Offline');
  });

  it('students see no driver or admin sign-in links', async () => {
    mockApi({ 'GET /transport/network': network, 'GET /transport/live': () => live([]) });
    renderApp(PAGE);
    expect(await screen.findByRole('heading', { name: /Buses now/i })).toBeInTheDocument();
    expect(screen.queryByRole('complementary', { name: 'For drivers and transport staff' })).not.toBeInTheDocument();
  });

  it('staff are sent to Where Is My Bus sign-in in a new tab', async () => {
    mockApi({ 'GET /auth/me': () => ok(sampleUser({ role: 'admin' })), 'GET /transport/network': network, 'GET /transport/live': () => live([]) });
    renderApp(PAGE);
    const staff = await screen.findByRole('complementary', { name: 'For drivers and transport staff' });
    const driver = within(staff).getByRole('link', { name: /Driver sign-in/ });
    const admin = within(staff).getByRole('link', { name: /Admin sign-in/ });
    expect(driver).toHaveAttribute('href', `${WIMB_URL}/driver/login`);
    expect(admin).toHaveAttribute('href', `${WIMB_URL}/admin/login`);
    for (const a of [driver, admin]) {
      expect(a).toHaveAttribute('target', '_blank');
      expect(a).toHaveAttribute('rel', 'noopener noreferrer');
    }
  });
});

describe('transport helpers', () => {
  it('counts and orders buses by status', () => {
    const buses = [bus(2, 'offline'), bus(3, 'running'), bus(1, 'running'), bus(4, 'stopped')];
    expect(countByStatus(buses)).toEqual({ running: 2, stopped: 1, offline: 1 });
    expect(sortBuses(buses).map((b) => b.tripId)).toEqual([ID(1), ID(3), ID(4), ID(2)]);
  });

  it('searches like the Where Is My Bus passenger home', () => {
    const a = bus(1, 'running');
    const b = bus(2, 'running', guntur);
    expect(searchBuses([a, b], {})).toEqual({ buses: [a, b], exact: true, searching: false });
    expect(searchBuses([a, b], { from: '  GUNTUR ' }).buses).toEqual([b]);
    expect(searchBuses([a, b], { to: 'vignan' }).buses).toEqual([a, b]);
    expect(searchBuses([a, b], { from: 'AP07 TA 1001' }).buses).toEqual([a]);
    expect(searchBuses([a, b], { from: 'nowhere' })).toEqual({ buses: [a, b], exact: false, searching: true });
    const routes = new Map([[ID(1), route(1, 'R', [stop(11, 'Market', 1)])]]);
    expect(searchBuses([a, b], { from: 'market' }, routes).buses).toEqual([a]);
  });

  it('suggests each place once, and filters routes by a stop', () => {
    const r = route(1, 'Tenali → Vignan', [stop(11, 'Market', 1)]);
    expect(placeSuggestions({ routes: [r], stops: [stop(12, 'market', 1)], buses: [bus(1, 'running')] })).toEqual(['market', 'Tenali', 'Vignan']);
    expect(filterRoutes([r], 'MARK')).toEqual([r]);
    expect(filterRoutes([r], 'guntur')).toEqual([]);
    expect(filterRoutes([r], '')).toEqual([r]);
  });

  it('staff sign-in goes to Where Is My Bus over https', () => {
    expect(STAFF_LINKS.driver).toMatch(/^https:\/\/.+\/driver\/login$/);
    expect(STAFF_LINKS.admin).toMatch(/^https:\/\/.+\/admin\/login$/);
  });
});
