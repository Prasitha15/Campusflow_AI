import { useState } from 'react';
import api, { errMsg } from '../api';
import { useAuth } from '../auth.jsx';
import { Alert } from '../components/ui.jsx';

export default function Profile() {
  const { user, setUser } = useAuth();
  const [f, setF] = useState({ roll_no: user.roll_no || '', program: user.program || '', year_of_study: user.year_of_study || '' });
  const [msg, setMsg] = useState(''); const [error, setError] = useState('');
  const save = async (e) => {
    e.preventDefault(); setMsg(''); setError('');
    try { const r = await api.put('/auth/me', f); setUser(r.data.user); setMsg('Profile saved.'); } catch (err) { setError(errMsg(err)); }
  };
  return (<>
    <div className="page-head"><h1>My profile</h1></div>
    <form className="card narrow" onSubmit={save}>
      <p className="muted">{user.name} · {user.email}. The Verification Agent checks these fields before routing your requests.</p>
      <Alert>{error}</Alert><Alert kind="success">{msg}</Alert>
      <label>Roll number<input value={f.roll_no} onChange={(e) => setF({ ...f, roll_no: e.target.value })} /></label>
      <label>Program<input value={f.program} onChange={(e) => setF({ ...f, program: e.target.value })} /></label>
      <label>Year of study<select value={f.year_of_study} onChange={(e) => setF({ ...f, year_of_study: e.target.value })}><option value="">Select…</option>{[1, 2, 3, 4, 5].map((y) => <option key={y}>{y}</option>)}</select></label>
      <button className="btn">Save profile</button>
    </form>
  </>);
}
