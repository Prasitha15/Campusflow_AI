import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { errMsg } from '../api';
import { Alert } from '../components/ui.jsx';

export default function Register() {
  const { register } = useAuth(); const nav = useNavigate();
  const [f, setF] = useState({ name: '', email: '', password: '', roll_no: '', program: '', year_of_study: '' });
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await register(f); nav('/'); } catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  };
  return (
    <div className="auth-page">
      <div className="auth-hero"><h1>Student registration</h1><p>Your roll number, program and year help the Verification Agent process requests without asking you again.</p></div>
      <form className="card auth-card" onSubmit={submit}>
        <h2>Create account</h2>
        <Alert>{error}</Alert>
        <label>Full name<input value={f.name} onChange={set('name')} required /></label>
        <label>Email<input type="email" value={f.email} onChange={set('email')} required /></label>
        <label>Password (min 8 characters)<input type="password" minLength={8} value={f.password} onChange={set('password')} required /></label>
        <label>Roll number<input value={f.roll_no} onChange={set('roll_no')} /></label>
        <label>Program<input value={f.program} onChange={set('program')} placeholder="e.g. B.Tech Computer Science" /></label>
        <label>Year of study<select value={f.year_of_study} onChange={set('year_of_study')}><option value="">Select…</option>{[1, 2, 3, 4, 5].map((y) => <option key={y}>{y}</option>)}</select></label>
        <button className="btn" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button>
        <p className="muted">Already registered? <Link to="/login">Sign in</Link></p>
      </form>
    </div>
  );
}
