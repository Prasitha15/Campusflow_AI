import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api, { errMsg, download } from '../api';
import { useAuth } from '../auth.jsx';
import { useFetch, StatusBadge, fmt, pretty, Alert } from '../components/ui.jsx';

const STAGES = [['classification', 'Classification'], ['verification', 'Verification'], ['routing', 'Routing'], ['approval', 'Human approval'], ['document', 'PDF generation'], ['notification', 'Notification']];

function Stepper({ wf, status }) {
  if (!wf) return null;
  const done = new Set(wf.checkpoints.filter((c) => c.next_stage !== c.stage).map((c) => c.stage));
  const current = ['running', 'queued', 'paused'].includes(wf.status) ? wf.stage : null;
  return (
    <div className="stepper">
      <div className="step done"><i>✓</i><span>Submitted</span></div>
      {STAGES.map(([k, label]) => {
        const cls = done.has(k) ? 'done' : k === current ? (wf.status === 'paused' ? 'paused' : 'active') : wf.status === 'failed' && k === wf.stage ? 'failed' : '';
        return <div key={k} className={`step ${cls}`}><i>{cls === 'done' ? '✓' : cls === 'failed' ? '!' : cls === 'paused' ? 'Ⅱ' : ''}</i><span>{label}</span></div>;
      })}
      <div className={`step ${status === 'completed' || status === 'rejected' ? 'done' : ''}`}><i>{status === 'completed' || status === 'rejected' ? '✓' : ''}</i><span>{status === 'rejected' ? 'Closed' : 'Completed'}</span></div>
    </div>
  );
}

function ClarifyForm({ id, clar, onDone }) {
  const [vals, setVals] = useState({}); const [files, setFiles] = useState({});
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    const fd = new FormData(); fd.append('fields', JSON.stringify(vals));
    Object.entries(files).forEach(([k, f]) => { if (f) { fd.append('doc_types', k); fd.append('files', f); } });
    try { await api.post(`/requests/${id}/clarify`, fd); onDone(); } catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  };
  return (
    <form className="card highlight" onSubmit={submit}>
      <h3>Action needed — workflow paused</h3>
      <p>{clar.message}</p><Alert>{error}</Alert>
      {clar.items.map((it) => (
        <label key={it.key}>{it.label}{it.type === 'document' ? ' (upload PDF/PNG/JPG)' : ''}
          {it.type === 'document'
            ? <input type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={(e) => setFiles({ ...files, [it.key]: e.target.files[0] })} />
            : <input value={vals[it.key] || ''} onChange={(e) => setVals({ ...vals, [it.key]: e.target.value })} />}
        </label>))}
      <button className="btn" disabled={busy}>{busy ? 'Sending…' : 'Submit response & resume workflow'}</button>
    </form>
  );
}

function ApprovalPanel({ id, onDone }) {
  const [remarks, setRemarks] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const decide = async (decision) => {
    if (decision !== 'approved' && !remarks.trim()) return setError('Remarks are required to reject or ask for clarification.');
    if (!window.confirm(`Confirm: ${decision === 'clarify' ? 'ask the student for clarification' : decision}?`)) return;
    setBusy(true); setError('');
    try { await api.post(`/requests/${id}/decision`, { decision, remarks }); onDone(); } catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  };
  return (
    <div className="card highlight">
      <h3>Human approval required</h3>
      <p className="muted">The AI agents cannot approve official requests. Your decision is recorded in the audit log and resumes the workflow.</p>
      <Alert>{error}</Alert>
      <label>Remarks<textarea rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Optional for approval; required to reject or ask for clarification" /></label>
      <div className="row wrap">
        <button className="btn good" disabled={busy} onClick={() => decide('approved')}>Approve & generate PDF</button>
        <button className="btn danger" disabled={busy} onClick={() => decide('rejected')}>Reject</button>
        <button className="btn ghost" disabled={busy} onClick={() => decide('clarify')}>Ask student for clarification</button>
      </div>
    </div>
  );
}

