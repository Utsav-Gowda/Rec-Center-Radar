const mongoose = require('mongoose');
const samples = require('./seedEquipment');
const fitness = require('./seedFloor4');

const migration = 'floor4-directory-v1';
const allowedStaffMachine = 'Bench Press';

async function migrate(db, session, apply) {
  const options = { session };
  const find = (name, query) => db.collection(name).find(query, options).toArray();
  const floors = await find('floors', {});
  const active = floors.find((f) => f.floorNumber === 4);
  if (!active || floors.some((f) => ![1, 2, 4].includes(f.floorNumber)))
    throw Error('Unexpected floor catalog.');
  const sampleFloors = floors.filter((f) => f !== active);
  for (const floor of sampleFloors) {
    const original = samples.floors.find((f) => f.floorNumber === floor.floorNumber);
    if (floor.name !== original.name || floor.floorPlanUrl !== original.floorPlanUrl)
      throw Error('Unexpected sample floor. Review before archiving.');
  }
  const floorIds = sampleFloors.map((f) => f._id);
  const machines = await find('equipment', { floor: { $in: floorIds } });
  for (const item of machines) {
    const floor = sampleFloors.find((f) => f._id.equals(item.floor));
    const known = samples.equipment.some(
      (e) => e.name === item.name && e.floorNumber === floor.floorNumber,
    );
    if (
      !known ||
      (item.registeredBy !== 'seed' &&
        !(
          item.name === allowedStaffMachine &&
          item.registeredBy === 'demo-employee' &&
          floor.floorNumber === 2
        ))
    )
      throw Error('Unexpected equipment on sample floor. Review before archiving.');
  }
  const machineIds = machines.map((e) => e._id);
  const history = await find('statusupdates', { equipment: { $in: machineIds } });
  const moves = await find('relocations', {
    $or: [
      { equipment: { $in: machineIds } },
      { fromFloor: { $in: floorIds } },
      { toFloor: { $in: floorIds } },
    ],
  });
  const groups = { floors: sampleFloors, equipment: machines, statusupdates: history, relocations: moves };
  const counts = Object.fromEntries(Object.entries(groups).map(([key, rows]) => [key, rows.length]));
  const completed = await db.collection('catalog_migrations').findOne({ _id: migration }, options);
  if (completed) {
    if (sampleFloors.length) throw Error('Sample floors reintroduced after migration. Review required.');
    return { alreadyApplied: true };
  }
  const targets = [];
  for (const seed of fitness.equipment.filter((item) => item.status !== 'Operational')) {
    const matches = await find('equipment', { floor: active._id, name: seed.name, registeredBy: 'seed' });
    if (matches.length !== 1) throw Error('Missing or duplicate showcase machine: ' + seed.name);
    const item = matches[0];
    if (item.status === seed.status) continue;
    if (
      item.status !== 'Operational' ||
      item.statusNote ||
      (await db.collection('statusupdates').findOne({ equipment: item._id }, options))
    )
      throw Error('An inspection already exists for ' + seed.name);
    targets.push({ item, seed });
  }
  if (apply) {
    for (const [name, rows] of Object.entries(groups)) {
      if (!rows.length) continue;
      await db.collection(migration + '_' + name).insertMany(rows, options);
      const result = await db
        .collection(name)
        .deleteMany({ _id: { $in: rows.map((row) => row._id) } }, options);
      if (result.deletedCount !== rows.length) throw Error('Archive count mismatch.');
    }
    const now = new Date();
    for (const { item, seed } of targets) {
      await db.collection('equipment').updateOne(
        { _id: item._id },
        {
          $set: {
            status: seed.status,
            statusNote: seed.statusNote,
            lastVerifiedAt: now,
            updatedAt: now,
          },
        },
        options,
      );
      await db
        .collection('statusupdates')
        .insertOne(
          {
            equipment: item._id,
            previousStatus: item.status,
            newStatus: seed.status,
            note: seed.statusNote,
            updatedBy: 'demo-seed',
            createdAt: now,
          },
          options,
        );
    }
    await db
      .collection('catalog_migrations')
      .insertOne({ _id: migration, counts, appliedAt: now }, options);
  }
  return { counts, showcase: targets.map(({ item, seed }) => [item.name, seed.status]), applied: apply };
}

async function run() {
  require('dotenv').config({ quiet: true });
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  const session = await mongoose.startSession();
  try {
    const result = await session.withTransaction(() =>
      migrate(mongoose.connection.db, session, process.argv.includes('--apply')),
    );
    console.log(JSON.stringify(result));
  } finally {
    await session.endSession();
  }
}
if (require.main === module)
  run()
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
module.exports = { migrate };
