import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api';
import { useAuth } from '../auth.jsx';
import { useFetch, StatusBadge, STATUS_LABEL, fmt, pretty, Alert } from '../components/ui.jsx';

export default function Requests() {
  const { user } = useAuth();
  const [status, setStatus] = useState(''); const [q, setQ] = useState('');
  const { data, error, loading } = useFetch(() => api.get('/requests', { params: { status: status || undefined, q: q || undefined } }).then((r) => r.data.requests), [status, q], 6000);
  return (<>
    <div className="page-head"><h1>{user.role === 'student' ? 'My requests' : user.role === 'staff' ? 'Department requests' : 'All requests'}</h1>
      {user.role === 'student' && <Link className="btn" to="/requests/new">+ New request</Link>}</div>
    <div className="card">
      <div className="filters">
        <input placeholder="Search title or reference…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </div>
      <Alert>{error}</Alert>
      {loading ? <p className="muted">Loading…</p> : !data?.length ? <p className="muted">No requests match.</p> : (
        <div className="table-wrap"><table>
          <thead><tr><th>Ref</th><th>Title</th>{user.role !== 'student' && <th>Student</th>}<th>Category</th><th>Department</th><th>Urgency</th><th>Status</th><th>Created</th></tr></thead>
          <tbody>{data.map((r) => (
            <tr key={r.id}><td><Link to={`/requests/${r.id}`}>{r.ref_no}</Link></td><td>{r.title}{r.security_flag ? <span className="badge st-failed ml">⚠ flagged</span> : null}</td>
              {user.role !== 'student' && <td>{r.student_name}</td>}<td>{pretty(r.category)}</td><td>{r.department_name || '—'}</td><td>{pretty(r.urgency)}</td>
              <td><StatusBadge status={r.status} /></td><td>{fmt(r.created_at)}</td></tr>))}</tbody>
        </table></div>)}
    </div>
  </>);
}
