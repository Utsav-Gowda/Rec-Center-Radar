import { publicAssetUrl } from '../../api.js';
import React from 'react';

// Shown to anyone who is not signed in (US6). The app has no accounts of its own:
// the only way in is the Pitt Passport button.
export default function SignInLanding({ notice, onSignIn, disabled }) {
  return (
    <section className="landing" aria-labelledby="landing-heading">
      <div className="landing-copy">
        <h1 id="landing-heading">Rec-Center Radar</h1>
        <p className="landing-lede">Find equipment at the Pitt rec center and see whether it’s working before you walk over.</p>
        {notice ? <p role="alert" className={`landing-notice landing-notice-${notice.tone}`}>{notice.text}</p> : null}
        <button type="button" className="passport-button" onClick={onSignIn} disabled={disabled}>
          Sign in with Pitt Passport
        </button>
        <p className="landing-fine">Class demo using simulated Pitt Passport.</p>
      </div>
      <figure className="landing-plan"><img src={publicAssetUrl('/floorplans/floor-4.svg')} alt="Floor 4 fitness floor plan" />
        <figcaption>Floor 4 <strong>Fitness floor</strong></figcaption>
      </figure>
    </section>
  );
}
