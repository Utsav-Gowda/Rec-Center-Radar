import React from 'react';

// Shown to anyone who is not signed in (US6). The app has no accounts of its own:
// the only way in is the Pitt Passport button.
export default function SignInLanding({ notice, onSignIn, disabled }) {
  return (
    <section className="landing" aria-labelledby="landing-heading">
      <svg className="landing-radar" viewBox="0 0 200 200" aria-hidden="true" focusable="false">
        <circle cx="100" cy="100" r="92" className="radar-ring" />
        <circle cx="100" cy="100" r="62" className="radar-ring" />
        <circle cx="100" cy="100" r="32" className="radar-ring" />
        <line x1="100" y1="8" x2="100" y2="192" className="radar-axis" />
        <line x1="8" y1="100" x2="192" y2="100" className="radar-axis" />
        <g className="radar-sweep">
          <path d="M100 100 L100 8 A92 92 0 0 1 165 35 Z" className="radar-beam" />
        </g>
        <circle cx="138" cy="66" r="6" className="radar-blip" />
        <circle cx="70" cy="132" r="4" className="radar-blip radar-blip-dim" />
      </svg>
      <div className="landing-copy">
        <h1 id="landing-heading">Rec-Center Radar</h1>
        <p className="landing-lede">Find equipment at the Pitt rec center and see whether it’s working before you walk over.</p>
        {notice ? <p role="alert" className={`landing-notice landing-notice-${notice.tone}`}>{notice.text}</p> : null}
        <button type="button" className="passport-button" onClick={onSignIn} disabled={disabled}>
          Sign in with Pitt Passport
        </button>
        <p className="landing-fine">Use your Pitt account. Rec-Center Radar doesn’t have its own usernames or passwords.</p>
      </div>
    </section>
  );
}
