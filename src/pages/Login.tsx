import { useState, type FormEvent } from 'react';
import { remember, supabase } from '../lib/supabase';
import { toast } from '../components/ui';

type Mode = 'in' | 'up' | 'reset' | 'checkEmail' | 'resetSent';

export function LoginPage() {
  const [mode, setMode] = useState<Mode>('in');
  const [email, setEmail] = useState(remember.email);
  const [keep, setKeep] = useState(remember.on);
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [kind, setKind] = useState<'' | 'company' | 'ship'>('');

  const resend = async () => {
    setBusy(true);
    const { error } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: location.origin } });
    setBusy(false);
    toast(error ? (/rate|seconds/i.test(error.message) ? 'Please wait a minute before asking for another email.' : error.message) : 'Confirmation email sent again');
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(''); setUnconfirmed(false);
    try {
      if (mode === 'in') {
        remember.set(keep, email);
        const { error } = await supabase.auth.signInWithPassword({ email, password: pw });
        if (error) {
          if (/not confirmed/i.test(error.message)) { setUnconfirmed(true); setError('Your email is not confirmed yet. Open the confirmation email we sent you, or send it again below.'); }
          else if (/invalid login/i.test(error.message)) setError('Email or password is not right. Try again, or use Forgot password.');
          else setError(error.message);
        }
      } else if (mode === 'up') {
        if (!kind) { setError('Please choose whether you are a company or a ship.'); return; }
        // remembered with the account, so after confirming the email the right form opens
        const { data, error } = await supabase.auth.signUp({ email, password: pw, options: { emailRedirectTo: location.origin, data: { account_type: kind } } });
        if (error) setError(/already registered/i.test(error.message) ? 'This email already has an account. Please sign in instead.' : error.message);
        else if (data.user && data.user.identities?.length === 0) setError('This email already has an account. Please sign in, or use Forgot password.');
        else if (!data.session) setMode('checkEmail');      // confirmation is switched on: wait for the email
        // with confirmation switched off, a session comes back and the app signs straight in
      } else if (mode === 'reset') {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/#/account' });
        if (error) setError(error.message); else setMode('resetSent');
      }
    } catch (err) {
      setError((err as Error).message);
    } finally { setBusy(false); }
  };

  const hero = (
    <div className="hero"><img className="brandlogo" src="/brand/logo.webp" alt="Mariner's Update" /><span className="tag">Troubleshooting required?</span><h1>MarineFix Remote</h1>
      <p className="mute" style={{ margin: '6px 0 0' }}>Remote technical, electrical, IT and marine support for ships.</p></div>
  );

  if (mode === 'checkEmail' || mode === 'resetSent') {
    return (
      <div style={{ maxWidth: 440, margin: '30px auto' }}>
        {hero}
        <div className="card act" style={{ display: 'grid', gap: 12, marginTop: 16 }} role="status">
          <h2>Check your email</h2>
          <p style={{ margin: 0 }}>We sent {mode === 'checkEmail' ? 'a confirmation link' : 'a password reset link'} to <b>{email}</b>. Open that email and tap the link{mode === 'checkEmail' ? ' to confirm your account, then come back and sign in' : ''}.</p>
          <p className="sm mute" style={{ margin: 0 }}>Not there after a few minutes? Check your <b>spam or junk</b> folder, and make sure the email address above is right.</p>
          {mode === 'checkEmail' && <button className="btn b2" disabled={busy} onClick={resend}>Send the email again</button>}
          <button className="btn gh" onClick={() => { setMode('in'); setError(''); }}>Back to sign in</button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 440, margin: '30px auto' }}>
      {hero}
      <form className="card" onSubmit={submit} style={{ display: 'grid', gap: 12, marginTop: 16 }}>
        <h2>{mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create an account' : 'Reset your password'}</h2>
        {mode === 'up' && (
          <label>I am registering as
            <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} required>
              <option value="">Choose one</option>
              <option value="company">A company (manager or superintendent ashore)</option>
              <option value="ship">A ship (crew on board)</option>
            </select>
          </label>
        )}
        <label>Email<input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        {mode !== 'reset' && <label>Password{mode === 'up' && <small> at least 8 characters</small>}<input type="password" autoComplete={mode === 'up' ? 'new-password' : 'current-password'} minLength={8} required value={pw} onChange={(e) => setPw(e.target.value)} /></label>}
        {mode === 'in' && <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} style={{ width: 22, height: 22, minHeight: 0, margin: 0 }} />Remember me on this device</label>}
        {error && <p role="alert" style={{ margin: 0, color: 'var(--red)', fontWeight: 600 }}>{error}</p>}
        <button className="btn" disabled={busy}>{busy ? 'Please wait…' : mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create account' : 'Send reset link'}</button>
        {unconfirmed && <button type="button" className="btn b2" disabled={busy} onClick={resend}>Send the confirmation email again</button>}
        <div className="row sm" style={{ justifyContent: 'space-between' }}>
          {mode !== 'in' ? <button type="button" className="btn gh sm" onClick={() => { setMode('in'); setError(''); }}>I have an account</button>
            : <button type="button" className="btn gh sm" onClick={() => { setMode('up'); setError(''); }}>New here? Create an account</button>}
          {mode === 'in' && <button type="button" className="btn gh sm" onClick={() => { setMode('reset'); setError(''); }}>Forgot password</button>}
        </div>
        <p className="sm mute" style={{ margin: 0 }}>Experts don't create an account here: open the invitation link from MarineFix Control.</p>
        <a className="btn gh sm" href="/demo.html" target="_blank" rel="noopener" style={{ justifySelf: 'start' }}>See how it works: open the demo</a>
      </form>
    </div>
  );
}