export default function RequestDetail() {
  const { id } = useParams(); const { user } = useAuth();
  const { data: d, error, reload } = useFetch(() => api.get(`/requests/${id}`).then((r) => r.data), [id], 3000);
  if (error && !d) return <><Alert>{error}</Alert><Link to="/requests">← Back</Link></>;
  if (!d) return <p className="muted">Loading…</p>;
  const r = d.request; const openClar = d.clarifications.find((c) => c.status === 'open');
  const staffView = user.role !== 'student';
  const canDecide = staffView && r.status === 'pending_approval' && d.workflow?.pause_reason === 'approval';
  const fields = Object.entries(r.extracted_fields || {});

  return (<>
    <div className="page-head"><div><Link to="/requests" className="muted">← Requests</Link><h1>{r.title}</h1></div><StatusBadge status={r.status} /></div>
    {r.is_synthetic ? <Alert kind="info">Synthetic demonstration record (seeded sample data). Attachments are not stored for demo records.</Alert> : null}
    {staffView && r.security_flag ? <Alert>⚠ Prompt-injection patterns were detected in this student's text. They were neutralised before reaching the AI, and the AI cannot approve anything. Review the original text carefully.</Alert> : null}
    {d.workflow?.status === 'failed' && <Alert>{staffView ? `Workflow failed: ${d.workflow.last_error}` : 'Processing hit a problem. Administrators have been notified.'}</Alert>}

    <div className="card"><Stepper wf={d.workflow} status={r.status} />
      {d.workflow && <p className="muted small">Workflow: <b>{d.workflow.status}</b>{d.workflow.pause_reason ? ` (waiting for ${d.workflow.pause_reason === 'approval' ? 'human approval' : 'student clarification'})` : ''}</p>}</div>

    {openClar && user.role === 'student' && <ClarifyForm id={id} clar={openClar} onDone={reload} />}
    {openClar && staffView && <div className="card"><h3>Open clarification</h3><p>{openClar.message}</p><p className="muted">Waiting for the student ({openClar.source.startsWith('staff') ? 'asked by staff' : 'asked by Verification Agent'}).</p></div>}
    {canDecide && <ApprovalPanel id={id} onDone={reload} />}

    <div className="grid2">
      <div className="card"><h3>Request</h3>
        <dl>
          <dt>Reference</dt><dd>{r.ref_no}</dd><dt>Student</dt><dd>{r.student_name}{r.roll_no ? ` · ${r.roll_no}` : ''}{r.program ? ` · ${r.program}` : ''}</dd>
          <dt>Category</dt><dd>{pretty(r.category)} {r.ai_confidence ? <small className="muted">(AI confidence {Math.round(r.ai_confidence * 100)}%)</small> : null}</dd>
          <dt>Urgency</dt><dd>{pretty(r.urgency)}</dd><dt>Department</dt><dd>{r.department_name || '—'}{r.assigned_staff_name ? ` · ${r.assigned_staff_name}` : ''}</dd>
          <dt>Submitted</dt><dd>{fmt(r.created_at)}</dd>{r.completed_at && <><dt>Closed</dt><dd>{fmt(r.completed_at)}</dd></>}
        </dl>
        <h4>Student's message</h4><p className="pre">{r.description}</p>
      </div>
      <div className="card"><h3>AI understanding</h3>
        {r.ai_summary ? <p>{r.ai_summary}</p> : <p className="muted">Not classified yet.</p>}
        {fields.length > 0 && <dl>{fields.map(([k, v]) => <div key={k}><dt>{pretty(k)}</dt><dd>{String(v)}</dd></div>)}</dl>}
        {d.approval && <><h4>Approval</h4><p><StatusBadge status={d.approval.status === 'approved' ? 'completed' : d.approval.status === 'rejected' ? 'rejected' : d.approval.status === 'pending' ? 'pending_approval' : 'needs_clarification'} />{' '}
          {d.approval.decided_by_name ? `by ${d.approval.decided_by_name} · ${fmt(d.approval.decided_at)}` : 'awaiting human decision'}</p>
          {d.approval.remarks && <p className="pre">“{d.approval.remarks}”</p>}</>}
        <h4>Documents</h4>
        {d.generated.map((g) => <div className="doc-row" key={g.id}><span>📄 {g.title}</span><button className="btn sm" onClick={() => download(`/requests/${id}/generated/${g.id}/download`, g.file_name).catch((e) => alert(errMsg(e)))}>Download PDF</button></div>)}
        {d.documents.map((x) => <div className="doc-row" key={x.id}><span>📎 {pretty(x.doc_type)} — {x.original_name}</span><button className="btn ghost sm" onClick={() => download(`/requests/${id}/documents/${x.id}/download`, x.original_name).catch((e) => alert(errMsg(e)))}>Download</button></div>)}
        {!d.generated.length && !d.documents.length && <p className="muted">No documents yet.</p>}
      </div>
    </div>

    {d.clarifications.some((c) => c.status === 'answered') && <div className="card"><h3>Clarification history</h3>
      {d.clarifications.filter((c) => c.status === 'answered').map((c) => <div key={c.id} className="hist"><p><b>{c.source.startsWith('staff') ? 'Staff' : 'Verification Agent'}:</b> {c.message}</p>
        {c.response && <p className="muted">Student replied: {Object.entries(c.response).map(([k, v]) => `${pretty(k)}: ${v}`).join(' · ')}</p>}</div>)}</div>}

    <div className="card"><h3>{staffView ? 'Audit trail & agent decisions' : 'Progress timeline'}</h3>
      <ul className="timeline">{d.timeline.map((t, i) => (
        <li key={i} className={t.status}><div className="t-head"><b>{pretty(t.agent)}</b> · {pretty(t.action.replace(/^stage_/, ''))}{t.status !== 'success' && <span className={`badge ${t.status === 'flagged' ? 'st-pending_approval' : 'st-failed'} ml`}>{t.status}</span>}<small>{fmt(t.created_at)}{t.duration_ms ? ` · ${t.duration_ms} ms` : ''}</small></div>
          {staffView && t.decision_summary && <p>{t.decision_summary}</p>}</li>))}</ul>
    </div>
  </>);
}
