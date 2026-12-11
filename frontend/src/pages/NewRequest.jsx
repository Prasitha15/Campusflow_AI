import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { errMsg } from '../api';
import { useFetch, Alert } from '../components/ui.jsx';

export default function NewRequest() {
  const nav = useNavigate();
  const types = useFetch(() => api.get('/requests/types').then((r) => r.data.types), []);
  const [title, setTitle] = useState(''); const [description, setDescription] = useState('');
  const [files, setFiles] = useState([]); // [{file, type}]
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const docOptions = [...new Map((types.data || []).flatMap((t) => t.required_documents).map((d) => [d.key, d.label])).entries()];

  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    const fd = new FormData(); fd.append('title', title); fd.append('description', description);
    files.forEach((f) => { fd.append('doc_types', f.type); fd.append('files', f.file); });
    try { const r = await api.post('/requests', fd); nav(`/requests/${r.data.id}`); } catch (err) { setError(errMsg(err)); setBusy(false); }
  };
  return (<>
    <div className="page-head"><h1>New request</h1></div>
    <form className="card narrow" onSubmit={submit}>
      <p className="muted">Describe what you need in your own words. The Classification Agent will understand it, the Verification Agent will check what is missing, and the right department will review it.</p>
      <Alert>{error}</Alert>
      <label>Title<input value={title} onChange={(e) => setTitle(e.target.value)} minLength={4} maxLength={200} required placeholder="e.g. Bonafide certificate for bank account" /></label>
      <label>Details<textarea rows={6} value={description} onChange={(e) => setDescription(e.target.value)} minLength={10} maxLength={4000} required
        placeholder="Include the purpose, dates, semester, organisation etc. — the more you include, the fewer follow-up questions." /></label>
      <div className="field"><span className="lbl">Attachments (optional, PDF/PNG/JPG, max 5 MB each)</span>
        <input type="file" accept=".pdf,.png,.jpg,.jpeg" multiple onChange={(e) => setFiles([...files, ...[...e.target.files].map((file) => ({ file, type: 'other' }))].slice(0, 5))} />
        {files.map((f, i) => (
          <div className="file-row" key={i}><span>{f.file.name}</span>
            <select value={f.type} onChange={(e) => setFiles(files.map((x, j) => (j === i ? { ...x, type: e.target.value } : x)))}>
              <option value="other">Other document</option>{docOptions.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <button type="button" className="btn ghost sm" onClick={() => setFiles(files.filter((_, j) => j !== i))}>Remove</button></div>))}
      </div>
      <button className="btn" disabled={busy}>{busy ? 'Submitting…' : 'Submit request'}</button>
    </form>
  </>);
}
