const Floor = require('../models/Floor');
const Equipment = require('../models/Equipment');
const { floor: floorData, equipment } = require('./seedFloor4');

async function upsertFloor4() {
  let floor = await Floor.findOne({ floorNumber: floorData.floorNumber });
  if (!floor) {
    floor = new Floor(floorData);
  } else {
    floor.name = floorData.name;
    floor.floorPlanUrl = floorData.floorPlanUrl;
    // Keep existing room _ids so equipment already assigned to them stays valid.
    const existing = new Set(floor.rooms.map((room) => room.name.toLowerCase()));
    for (const room of floorData.rooms) {
      if (!existing.has(room.name.toLowerCase())) floor.rooms.push(room);
    }
  }
  await floor.save();

  const existing = new Set(await Equipment.distinct('name', { floor: floor._id, registeredBy: 'seed' }));
  const missing = equipment.filter(item => !existing.has(item.name));
  for (const { floorNumber, roomName, ...item } of missing) {
    const room = floor.rooms.find(candidate => candidate.name === roomName);
    if (!room) throw new Error('Seed room missing: ' + roomName);
    await Equipment.create({ ...item, floor: floor._id, room: room._id, registeredBy: 'seed' });
  }
  return { floor, added: missing.length };
}

module.exports = { upsertFloor4 };

if (require.main === module) {
  require('dotenv').config();
  const mongoose = require('mongoose');
  const connectDB = require('../config/db');
  connectDB()
    .then(upsertFloor4)
    .then(({ floor, added }) => {
      console.log(`Floor ${floor.floorNumber} ready: added ${added} machines.`);
    })
    .catch((err) => {
      console.error(err.message);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}
