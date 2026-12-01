import { apiUrl } from './api.js';

// US6 session token for the simulated Pitt Passport. Kept in sessionStorage so a
// page refresh stays signed in, while closing the tab or signing out forgets it.
const STORAGE_KEY = 'rec-center-radar.session';
let memoryToken; // undefined until first read from sessionStorage

function storage() {
  try { return window.sessionStorage; } catch { return null; } // blocked storage falls back to memory
}

export function getSessionToken() {
  if (memoryToken === undefined) {
    try { memoryToken = storage()?.getItem(STORAGE_KEY) ?? null; } catch { memoryToken = null; }
  }
  return memoryToken;
}

export function setSessionToken(token) {
  memoryToken = token || null;
  try {
    if (token) storage()?.setItem(STORAGE_KEY, token);
    else storage()?.removeItem(STORAGE_KEY);
  } catch { /* memory copy still works */ }
}

// Headers for requests that need the signed-in account.
export function authHeaders() {
  const token = getSessionToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function readJson(response) {
  return response.json().catch(() => ({}));
}

export async function fetchAuthConfig(signal) {
  const response = await fetch(apiUrl('/api/auth/config'), { signal });
  if (!response.ok) throw new Error('Could not load sign-in settings.');
  return response.json();
}

// Resolves to the user, or null when the stored session is missing or expired.
export async function restoreSession(signal) {
  if (!getSessionToken()) return null;
  const response = await fetch(apiUrl('/api/auth/session'), { headers: authHeaders(), signal });
  if (response.status === 401) { setSessionToken(null); return null; }
  if (!response.ok) throw new Error('Could not check your sign-in.');
  return (await response.json()).user;
}

export async function passportSignIn(username, password) {
  const response = await fetch(apiUrl('/api/auth/passport'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const payload = await readJson(response);
  if (!response.ok || !payload.token) {
    throw new Error(payload.error || 'Sign-in did not complete. Try again.');
  }
  setSessionToken(payload.token);
  return payload.user;
}

export async function setEmployeeMode(enabled) {
  const response = await fetch(apiUrl('/api/auth/session/employee-mode'), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ enabled }),
  });
  const payload = await readJson(response);
  if (!response.ok) {
    const error = new Error(payload.error || 'Could not change employee mode.');
    error.status = response.status;
    throw error;
  }
  return payload.user;
}

// Always forgets the local token, even if the server cannot be reached.
export async function signOut() {
  const headers = authHeaders();
  setSessionToken(null);
  try {
    await fetch(apiUrl('/api/auth/logout'), { method: 'POST', headers });
  } catch { /* the token is already gone from this browser */ }
}
