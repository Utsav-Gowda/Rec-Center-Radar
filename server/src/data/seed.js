require('dotenv').config();

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const { upsertFloor4 } = require('./addFloor4');

connectDB()
  .then(upsertFloor4)
  .then(({ added }) => console.log('Floor 4 ready. Added ' + added + ' machines.'))
  .catch(err => { console.error(err.message); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
