import React, { useEffect, useState } from 'react';
import EquipmentPortal from './components/PittCommunityMemberUI/EquipmentPortal/EquipmentPortal.jsx';
import RegisterEquipment from './components/GymEmployeeUI/RegisterEquipment.jsx';
import UpdateEquipmentStatus from './components/GymEmployeeUI/UpdateEquipmentStatus.jsx';
import FloorMap from './components/PittCommunityMemberUI/EquipmentPortal/FloorMap.jsx';
import SignInLanding from './components/SignIn/SignInLanding.jsx';
import MockPittPassport from './components/SignIn/MockPittPassport.jsx';
import { fetchAuthConfig, restoreSession, setEmployeeMode, signOut } from './auth.js';

const NOTICES = {
  cancelled: { tone: 'error', text: 'Sign-in did not complete because Pitt Passport sign-in was cancelled. Sign in to use Rec-Center Radar.' },
  signedOut: { tone: 'info', text: 'You’re signed out. Sign in again to use Rec-Center Radar.' },
  expired: { tone: 'error', text: 'Your sign-in expired. Sign in again to continue.' },
  unreachable: { tone: 'error', text: 'Could not check your sign-in because the server didn’t respond. Try signing in again.' },
};

export default function App() {
  // checking → signedOut ⇄ passport → signedIn (US6)
  const [phase, setPhase] = useState('checking');
  const [reveal, setReveal] = useState(false);
  const [user, setUser] = useState(null);
  const [config, setConfig] = useState({});
  const [notice, setNotice] = useState(null);
  const [modeError, setModeError] = useState('');
  const [modeBusy, setModeBusy] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  // The machine the floor map should open and outline: a new registration or a search result (US2).
  const [mapFocus, setMapFocus] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchAuthConfig(controller.signal)
      .then((data) => { if (!controller.signal.aborted) setConfig(data); })
      .catch(() => {}); // The sign-in page still works; it just can't show the demo password.
    restoreSession(controller.signal)
      .then((restored) => {
        if (controller.signal.aborted) return;
        setUser(restored);
        setPhase(restored ? 'signedIn' : 'signedOut');
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setNotice(NOTICES.unreachable);
        setPhase('signedOut');
      });
    return () => controller.abort();
  }, []);

  function endSession(reason) {
    setUser(null);
    setMapFocus(null);
    setModeError('');
    setNotice(NOTICES[reason]);
    setPhase('signedOut');
  }

  async function handleSignOut() {
    await signOut();
    endSession('signedOut');
  }

  async function toggleEmployeeMode(enabled) {
    setModeBusy(true);
    setModeError('');
    try {
      setUser(await setEmployeeMode(enabled));
    } catch (error) {
      if (error.status === 401) { await signOut(); endSession('expired'); return; }
      setModeError(error.message);
    } finally {
      setModeBusy(false);
    }
  }

  function registered(item) {
    setMapFocus(item);
    setRefreshKey((value) => value + 1);
  }

  if (phase === 'passport') {
    return (
      <MockPittPassport
        demoPassword={config.demoPassword}
        onCancel={() => { setNotice(NOTICES.cancelled); setPhase('signedOut'); }}
        onSignedIn={(signedIn) => {
          try {
            setReveal(!sessionStorage.getItem('directory-revealed'));
            sessionStorage.setItem('directory-revealed','1');
          } catch { setReveal(false); }
          setUser(signedIn); setNotice(null); setPhase('signedIn'); }}
      />
    );
  }

  if (phase !== 'signedIn') {
    return (
      <main className="container">
        {phase === 'checking'
          ? <p role="status" className="status-line">Checking your sign-in…</p>
          : <SignInLanding notice={notice} onSignIn={() => setPhase('passport')} />}
      </main>
    );
  }

  return (
    <main className={reveal ? "container signed-in reveal" : "container signed-in"}>
      <header className="site-header site-header-signed-in">
        <h1>Rec-Center Radar</h1><span className="building-name">Pitt Recreation and Wellness Center</span>
        <div className="account">
          <span>Signed in as <strong>{user.username}</strong></span>
          <button type="button" onClick={handleSignOut}>Sign out</button>
        </div>
      </header>
      {user.designatedEmployee ? (
        <p className="employee-mode">Your account is designated as a gym employee, so employee tools are on.</p>
      ) : config.demoEmployeeMode ? (
        <fieldset className="employee-mode">
          <legend>Demo employee mode</legend>
          <label>
            <input type="checkbox" checked={user.isEmployee} disabled={modeBusy}
              onChange={(event) => toggleEmployeeMode(event.target.checked)} />
            {' '}Use employee tools as {user.username}
          </label>
          <p>For the class demo. Changes you make are recorded under your username.</p>
          {modeError ? <p role="alert" className="field-error">{modeError}</p> : null}
        </fieldset>
      ) : null}
      {user.isEmployee ? (
        <>
          <UpdateEquipmentStatus
            refreshKey={refreshKey}
            onUpdated={() => setRefreshKey((value) => value + 1)}
          />
          <RegisterEquipment employeeId={user.username} onCreated={registered} />
        </>
      ) : null}
      <EquipmentPortal refreshKey={refreshKey} onShowOnMap={(item) => setMapFocus({ ...item, scrollToMap: true })}>
      {known => <FloorMap refreshKey={refreshKey} focusEquipment={mapFocus} known={known} />}
      </EquipmentPortal>
    </main>
  );
}
