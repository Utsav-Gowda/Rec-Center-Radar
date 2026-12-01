const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const { migrate } = require('../src/data/archiveSampleFloors');
const sample = require('../src/data/seedEquipment');

test('archives source IDs and history atomically and preserves later staff edits on retry', async () => {
  const repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  const connection = await mongoose.createConnection(repl.getUri()).asPromise();
  const session = await connection.startSession();
  try {
    const db = connection.db;
    const apply = () => session.withTransaction(() => migrate(db, session, true));
    const floors = await db.collection('floors').insertMany([...sample.floors, { floorNumber: 4 }]);
    const [first, second, fourth] = Object.values(floors.insertedIds);
    const equipment = db.collection('equipment');
    const staff = await equipment.insertOne({
      floor: second,
      name: 'Bench Press',
      registeredBy: 'demo-employee',
    });
    const audit = await db.collection('statusupdates').insertOne({ equipment: staff.insertedId });
    const move = await db
      .collection('relocations')
      .insertOne({ fromFloor: first, toFloor: second, equipment: staff.insertedId });
    for (const name of ['Cable Station 1', 'Treadmill 1'])
      await equipment.insertOne({ floor: fourth, name, registeredBy: 'seed', status: 'Operational' });
    const unexpected = await equipment.insertOne({ floor: first, name: 'Staff registration' });
    await assert.rejects(apply, /Unexpected equipment/);
    assert.equal(await db.collection('floors').countDocuments(), 3);
    await equipment.deleteOne({ _id: unexpected.insertedId });
    await session.withTransaction(() => migrate(db, session, false));
    assert.equal(await equipment.countDocuments(), 3);
    assert.deepEqual((await apply()).counts, { floors: 2, equipment: 1, statusupdates: 1, relocations: 1 });
    assert.ok(await db.collection('floor4-directory-v1_equipment').findOne({ _id: staff.insertedId }));
    assert.ok(await db.collection('floor4-directory-v1_statusupdates').findOne({ _id: audit.insertedId }));
    assert.ok(await db.collection('floor4-directory-v1_relocations').findOne({ _id: move.insertedId }));
    await equipment.updateOne({ name: 'Cable Station 1' }, { $set: { status: 'Operational' } });
    assert.deepEqual(await apply(), { alreadyApplied: true });
    assert.equal((await equipment.findOne({ name: 'Cable Station 1' })).status, 'Operational');
  } finally {
    await session.endSession();
    await connection.close();
    await repl.stop();
  }
});
