import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { toast } from '../components/ui';

export function LoginPage() {
  const [mode, setMode] = useState<'in' | 'up' | 'reset'>('in');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setNote('');
    try {
      if (mode === 'in') {
        const { error } = await supabase.auth.signInWithPassword({ email, password: pw });
        if (error) throw error;
      } else if (mode === 'up') {
        const { data, error } = await supabase.auth.signUp({ email, password: pw, options: { emailRedirectTo: location.origin } });
        if (error) throw error;
        if (!data.session) setNote('Check your email and tap the link to confirm your address, then sign in.');
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/#/account' });
        if (error) throw error;
        setNote('If that email is registered, a reset link is on its way.');
      }
    } catch (err) {
      toast((err as Error).message);
    } finally { setBusy(false); }
  };

  return (
    <div style={{ maxWidth: 440, margin: '30px auto' }}>
      <div className="hero"><span className="tag">Troubleshooting required?</span><h1>MarineFix Remote</h1>
        <p className="mute" style={{ margin: '6px 0 0' }}>Remote technical, electrical, IT and marine support for ships.</p></div>
      <form className="card" onSubmit={submit} style={{ display: 'grid', gap: 12, marginTop: 16 }}>
        <h2>{mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create an account' : 'Reset your password'}</h2>
        <label>Email<input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        {mode !== 'reset' && <label>Password<input type="password" autoComplete={mode === 'up' ? 'new-password' : 'current-password'} minLength={8} required value={pw} onChange={(e) => setPw(e.target.value)} /></label>}
        <button className="btn" disabled={busy}>{mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create account' : 'Send reset link'}</button>
        {note && <p className="sm" style={{ margin: 0 }}>{note}</p>}
        <div className="row sm" style={{ justifyContent: 'space-between' }}>
          {mode !== 'in' ? <button type="button" className="btn gh sm" onClick={() => setMode('in')}>I have an account</button>
            : <button type="button" className="btn gh sm" onClick={() => setMode('up')}>New here? Create an account</button>}
          {mode === 'in' && <button type="button" className="btn gh sm" onClick={() => setMode('reset')}>Forgot password</button>}
        </div>
        <p className="sm mute" style={{ margin: 0 }}>Ship crew: create an account, then enter the join code from your company's manager. Companies: create an account, then register your company. Experts: use the invitation email from MarineFix Control.</p>
      </form>
    </div>
  );
}
