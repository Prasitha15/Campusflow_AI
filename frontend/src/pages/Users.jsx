import { useState } from 'react';
import api, { errMsg } from '../api';
import { useAuth } from '../auth.jsx';
import { useFetch, fmt, Alert } from '../components/ui.jsx';

export default function Users() {
  const { user: me } = useAuth();
  const { data, error, reload } = useFetch(() => api.get('/admin/users').then((r) => r.data), []);
  const [f, setF] = useState({ name: '', email: '', password: '', role: 'staff', department_id: '' });
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const create = async (e) => {
    e.preventDefault(); setMsg(''); setErr('');
    try { await api.post('/admin/users', f); setMsg('User created.'); setF({ name: '', email: '', password: '', role: 'staff', department_id: '' }); reload(); } catch (x) { setErr(errMsg(x)); }
  };
  const toggle = async (u) => { try { await api.patch(`/admin/users/${u.id}/active`, { active: !u.is_active }); reload(); } catch (x) { setErr(errMsg(x)); } };
  return (<>
    <div className="page-head"><h1>Users</h1></div>
    <Alert>{error || err}</Alert><Alert kind="success">{msg}</Alert>
    <form className="card" onSubmit={create}>
      <h3>Add staff or admin</h3>
      <div className="form-grid">
        <label>Name<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></label>
        <label>Email<input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></label>
        <label>Password<input type="password" minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required /></label>
        <label>Role<select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}><option value="staff">Department staff</option><option value="admin">Admin</option></select></label>
        {f.role === 'staff' && <label>Department<select value={f.department_id} onChange={(e) => setF({ ...f, department_id: e.target.value })} required><option value="">Select…</option>{data?.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>}
      </div>
      <button className="btn">Create user</button>
    </form>
    <div className="card"><div className="table-wrap"><table>
      <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Department</th><th>Created</th><th>Status</th><th /></tr></thead>
      <tbody>{(data?.users || []).map((u) => (
        <tr key={u.id}><td>{u.name}</td><td>{u.email}</td><td>{u.role}</td><td>{u.department_name || '—'}</td><td>{fmt(u.created_at)}</td><td>{u.is_active ? 'Active' : 'Disabled'}</td>
          <td>{u.id !== me.id && <button className="btn ghost sm" onClick={() => toggle(u)}>{u.is_active ? 'Disable' : 'Enable'}</button>}</td></tr>))}</tbody>
    </table></div></div>
  </>);
}
