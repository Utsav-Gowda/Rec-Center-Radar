import React, { useEffect, useRef, useState } from 'react';
import { passportSignIn } from '../../auth.js';

// Simulated Pitt Passport sign-in page (US6). It stands in for the university's
// SSO service in the class demo, is labeled as simulated, and only accepts the
// shared demo password, so nobody should type a real Pitt password here.
export default function MockPittPassport({ demoPassword, onSignedIn, onCancel }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const usernameRef = useRef(null);
  const errorRef = useRef(null);

  useEffect(() => { usernameRef.current?.focus(); }, []);
  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    if (!username.trim() || !password) {
      setError('Sign-in did not complete. Enter your Pitt username and password.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const user = await passportSignIn(username.trim(), password);
      onSignedIn(user);
    } catch (failure) {
      setPassword('');
      setError(failure instanceof TypeError
        ? 'Sign-in did not complete. Pitt Passport could not be reached. Check your connection and try again.'
        : failure.message);
      setBusy(false);
    }
  }

  return (
    <div className="passport-page">
      <header className="passport-band">
        <span className="passport-wordmark">Pitt Passport</span>
        <span className="passport-sim-tag">Simulated</span>
      </header>
      <main className="passport-main">
        <form className="passport-card" onSubmit={submit} noValidate aria-labelledby="passport-heading">
          <h1 id="passport-heading">Sign in</h1>
          <p className="passport-for">to continue to Rec-Center Radar</p>
          <p className="passport-warning">
            This is a stand-in for Pitt Passport, built for a class project. Don’t enter your real Pitt password.
          </p>
          {error ? <p role="alert" tabIndex={-1} ref={errorRef} className="passport-error">{error}</p> : null}
          <label htmlFor="passport-username">Pitt username</label>
          <input id="passport-username" ref={usernameRef} name="username" autoComplete="off" autoCapitalize="none"
            spellCheck={false} value={username} onChange={(event) => setUsername(event.target.value)}
            aria-describedby="passport-username-hint" disabled={busy} />
          <p id="passport-username-hint" className="passport-hint">Letters then numbers, like abc123</p>
          <label htmlFor="passport-password">Password</label>
          <input id="passport-password" name="password" type="password" autoComplete="off"
            value={password} onChange={(event) => setPassword(event.target.value)}
            aria-describedby="passport-password-hint" disabled={busy} />
          <p id="passport-password-hint" className="passport-hint">
            Demo password: <code>{demoPassword || 'see the project README'}</code>
          </p>
          <div className="passport-actions">
            <button type="submit" className="passport-submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
            <button type="button" className="passport-cancel" onClick={onCancel} disabled={busy}>Cancel</button>
          </div>
        </form>
      </main>
    </div>
  );
}
