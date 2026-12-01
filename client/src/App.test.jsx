import React from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from './App.jsx';
import { getSessionToken, setSessionToken } from './auth.js';

const TOKEN = 'test-session-token-abcdefghijklmnop';
const member = { username: 'abc123', isEmployee: false, designatedEmployee: false, demoEmployee: false };
const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

afterEach(() => { cleanup(); vi.unstubAllGlobals(); setSessionToken(null); });

// A small fake API. `routes` overrides individual endpoints; everything else is an empty catalog.
function stubApi(routes = {}) {
  const fetchMock = vi.fn(async (url, options = {}) => {
    const key = `${options.method || 'GET'} ${url}`;
    if (routes[key]) return routes[key](options);
    if (url === '/api/auth/config') return reply({ demoPassword: 'pittdemo', demoEmployeeMode: false });
    if (url === '/api/health') return reply({ status: 'ok', database: 'connected' });
    return reply({ data: [], count: 0 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function passportRoute(options) {
  const { username, password } = JSON.parse(options.body);
  return password === 'pittdemo'
    ? reply({ token: TOKEN, user: { ...member, username } }, 201)
    : reply({ error: 'Sign-in did not complete. Check your Pitt username and password, then try again.' }, 401);
}

async function signInThroughPassport(username, password) {
  fireEvent.click(await screen.findByRole('button', { name: 'Sign in with Pitt Passport' }));
  fireEvent.change(await screen.findByLabelText('Pitt username'), { target: { value: username } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
}

test('signed-out visitors only see the Pitt Passport sign-in, not the app (US6)', async () => {
  stubApi();
  render(<App />);
  await screen.findByRole('button', { name: 'Sign in with Pitt Passport' });
  expect(screen.queryByRole('searchbox')).toBeNull();
  expect(screen.queryByRole('heading', { name: 'Register equipment' })).toBeNull();
  // The app offers no account creation of its own.
  expect(screen.queryByText(/create (an )?account/i)).toBeNull();
});

test('signing in goes through the simulated Pitt Passport page and returns signed in (US6 AC1, AC2)', async () => {
  const fetchMock = stubApi({ 'POST /api/auth/passport': passportRoute });
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Sign in with Pitt Passport' }));
  expect(await screen.findByText('Pitt Passport')).toBeTruthy();
  expect(screen.getByText(/Don’t enter your real Pitt password/)).toBeTruthy();
  expect(await screen.findByText('pittdemo')).toBeTruthy();

  fireEvent.change(screen.getByLabelText('Pitt username'), { target: { value: 'abc123' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'pittdemo' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

  expect(await screen.findByText('abc123')).toBeTruthy();
  expect(screen.getByRole('searchbox')).toBeTruthy();
  expect(getSessionToken()).toBe(TOKEN);
  const [, options] = fetchMock.mock.calls.find(([url]) => url === '/api/auth/passport');
  expect(JSON.parse(options.body)).toEqual({ username: 'abc123', password: 'pittdemo' });
});

test('invalid credentials keep the user out and say sign-in did not complete (US6 AC3)', async () => {
  stubApi({ 'POST /api/auth/passport': passportRoute });
  render(<App />);
  await signInThroughPassport('abc123', 'wrong');
  expect((await screen.findByRole('alert')).textContent).toMatch(/Sign-in did not complete/);
  expect(screen.getByLabelText('Password').value).toBe('');
  expect(screen.queryByRole('searchbox')).toBeNull();
  expect(getSessionToken()).toBeNull();
});

test('empty fields are rejected on the Passport page without calling the API', async () => {
  const fetchMock = stubApi();
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Sign in with Pitt Passport' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
  expect((await screen.findByRole('alert')).textContent).toMatch(/Sign-in did not complete/);
  expect(fetchMock.mock.calls.some(([url]) => url === '/api/auth/passport')).toBe(false);
});

test('cancelling Pitt Passport returns to the app without access and explains why (US6 AC3)', async () => {
  stubApi();
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Sign in with Pitt Passport' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
  expect((await screen.findByRole('alert')).textContent).toMatch(/did not complete because Pitt Passport sign-in was cancelled/);
  expect(screen.queryByRole('searchbox')).toBeNull();
});

test('community members do not see employee tools (US6 AC4)', async () => {
  stubApi({ 'POST /api/auth/passport': passportRoute });
  render(<App />);
  await signInThroughPassport('abc123', 'pittdemo');
  await screen.findByRole('searchbox');
  expect(screen.queryByRole('heading', { name: 'Register equipment' })).toBeNull();
  expect(screen.queryByRole('heading', { name: /Update equipment mechanical condition/i })).toBeNull();
  expect(screen.queryByRole('checkbox', { name: /employee tools/i })).toBeNull(); // demo mode is off
});

test('demo employee mode unlocks employee tools after sign-in and can be turned off', async () => {
  let enabled = false;
  const fetchMock = stubApi({
    'GET /api/auth/config': () => reply({ demoPassword: 'pittdemo', demoEmployeeMode: true }),
    'POST /api/auth/passport': passportRoute,
    'PUT /api/auth/session/employee-mode': (options) => {
      enabled = JSON.parse(options.body).enabled;
      return reply({ user: { ...member, isEmployee: enabled, demoEmployee: enabled } });
    },
  });
  render(<App />);
  await signInThroughPassport('abc123', 'pittdemo');
  const toggle = await screen.findByRole('checkbox', { name: 'Use employee tools as abc123' });
  expect(screen.queryByRole('heading', { name: 'Register equipment' })).toBeNull();

  fireEvent.click(toggle);
  await screen.findByRole('heading', { name: 'Register equipment' });
  expect(screen.getByText(/Employee ID:/).textContent).toMatch(/abc123/);
  const [, options] = fetchMock.mock.calls.find(([url]) => url === '/api/auth/session/employee-mode');
  expect(options.headers.Authorization).toBe(`Bearer ${TOKEN}`);

  fireEvent.click(toggle);
  await waitFor(() => expect(screen.queryByRole('heading', { name: 'Register equipment' })).toBeNull());
  expect(enabled).toBe(false);
});

test('designated employees get employee tools without a demo switch', async () => {
  setSessionToken(TOKEN);
  stubApi({ 'GET /api/auth/session': () => reply({ user: { username: 'emp100', isEmployee: true, designatedEmployee: true } }) });
  render(<App />);
  await screen.findByRole('heading', { name: 'Register equipment' });
  expect(screen.getByText(/designated as a gym employee/)).toBeTruthy();
  expect(screen.queryByRole('checkbox', { name: /employee tools/i })).toBeNull();
});

test('signing out ends the session and requires signing in again (US6 AC5)', async () => {
  setSessionToken(TOKEN);
  const fetchMock = stubApi({
    'GET /api/auth/session': () => reply({ user: member }),
    'POST /api/auth/logout': () => reply({}, 204),
  });
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
  expect((await screen.findByRole('alert')).textContent).toMatch(/signed out/);
  expect(screen.queryByRole('searchbox')).toBeNull();
  expect(getSessionToken()).toBeNull();
  const [, options] = fetchMock.mock.calls.find(([url]) => url === '/api/auth/logout');
  expect(options.headers.Authorization).toBe(`Bearer ${TOKEN}`);
});

test('an expired stored session is discarded and the sign-in page is shown', async () => {
  setSessionToken(TOKEN);
  stubApi({ 'GET /api/auth/session': () => reply({ error: 'Sign in with Pitt Passport to continue.' }, 401) });
  render(<App />);
  await screen.findByRole('button', { name: 'Sign in with Pitt Passport' });
  expect(getSessionToken()).toBeNull();
});

test('selecting a search result opens the floor map on that machine\'s floor and outlines it (US2)', async () => {
  const floor2 = { _id: 'floor-2', floorNumber: 2, name: 'Floor 2 - Strength', floorPlanUrl: '/floorplans/floor-2.png' };
  const floor4 = { _id: 'floor-4', floorNumber: 4, name: 'Floor 4 - Fitness Floor', floorPlanUrl: '/floorplans/floor-4.svg' };
  const rack = { _id: 'rack', name: 'Squat Rack', category: 'Free Weights', status: 'Operational', floor: floor2,
    room: { name: 'Weight Room' }, mapPosition: { x: 0.2, y: 0.3 } };
  const hack = { _id: 'hack', name: 'Plate-Loaded Hack Squat 1', category: 'Plate-Loaded', status: 'Operational', floor: floor4,
    room: { name: 'Fitness Zone 402' }, mapPosition: { x: 0.67, y: 0.61 }, mapSize: { width: 0.05, height: 0.06 }, mapLabel: 'Hack Squat' };
  setSessionToken(TOKEN);
  vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url) => reply(
    url === '/api/auth/config' ? { demoEmployeeMode: false }
      : url === '/api/auth/session' ? { user: member }
        : url === '/api/health' ? { status: 'ok', database: 'connected' }
          : url === '/api/floors' ? { data: [floor2, floor4] } : { data: [rack, hack] },
  )));
  render(<App />);
  await screen.findByRole('button', { name: 'Squat Rack, Weight Room' });
  expect(screen.getByLabelText('Map floor').value).toBe('floor-2');
  fireEvent.click(await screen.findByRole('button', { name: 'Show Plate-Loaded Hack Squat 1 on floor map' }));
  const outline = await screen.findByRole('button', { name: 'Plate-Loaded Hack Squat 1, Fitness Zone 402' });
  expect(screen.getByLabelText('Map floor').value).toBe('floor-4');
  expect(outline.getAttribute('aria-pressed')).toBe('true');
});
