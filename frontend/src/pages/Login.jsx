import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { errMsg } from '../api';
import { Alert } from '../components/ui.jsx';

const DEMO = [['Student', 'aarav@student.campusflow.edu'], ['Staff (Academic)', 'acad.priya@campusflow.edu'], ['Admin', 'admin@campusflow.edu']];

export default function Login() {
  const { login } = useAuth(); const nav = useNavigate();
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await login(email, password); nav('/'); } catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  };
  return (
    <div className="auth-page">
      <div className="auth-hero"><h1>CampusFlow AI</h1><p>Autonomous multi-agent college administration. Six AI agents handle the routine work; humans make every official decision.</p></div>
      <form className="card auth-card" onSubmit={submit}>
        <h2>Sign in</h2>
        <Alert>{error}</Alert>
        <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus /></label>
        <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        <button className="btn" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="muted">New student? <Link to="/register">Create an account</Link></p>
        <div className="demo-box"><small>Demo accounts (seeded, password <code>Password@123</code>) — click to fill:</small>
          <div className="row wrap">{DEMO.map(([l, e]) => <button type="button" key={e} className="btn ghost sm" onClick={() => { setEmail(e); setPassword('Password@123'); }}>{l}</button>)}</div>
        </div>
      </form>
    </div>
  );
}
