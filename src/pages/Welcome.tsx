import { useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import type { EmailOtpType } from '@supabase/supabase-js';
import { useAuth } from '../auth/AuthProvider';
import { supabase } from '../lib/supabase';

/**
 * Landing page for an expert's invitation link. The token is only used when the expert taps
 * Continue, so link previews (WhatsApp, email scanners) can't use it up first.
 */
export function WelcomePage() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const auth = useAuth();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const th = params.get('th') || '';
  const ty = (params.get('ty') === 'magiclink' ? 'magiclink' : 'invite') as EmailOtpType;
  const signedInAs = auth.kind === 'ready' ? auth.session.user.email : auth.kind !== 'loading' && auth.kind !== 'signedOut' ? auth.session.user.email : '';

  const go = async () => {
    setBusy(true); setErr('');
    if (signedInAs) await auth.signOut();
    const { error } = await supabase.auth.verifyOtp({ token_hash: th, type: ty });
    setBusy(false);
    if (error) {
      setErr(/expired|invalid|not found/i.test(error.message)
        ? 'This invitation link has expired or was already used. Please ask MarineFix Control to send you a new link.'
        : error.message);
      return;
    }
    nav('/', { replace: true });   // the app now asks the new expert to choose a password
  };

  return (
    <div style={{ maxWidth: 460, margin: '30px auto' }}>
      <div className="hero"><img className="brandlogo" src="/brand/logo.webp" alt="Mariner's Update" /><span className="tag">Expert invitation</span><h1>Welcome to MarineFix Remote</h1>
        <p className="mute" style={{ margin: '6px 0 0' }}>MarineFix Control has invited you to help ships as a remote expert.</p></div>
      <div className="card" style={{ display: 'grid', gap: 12, marginTop: 16 }}>
        <ol className="tree" style={{ margin: 0 }}>
          <li className="on"><b>1. Open your invitation</b> (you are here)</li>
          <li><b>2. Choose your password</b></li>
          <li><b>3. Start helping ships</b>: cases assigned to you appear in the app</li>
        </ol>
        {!th && <p role="alert" style={{ margin: 0, color: 'var(--red)', fontWeight: 600 }}>This link is incomplete. Please open the full link MarineFix Control sent you.</p>}
        {signedInAs && <p className="sm" style={{ margin: 0 }}>This device is signed in as <b>{signedInAs}</b>. Continuing signs that account out.</p>}
        {err && <p role="alert" style={{ margin: 0, color: 'var(--red)', fontWeight: 600 }}>{err}</p>}
        <button className="btn" disabled={busy || !th} onClick={go}>{busy ? 'Please wait…' : 'Continue'}</button>
        <p className="sm mute" style={{ margin: 0 }}>You don't need to create an account or sign in. Your account is already made for you.</p>
      </div>
    </div>
  );
}
