const crypto = require('node:crypto');
const Session = require('../models/Session');
const { isDesignatedEmployee, demoEmployeeModeEnabled } = require('./mockPassport');

const SESSION_HOURS = 8;

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function createSession(username) {
  const token = crypto.randomBytes(32).toString('base64url');
  const session = await Session.create({
    tokenHash: hashToken(token),
    username,
    expiresAt: new Date(Date.now() + SESSION_HOURS * 60 * 60 * 1000),
  });
  return { token, session };
}

function bearerToken(req) {
  const match = /^Bearer ([A-Za-z0-9_-]{20,200})$/.exec(req.get('Authorization') || '');
  return match ? match[1] : null;
}

// The TTL index removes expired sessions eventually; the date check makes expiry exact.
async function findSession(token) {
  if (!token) return null;
  return Session.findOne({ tokenHash: hashToken(token), expiresAt: { $gt: new Date() } });
}

async function deleteSession(token) {
  if (token) await Session.deleteOne({ tokenHash: hashToken(token) });
}

// Employee access is decided on every request from current server settings, so
// turning demo mode off or removing a designated account takes effect at once.
function isEmployee(session) {
  return isDesignatedEmployee(session.username) || (demoEmployeeModeEnabled() && session.demoEmployee === true);
}

function sessionUser(session) {
  const designated = isDesignatedEmployee(session.username);
  return {
    username: session.username,
    designatedEmployee: designated,
    demoEmployee: !designated && demoEmployeeModeEnabled() && session.demoEmployee === true,
    isEmployee: isEmployee(session),
    expiresAt: session.expiresAt,
  };
}

module.exports = { createSession, bearerToken, findSession, deleteSession, isEmployee, sessionUser };
