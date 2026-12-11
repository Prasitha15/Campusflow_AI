import { useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errMsg } from '../api';
import { useFetch, fmt, pretty, Alert } from '../components/ui.jsx';

export default function Workflows() {
  const { data, error, reload } = useFetch(() => api.get('/admin/workflows').then((r) => r.data.workflows), [], 4000);
  const [msg, setMsg] = useState('');
  const retry = async (id) => { setMsg(''); try { await api.post(`/admin/workflows/${id}/retry`); reload(); } catch (e) { setMsg(errMsg(e)); } };
  return (<>
    <div className="page-head"><h1>Workflows & recovery</h1></div>
    <p className="muted">Each run is checkpointed after every stage. Interrupted runs are re-queued automatically on server restart; failed runs can be retried from their last stage.</p>
    <Alert>{error || msg}</Alert>
    <div className="card"><div className="table-wrap"><table>
      <thead><tr><th>Request</th><th>State</th><th>Stage</th><th>Checkpoints</th><th>Attempts</th><th>Last error</th><th>Updated</th><th /></tr></thead>
      <tbody>{(data || []).map((w) => (
        <tr key={w.id}><td><Link to={`/requests/${w.request_id}`}>{w.ref_no}</Link><br /><small className="muted">{w.title}</small></td>
          <td><span className={`badge wf-${w.status}`}>{w.status}{w.pause_reason ? ` · ${w.pause_reason}` : ''}</span></td><td>{pretty(w.current_stage)}</td><td>{w.checkpoints}</td><td>{w.attempts}</td>
          <td className="wide small">{w.last_error || '—'}</td><td className="nowrap">{fmt(w.updated_at)}</td>
          <td>{w.status === 'failed' && <button className="btn sm" onClick={() => retry(w.id)}>Retry</button>}</td></tr>))}</tbody>
    </table></div></div>
  </>);
}
