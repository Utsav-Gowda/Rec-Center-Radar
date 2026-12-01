const assert = require('node:assert/strict');
const { before, beforeEach, after, test } = require('node:test');
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const app = require('../server');
const Floor = mongoose.model('Floor');
const Equipment = mongoose.model('Equipment');

let database;
let server;
let origin;
let floors;
let employeeToken;
let memberToken;
const originalDemoMode = process.env.DEMO_EMPLOYEE_MODE;
const originalEmployees = process.env.EMPLOYEE_USERNAMES;
const originalPassword = process.env.MOCK_PASSPORT_PASSWORD;
process.env.EMPLOYEE_USERNAMES = 'emp100';
process.env.MOCK_PASSPORT_PASSWORD = 'pittdemo';

before(async () => {
  database = await MongoMemoryServer.create();
  await mongoose.connect(database.getUri(), { dbName: 'registration_test' });
  floors = await Floor.create([
    { floorNumber: 0, floorPlanUrl: '/floorplans/ground.png', rooms: [{ name: 'Ground room' }] },
    { floorNumber: 2, name: 'Strength', floorPlanUrl: '/floorplans/strength.png', rooms: [{ name: 'Weight Room' }] },
  ]);
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  employeeToken = await signIn('emp100');
  memberToken = await signIn('abc123');
}, { timeout: 120000 });

beforeEach(() => { process.env.DEMO_EMPLOYEE_MODE = 'false'; });

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  await mongoose.disconnect();
  if (database) await database.stop();
  for (const [name, value] of [['DEMO_EMPLOYEE_MODE', originalDemoMode], ['EMPLOYEE_USERNAMES', originalEmployees], ['MOCK_PASSPORT_PASSWORD', originalPassword]]) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

async function signIn(username) {
  const response = await fetch(`${origin}/api/auth/passport`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password: 'pittdemo' }),
  });
  assert.equal(response.status, 201);
  return (await response.json()).token;
}

function validEntry() {
  return {
    name: 'New Biceps Machine', category: 'Machines', workoutType: 'Strength Training', muscleGroups: ['Biceps'],
    floor: String(floors[1]._id), room: String(floors[1].rooms[0]._id), mapPosition: { x: 0.25, y: 0.5 },
  };
}

// Registers as the designated employee unless another token (or none) is given.
function register(body, token = employeeToken) {
  return fetch(`${origin}/api/equipment`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
}

test('demo capability reports the configured state without creating a sign-in session', async () => {
  const disabled = await fetch(`${origin}/api/auth/demo`);
  assert.equal(disabled.headers.get('cache-control'), 'no-store');
  assert.equal((await disabled.json()).enabled, false);
  process.env.DEMO_EMPLOYEE_MODE = 'true';
  const enabled = await (await fetch(`${origin}/api/auth/demo`)).json();
  assert.equal(enabled.enabled, true);
});

test('rejects registration when signed out, with a bad token, or as a community member (US6)', async () => {
  const beforeCount = await Equipment.countDocuments();
  assert.equal((await register(validEntry(), null)).status, 401);
  assert.equal((await register(validEntry(), 'not-a-real-session-token-value')).status, 401);
  assert.equal((await register(validEntry(), memberToken)).status, 403);
  // Demo mode alone does not make a member an employee; they must turn it on.
  process.env.DEMO_EMPLOYEE_MODE = 'true';
  assert.equal((await register(validEntry(), memberToken)).status, 403);
  // The retired role header grants nothing.
  const legacy = await fetch(`${origin}/api/equipment`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Demo-Role': 'employee' }, body: JSON.stringify(validEntry()),
  });
  assert.equal(legacy.status, 401);
  assert.equal(await Equipment.countDocuments(), beforeCount);
});

test('lists floors and room IDs in floor order, including an unnamed floor zero', async () => {
  const response = await fetch(`${origin}/api/floors`);
  assert.equal(response.status, 200);
  const { data, count } = await response.json();
  assert.equal(count, 2);
  assert.deepEqual(data.map((floor) => floor.floorNumber), [0, 2]);
  assert.equal(data[1].rooms[0].name, 'Weight Room');
  assert.ok(data[1].rooms[0]._id);
});

test('registers, audits, and exposes equipment to search and map consumers', async () => {
  const started = Date.now();
  const response = await register({ ...validEntry(), name: '  New Biceps Machine  ', registeredBy: 'forged-user', createdAt: '2000-01-01', status: 'Out of Order' });
  assert.equal(response.status, 201);
  const { data } = await response.json();
  assert.equal(data.name, 'New Biceps Machine');
  assert.equal(data.registeredBy, 'emp100');
  assert.equal(data.status, 'Operational');
  assert.ok(Date.parse(data.createdAt) >= started && Date.parse(data.createdAt) <= Date.now());
  assert.equal(data.floor.floorNumber, 2);
  assert.equal(data.floor.floorPlanUrl, '/floorplans/strength.png');
  assert.equal(data.room.name, 'Weight Room');
  const search = await (await fetch(`${origin}/api/equipment?q=New%20Biceps`)).json();
  assert.ok(search.data.some((item) => item._id === data._id));
  const stored = await Equipment.findById(data._id).lean();
  assert.deepEqual(stored.mapPosition, { x: 0.25, y: 0.5 });
  assert.equal(stored.registeredBy, 'emp100');
});

for (const field of ['name', 'category', 'workoutType', 'floor', 'room', 'mapPosition']) {
  test(`missing ${field} returns a field-specific error and creates no record`, async () => {
    const body = validEntry();
    delete body[field];
    const beforeCount = await Equipment.countDocuments();
    const response = await register(body);
    assert.equal(response.status, 400);
    assert.equal(typeof (await response.json()).errors[field], 'string');
    assert.equal(await Equipment.countDocuments(), beforeCount);
  });
}

test('rejects a room from another floor and a floor that does not exist', async () => {
  for (const [body, field] of [
    [{ ...validEntry(), room: String(floors[0].rooms[0]._id) }, 'room'],
    [{ ...validEntry(), floor: String(new mongoose.Types.ObjectId()) }, 'floor'],
  ]) {
    const response = await register(body);
    assert.equal(response.status, 400);
    assert.ok((await response.json()).errors[field]);
  }
});

test('rejects invalid coordinates, object IDs, oversized text, and malformed muscle groups', async () => {
  for (const [change, field] of [
    [{ mapPosition: { x: -0.1, y: 0.2 } }, 'mapPosition'],
    [{ mapPosition: { x: 0.2, y: 1.1 } }, 'mapPosition'],
    [{ mapPosition: { x: '0.2', y: 0.2 } }, 'mapPosition'],
    [{ floor: { $ne: null } }, 'floor'],
    [{ name: ' ' }, 'name'],
    [{ name: 'x'.repeat(121) }, 'name'],
    [{ muscleGroups: 'Biceps' }, 'muscleGroups'],
  ]) {
    const response = await register({ ...validEntry(), ...change });
    assert.equal(response.status, 400);
    assert.ok((await response.json()).errors[field]);
  }
});

test('accepts edge positions at 0% and 100%', async () => {
  const response = await register({ ...validEntry(), name: 'Corner Machine', mapPosition: { x: 0, y: 1 } });
  assert.equal(response.status, 201);
});
