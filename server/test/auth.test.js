const assert = require('node:assert/strict');
const { before, beforeEach, after, test } = require('node:test');
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const app = require('../server');

const Session = mongoose.model('Session');

let database;
let server;
let origin;
const originalEnv = Object.fromEntries(['DEMO_EMPLOYEE_MODE', 'EMPLOYEE_USERNAMES', 'MOCK_PASSPORT_PASSWORD']
  .map((name) => [name, process.env[name]]));

before(async () => {
  database = await MongoMemoryServer.create();
  await mongoose.connect(database.getUri(), { dbName: 'auth_test' });
  await Session.init(); // build the unique and TTL indexes before the first sign-in
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
}, { timeout: 120000 });

beforeEach(() => {
  process.env.DEMO_EMPLOYEE_MODE = 'false';
  process.env.EMPLOYEE_USERNAMES = 'emp100';
  process.env.MOCK_PASSPORT_PASSWORD = 'pittdemo';
});

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  await mongoose.disconnect();
  if (database) await database.stop();
  for (const [name, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

function passport(body) {
  return fetch(`${origin}/api/auth/passport`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function call(path, token, options = {}) {
  return fetch(`${origin}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
}

async function signIn(username) {
  const response = await passport({ username, password: 'pittdemo' });
  assert.equal(response.status, 201);
  return response.json();
}

test('config tells the sign-in page about the simulated provider without caching', async () => {
  const response = await fetch(`${origin}/api/auth/config`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { provider: 'mock-pitt-passport', demoPassword: 'pittdemo', demoEmployeeMode: false });
});

test('valid Pitt credentials return a session without creating an app password (US6 AC1, AC2)', async () => {
  const { token, user } = await signIn('  ABC123 ');
  assert.equal(typeof token, 'string');
  assert.equal(user.username, 'abc123');
  assert.equal(user.isEmployee, false);

  const session = await call('/api/auth/session', token);
  assert.equal(session.status, 200);
  assert.equal((await session.json()).user.username, 'abc123');

  // Only a hash of the token and the username are stored: no password, no raw token.
  const stored = await Session.findOne({ username: 'abc123' }).lean();
  assert.equal(stored.password, undefined);
  assert.notEqual(stored.tokenHash, token);
  assert.ok(!JSON.stringify(stored).includes('pittdemo'));
});

test('invalid credentials do not sign anyone in and explain why (US6 AC3)', async () => {
  const before = await Session.countDocuments();
  for (const body of [
    { username: 'abc123', password: 'wrong' },
    { username: 'not a username', password: 'pittdemo' },
    { username: 'abc123' },
    { username: { $ne: null }, password: 'pittdemo' },
    {},
  ]) {
    const response = await passport(body);
    assert.equal(response.status, 401);
    assert.match((await response.json()).error, /Sign-in did not complete/);
  }
  assert.equal(await Session.countDocuments(), before);
});

test('signed-out, malformed, and unknown tokens cannot reach the session', async () => {
  assert.equal((await call('/api/auth/session')).status, 401);
  assert.equal((await call('/api/auth/session', 'short')).status, 401);
  assert.equal((await call('/api/auth/session', 'x'.repeat(43))).status, 401);
});

test('expired sessions are rejected even before MongoDB removes them', async () => {
  const { token } = await signIn('old100');
  await Session.updateOne({ username: 'old100' }, { expiresAt: new Date(Date.now() - 1000) });
  assert.equal((await call('/api/auth/session', token)).status, 401);
});

test('designated employees get employee access; members do not (US6 AC4)', async () => {
  assert.equal((await signIn('emp100')).user.isEmployee, true);
  const member = await signIn('mem300');
  assert.equal(member.user.isEmployee, false);
  assert.equal(member.user.designatedEmployee, false);
});

test('demo employee mode is opt-in per session and only while the server allows it', async () => {
  const { token } = await signIn('dmo400');
  const toggle = (enabled) => call('/api/auth/session/employee-mode', token, { method: 'PUT', body: JSON.stringify({ enabled }) });

  assert.equal((await toggle(true)).status, 403); // server has demo mode off
  process.env.DEMO_EMPLOYEE_MODE = 'true';
  assert.equal((await toggle('yes')).status, 400);
  const on = await toggle(true);
  assert.equal(on.status, 200);
  assert.equal((await on.json()).user.isEmployee, true);

  // Another session for the same person is not affected.
  const { token: other } = await signIn('dmo400');
  assert.equal((await (await call('/api/auth/session', other)).json()).user.isEmployee, false);

  const off = await toggle(false);
  assert.equal((await off.json()).user.isEmployee, false);
  assert.equal((await call('/api/auth/session/employee-mode', null, { method: 'PUT', body: '{"enabled":true}' })).status, 401);
});

test('signing out ends the session, so protected features need a new sign-in (US6 AC5)', async () => {
  const { token } = await signIn('emp100');
  assert.equal((await call('/api/auth/session', token)).status, 200);

  const logout = await call('/api/auth/logout', token, { method: 'POST' });
  assert.equal(logout.status, 204);
  assert.equal((await call('/api/auth/session', token)).status, 401);
  const write = await call('/api/equipment', token, { method: 'POST', body: '{}' });
  assert.equal(write.status, 401);

  // Signing out twice, or without a session, is harmless.
  assert.equal((await call('/api/auth/logout', token, { method: 'POST' })).status, 204);
  assert.equal((await call('/api/auth/logout', null, { method: 'POST' })).status, 204);
});
