// Simulated Pitt Passport identity provider for the class demo (US6, FR5).
//
// The real Pitt Passport is a university SSO service: the app would redirect to
// it and receive a signed assertion back, never seeing the password. This module
// stands in for that service so the flow can be demonstrated without university
// credentials. It accepts Pitt-style usernames with one shared demo password and
// never stores or forwards what was typed.

const USERNAME_PATTERN = /^[a-z]{2,4}[0-9]{1,4}$/; // e.g. abc123
const DEFAULT_DEMO_PASSWORD = 'pittdemo';

function demoPassword() {
  return process.env.MOCK_PASSPORT_PASSWORD || DEFAULT_DEMO_PASSWORD;
}

function normalizeUsername(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

// Returns the verified username, or null when sign-in must not complete.
function verifyCredentials(username, password) {
  const name = normalizeUsername(username);
  if (!USERNAME_PATTERN.test(name)) return null;
  if (typeof password !== 'string' || password !== demoPassword()) return null;
  return name;
}

// Accounts designated as gym employees, e.g. EMPLOYEE_USERNAMES=emp100,rec200.
function designatedEmployees() {
  return (process.env.EMPLOYEE_USERNAMES || '')
    .split(',')
    .map(normalizeUsername)
    .filter(Boolean);
}

function isDesignatedEmployee(username) {
  return designatedEmployees().includes(normalizeUsername(username));
}

function demoEmployeeModeEnabled() {
  return process.env.DEMO_EMPLOYEE_MODE === 'true';
}

module.exports = {
  USERNAME_PATTERN,
  demoPassword,
  verifyCredentials,
  isDesignatedEmployee,
  demoEmployeeModeEnabled,
};
