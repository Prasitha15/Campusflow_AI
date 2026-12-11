import { Link } from 'react-router-dom';
import api from '../api';
import { useAuth } from '../auth.jsx';
import { useFetch, StatCard, StatusBadge, BarList, fmt, pretty, Alert } from '../components/ui.jsx';

function RequestTable({ rows, showStudent }) {
  if (!rows.length) return <p className="muted">Nothing here yet.</p>;
  return (
    <div className="table-wrap"><table>
      <thead><tr><th>Ref</th><th>Title</th>{showStudent && <th>Student</th>}<th>Category</th><th>Status</th><th>Created</th></tr></thead>
      <tbody>{rows.map((r) => (
        <tr key={r.id}><td><Link to={`/requests/${r.id}`}>{r.ref_no}</Link></td><td>{r.title}{r.security_flag ? <span className="badge st-failed ml">⚠ flagged</span> : null}</td>
          {showStudent && <td>{r.student_name}</td>}<td>{pretty(r.category)}</td><td><StatusBadge status={r.status} /></td><td>{fmt(r.created_at)}</td></tr>))}</tbody>
    </table></div>
  );
}

function StudentDash() {
  const stats = useFetch(() => api.get('/requests/stats').then((r) => r.data), [], 5000);
  const list = useFetch(() => api.get('/requests').then((r) => r.data.requests), [], 5000);
  const s = stats.data?.byStatus || {};
  return (<>
    <div className="page-head"><h1>My dashboard</h1><Link className="btn" to="/requests/new">+ New request</Link></div>
    <Alert>{stats.error}</Alert>
    <div className="stats">
      <StatCard label="Total requests" value={stats.data?.total} />
      <StatCard label="In progress" value={(s.submitted || 0) + (s.processing || 0) + (s.pending_approval || 0)} hint="AI agents or staff working" />
      <StatCard label="Need your action" value={s.needs_clarification || 0} tone={s.needs_clarification ? 'warn' : ''} hint="Workflow paused for you" />
      <StatCard label="Completed" value={s.completed || 0} tone="good" />
    </div>
    <div className="card"><h3>Recent requests</h3><RequestTable rows={(list.data || []).slice(0, 8)} /></div>
  </>);
}

function StaffDash() {
  const { user } = useAuth();
  const stats = useFetch(() => api.get('/requests/stats').then((r) => r.data), [], 5000);
  const list = useFetch(() => api.get('/requests?status=pending_approval').then((r) => r.data.requests), [], 5000);
  const s = stats.data?.byStatus || {};
  return (<>
    <div className="page-head"><h1>Staff dashboard</h1><span className="muted">Welcome, {user.name}</span></div>
    <Alert>{stats.error}</Alert>
    <div className="stats">
      <StatCard label="Awaiting approval (department)" value={s.pending_approval || 0} tone={s.pending_approval ? 'warn' : ''} />
      <StatCard label="Assigned to me" value={stats.data?.myAssigned} />
      <StatCard label="Decisions made by me" value={stats.data?.decidedByMe} />
      <StatCard label="Department total" value={stats.data?.total} />
    </div>
    <div className="card"><h3>Approval queue</h3><p className="muted">Only a human can approve official requests. Open a request to review the AI summary and decide.</p>
      <RequestTable rows={list.data || []} showStudent /></div>
  </>);
}

function AdminDash() {
  const a = useFetch(() => api.get('/admin/analytics').then((r) => r.data), [], 8000);
  const d = a.data;
  const st = (k) => d?.byStatus.find((x) => x.status === k)?.n || 0;
  const days = d?.daily || []; const maxDay = Math.max(1, ...days.map((x) => x.submitted));
  const ap = (k) => d?.approvals.find((x) => x.status === k)?.n || 0;
  const decided = ap('approved') + ap('rejected');
  return (<>
    <div className="page-head"><h1>Analytics</h1><span className="muted">Live from the database</span></div>
    <Alert>{a.error}</Alert>
    {d && <>
      <div className="stats">
        <StatCard label="Total requests" value={d.totals.total} hint={d.totals.synthetic ? `${d.totals.synthetic} synthetic demo` : null} />
        <StatCard label="Awaiting human approval" value={st('pending_approval')} tone={st('pending_approval') ? 'warn' : ''} />
        <StatCard label="Completed" value={st('completed')} tone="good" />
        <StatCard label="Avg resolution time" value={d.avgResolutionMinutes === null ? '—' : d.avgResolutionMinutes >= 120 ? `${(d.avgResolutionMinutes / 60).toFixed(1)} h` : `${d.avgResolutionMinutes} min`} />
        <StatCard label="Approval rate" value={decided ? `${Math.round((ap('approved') / decided) * 100)}%` : '—'} hint={`${decided} human decisions`} />
        <StatCard label="Injection attempts flagged" value={d.totals.flagged} tone={d.totals.flagged ? 'bad' : ''} />
      </div>
      <div className="grid2">
        <div className="card"><h3>Requests per day (last 14 days)</h3>
          {days.length ? <div className="columns">{days.map((x) => (
            <div key={x.day} className="col" title={`${String(x.day).slice(0, 10)}: ${x.submitted} submitted, ${x.resolved} resolved`}>
              <div className="col-bar" style={{ height: `${(x.submitted / maxDay) * 100}%` }}><span>{x.submitted}</span></div><small>{String(x.day).slice(8, 10)}</small></div>))}</div> : <p className="muted">No data.</p>}</div>
        <div className="card"><h3>By status</h3><BarList items={d.byStatus.map((x) => ({ label: pretty(x.status), value: x.n }))} /></div>
        <div className="card"><h3>By category</h3><BarList items={d.byCategory.map((x) => ({ label: pretty(x.category), value: x.n }))} /></div>
        <div className="card"><h3>By department</h3><BarList items={d.byDept.map((x) => ({ label: x.department, value: x.n }))} />
          <p className="muted">Pending approvals: {d.byDept.map((x) => `${x.department} ${x.pending}`).join(' · ')}</p></div>
      </div>
    </>}
  </>);
}

export default function Dashboard() {
  const { user } = useAuth();
  return user.role === 'student' ? <StudentDash /> : user.role === 'staff' ? <StaffDash /> : <AdminDash />;
}
