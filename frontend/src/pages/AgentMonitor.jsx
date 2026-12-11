import api from '../api';
import { useFetch, StatCard, fmt, pretty, Alert } from '../components/ui.jsx';

export default function AgentMonitor() {
  const { data: d, error } = useFetch(() => api.get('/admin/agents').then((r) => r.data), [], 4000);
  if (!d) return <><h1>Agent monitor</h1><Alert>{error}</Alert><p className="muted">Loading…</p></>;
  const run = (s) => d.runs.find((x) => x.status === s)?.n || 0;
  return (<>
    <div className="page-head"><h1>Agent monitor</h1><span className="muted">Auto-refreshing</span></div>
    <div className="stats">
      <StatCard label="Ollama" value={d.ollama.reachable ? (d.ollama.modelInstalled ? 'Online' : 'Model missing') : 'Offline'} tone={d.ollama.reachable && d.ollama.modelInstalled ? 'good' : 'bad'} hint={d.ollama.model} />
      <StatCard label="Background worker" value={d.worker.running ? 'Running' : 'Stopped'} tone={d.worker.running ? 'good' : 'bad'} hint={`${d.worker.activeRuns} active run(s)`} />
      <StatCard label="Workflows running/queued" value={run('running') + run('queued')} />
      <StatCard label="Paused (waiting on humans)" value={run('paused')} tone="warn" />
      <StatCard label="Failed workflows" value={run('failed')} tone={run('failed') ? 'bad' : ''} />
    </div>
    <div className="agents">{d.agents.map((a) => (
      <div className="card agent" key={a.name}>
        <div className="agent-head"><h3>{pretty(a.name)}</h3><small className="muted">last active {fmt(a.last_active)}</small></div>
        <div className="agent-nums">
          <div><b>{a.total}</b><small>actions</small></div><div><b>{a.success}</b><small>success</small></div>
          <div className={a.failure ? 'bad' : ''}><b>{a.failure}</b><small>failed</small></div><div className={a.denied ? 'bad' : ''}><b>{a.denied}</b><small>denied</small></div>
          <div className={a.flagged ? 'warn' : ''}><b>{a.flagged}</b><small>flagged</small></div><div><b>{a.avg_ms ?? '—'}</b><small>avg ms</small></div>
        </div>
        <p className="muted small">Tool calls: {a.toolCalls.allowed || 0} allowed · {a.toolCalls.denied || 0} denied</p>
        <details><summary>Authorised tools ({a.permissions.length})</summary><div className="tags">{a.permissions.map((p) => <code key={p}>{p}</code>)}</div></details>
      </div>))}</div>
    <div className="card"><h3>Recent security events</h3>
      {!d.recentDenied.length ? <p className="muted">No denied tool calls or injection flags recorded.</p> :
        <ul className="timeline">{d.recentDenied.map((e) => <li key={e.id} className="flagged"><div className="t-head"><b>{pretty(e.agent)}</b> · {pretty(e.action)}<small>{fmt(e.created_at)}</small></div><p>{e.decision_summary}</p></li>)}</ul>}
    </div>
  </>);
}
