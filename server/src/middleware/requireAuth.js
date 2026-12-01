const { bearerToken, findSession, isEmployee } = require('../auth/sessions');

// US6: features that need a signed-in Pitt account.
async function requireSession(req, res, next) {
  const token = bearerToken(req);
  const session = await findSession(token);
  if (!session) {
    return res.status(401).json({ error: 'Sign in with Pitt Passport to continue.' });
  }
  req.session = session;
  return next();
}

// US6: employee features (status updates, registration, relocation, announcements).
async function requireEmployee(req, res, next) {
  return requireSession(req, res, () => {
    if (!isEmployee(req.session)) {
      return res.status(403).json({ error: 'Only gym employees can use this feature.' });
    }
    req.employee = { id: req.session.username };
    return next();
  });
}

module.exports = { requireSession, requireEmployee };
