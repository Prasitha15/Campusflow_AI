import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api';
import { useFetch, fmt, pretty, Alert } from '../components/ui.jsx';

const AGENTS = ['classification', 'verification', 'routing', 'approval', 'document', 'notification', 'workflow_controller'];
export default function AuditLogs() {
  const [agent, setAgent] = useState(''); const [status, setStatus] = useState(''); const [q, setQ] = useState('');
  const { data, error, loading } = useFetch(() => api.get('/admin/audit', { params: { agent: agent || undefined, status: status || undefined, q: q || undefined, limit: 200 } }).then((r) => r.data.logs), [agent, status, q], 8000);
  return (<>
    <div className="page-head"><h1>Audit logs</h1></div>
    <div className="card">
      <div className="filters">
        <select value={agent} onChange={(e) => setAgent(e.target.value)}><option value="">All agents</option>{AGENTS.map((a) => <option key={a} value={a}>{pretty(a)}</option>)}</select>
        <select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All outcomes</option>{['success', 'failure', 'denied', 'flagged'].map((s) => <option key={s}>{s}</option>)}</select>
        <input placeholder="Search decision summaries…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <Alert>{error}</Alert>
      {loading ? <p className="muted">Loading…</p> : <div className="table-wrap"><table>
        <thead><tr><th>Time</th><th>Request</th><th>Agent</th><th>Action</th><th>Outcome</th><th>Decision summary</th><th>ms</th></tr></thead>
        <tbody>{data.map((l) => (
          <tr key={l.id}><td className="nowrap">{fmt(l.created_at)}</td><td>{l.request_id ? <Link to={`/requests/${l.request_id}`}>{l.ref_no}</Link> : '—'}</td><td>{pretty(l.agent)}</td><td>{pretty(l.action)}</td>
            <td><span className={`badge ${l.status === 'success' ? 'st-completed' : l.status === 'flagged' ? 'st-pending_approval' : 'st-failed'}`}>{l.status}</span></td>
            <td className="wide">{l.decision_summary}{l.actor ? <small className="muted"> — by {l.actor}</small> : null}{l.is_synthetic ? <small className="muted"> (synthetic)</small> : null}</td><td>{l.duration_ms ?? ''}</td></tr>))}</tbody>
      </table></div>}
    </div>
  </>);
}
