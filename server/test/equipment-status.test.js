const assert = require('node:assert/strict');
const { before, beforeEach, after, test } = require('node:test');
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const app = require('../server');

const Floor = mongoose.model('Floor');
const Equipment = mongoose.model('Equipment');
const StatusUpdate = mongoose.model('StatusUpdate');

let database;
let server;
let origin;
let equipment;
let memberToken;
const originalDemoMode = process.env.DEMO_EMPLOYEE_MODE;
const originalPassword = process.env.MOCK_PASSPORT_PASSWORD;
process.env.MOCK_PASSPORT_PASSWORD = 'pittdemo';

before(async () => {
  database = await MongoMemoryServer.create();
  await mongoose.connect(database.getUri(), { dbName: 'status_update_test' });

  const floor = await Floor.create({
    floorNumber: 2,
    name: 'Strength',
    floorPlanUrl: '/floorplans/strength.png',
    rooms: [{ name: 'Weight Room' }],
  });

  equipment = await Equipment.create({
    name: 'US5 Test Treadmill',
    category: 'Cardio',
    workoutType: 'Running',
    floor: floor._id,
    room: floor.rooms[0]._id,
    mapPosition: { x: 0.25, y: 0.5 },
    status: 'Operational',
  });

  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  memberToken = await signIn('abc123');
}, { timeout: 120000 });

beforeEach(() => {
  process.env.DEMO_EMPLOYEE_MODE = 'false';
});

after(async () => {
  if (server) {
    await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
  await mongoose.disconnect();
  if (database) await database.stop();
  for (const [name, value] of [['DEMO_EMPLOYEE_MODE', originalDemoMode], ['MOCK_PASSPORT_PASSWORD', originalPassword]]) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

async function signIn(username) {
  const response = await fetch(`${origin}/api/auth/passport`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password: 'pittdemo' }),
  });
  assert.equal(response.status, 201);
  return (await response.json()).token;
}

function setEmployeeMode(token, enabled) {
  return fetch(`${origin}/api/auth/session/employee-mode`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ enabled }),
  });
}

// Demo employee mode is per session: a member turns it on after signing in (US6).
async function demoEmployeeToken() {
  const token = await signIn('stf200');
  assert.equal((await setEmployeeMode(token, true)).status, 200);
  return token;
}

function patchStatus(id, body, token) {
  return fetch(`${origin}/api/equipment/${id}/status`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

test('rejects status updates when signed out or as a community member (US5, US6)', async () => {
  assert.equal((await patchStatus(equipment._id, { status: 'Out of Order' })).status, 401);
  assert.equal((await patchStatus(equipment._id, { status: 'Out of Order' }, memberToken)).status, 403);

  // Demo employee mode cannot be turned on while the server has it disabled.
  assert.equal((await setEmployeeMode(memberToken, true)).status, 403);
  assert.equal((await patchStatus(equipment._id, { status: 'Out of Order' }, memberToken)).status, 403);

  // Turning demo mode off on the server removes access from sessions that had it.
  process.env.DEMO_EMPLOYEE_MODE = 'true';
  const token = await demoEmployeeToken();
  process.env.DEMO_EMPLOYEE_MODE = 'false';
  assert.equal((await patchStatus(equipment._id, { status: 'Out of Order' }, token)).status, 403);
  assert.equal((await Equipment.findById(equipment._id).lean()).status, 'Operational');
});

test('rejects invalid equipment ID, unknown equipment, and invalid status/note values (US5)', async () => {
  process.env.DEMO_EMPLOYEE_MODE = 'true';
  const token = await demoEmployeeToken();

  assert.equal((await patchStatus('not-an-id', { status: 'Out of Order' }, token)).status, 400);
  assert.equal((await patchStatus(new mongoose.Types.ObjectId(), { status: 'Out of Order' }, token)).status, 404);
  assert.equal((await patchStatus(equipment._id, { status: 'Broken' }, token)).status, 400);
  assert.equal((await patchStatus(equipment._id, { status: 'Out of Order', statusNote: 'x'.repeat(501) }, token)).status, 400);
});

test('updates condition, optional note, verification timestamp, and StatusUpdate audit log (US5)', async () => {
  process.env.DEMO_EMPLOYEE_MODE = 'true';
  const token = await demoEmployeeToken();
  const started = Date.now();

  const response = await patchStatus(equipment._id, {
    status: 'Under Maintenance',
    statusNote: '  Belt alignment scheduled for morning shift.  ',
  }, token);
  assert.equal(response.status, 200);

  const { data } = await response.json();
  assert.equal(data.status, 'Under Maintenance');
  assert.equal(data.statusNote, 'Belt alignment scheduled for morning shift.');
  assert.ok(Date.parse(data.lastVerifiedAt) >= started && Date.parse(data.lastVerifiedAt) <= Date.now());

  const logs = await StatusUpdate.find({ equipment: equipment._id }).lean();
  assert.equal(logs.length, 1);
  assert.equal(logs[0].previousStatus, 'Operational');
  assert.equal(logs[0].newStatus, 'Under Maintenance');
  assert.equal(logs[0].note, 'Belt alignment scheduled for morning shift.');
  // The audit log records the signed-in Pitt username, not a shared placeholder.
  assert.equal(logs[0].updatedBy, 'stf200');
  assert.ok(logs[0].createdAt);
});