const express = require('express');
const { verifyCredentials, demoPassword, demoEmployeeModeEnabled, isDesignatedEmployee } = require('../auth/mockPassport');
const { createSession, sessionUser, deleteSession, bearerToken } = require('../auth/sessions');
const { requireSession } = require('../middleware/requireAuth');

const router = express.Router();

// Everything here describes or changes a sign-in, so nothing may be cached.
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// What the sign-in screens need before anyone is signed in. The demo password is
// shown on the simulated Pitt Passport page, so it is not a secret.
router.get('/config', (req, res) => {
  res.json({
    provider: 'mock-pitt-passport',
    demoPassword: demoPassword(),
    demoEmployeeMode: demoEmployeeModeEnabled(),
  });
});

// Kept for older clients and docs: reports whether demo employee mode exists.
router.get('/demo', (req, res) => {
  res.json({ enabled: demoEmployeeModeEnabled() });
});

// Simulated Pitt Passport sign-in. The app never creates its own account or
// password; the session only records the verified Pitt username.
router.post('/passport', async (req, res) => {
  const { username, password } = req.body ?? {};
  const verified = verifyCredentials(username, password);
  if (!verified) {
    return res.status(401).json({ error: 'Sign-in did not complete. Check your Pitt username and password, then try again.' });
  }
  const { token, session } = await createSession(verified);
  return res.status(201).json({ token, user: sessionUser(session) });
});

router.get('/session', requireSession, (req, res) => {
  res.json({ user: sessionUser(req.session) });
});

// Turns demo employee mode on or off for the current session only.
router.put('/session/employee-mode', requireSession, async (req, res) => {
  if (!demoEmployeeModeEnabled()) {
    return res.status(403).json({ error: 'Demo employee mode is turned off on this server.' });
  }
  const { enabled } = req.body ?? {};
  if (typeof enabled !== 'boolean') {
    return res.status(400).json({ error: 'enabled must be true or false.' });
  }
  if (isDesignatedEmployee(req.session.username)) {
    return res.json({ user: sessionUser(req.session) });
  }
  req.session.demoEmployee = enabled;
  await req.session.save();
  return res.json({ user: sessionUser(req.session) });
});

// Signing out deletes the session, so the same token can never be used again.
router.post('/logout', async (req, res) => {
  await deleteSession(bearerToken(req));
  res.status(204).end();
});

module.exports = router;
