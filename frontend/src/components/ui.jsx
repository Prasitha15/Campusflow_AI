import { useEffect, useState } from 'react';

export const STATUS_LABEL = {
  submitted: 'Submitted', processing: 'Processing', needs_clarification: 'Needs clarification', pending_approval: 'Pending approval',
  approved: 'Approved', rejected: 'Rejected', completed: 'Completed', failed: 'Failed',
};
export const StatusBadge = ({ status }) => <span className={`badge st-${status}`}>{STATUS_LABEL[status] || status}</span>;
export const fmt = (d) => (d ? new Date(d).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '—');
export const pretty = (s) => (s ? String(s).replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) : '—');

export const StatCard = ({ label, value, hint, tone }) => (
  <div className={`stat ${tone || ''}`}><div className="stat-value">{value ?? '—'}</div><div className="stat-label">{label}</div>{hint && <div className="stat-hint">{hint}</div>}</div>
);

export function BarList({ items, color }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  if (!items.length) return <p className="muted">No data yet.</p>;
  return (
    <div className="barlist">
      {items.map((i) => (
        <div className="bar-row" key={i.label}>
          <span className="bar-label" title={i.label}>{i.label}</span>
          <div className="bar-track"><div className="bar-fill" style={{ width: `${(i.value / max) * 100}%`, background: color }} /></div>
          <span className="bar-val">{i.value}</span>
        </div>
      ))}
    </div>
  );
}

export function Alert({ kind = 'error', children }) {
  return children ? <div className={`alert ${kind}`}>{children}</div> : null;
}

/** Fetches data with loading/error state and optional polling. */
export function useFetch(fn, deps = [], pollMs = 0) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    const run = () => fn().then((d) => alive && setState({ data: d, error: null, loading: false }))
      .catch((e) => alive && setState((s) => ({ ...s, error: e.response?.data?.error || e.message, loading: false })));
    run();
    const t = pollMs ? setInterval(run, pollMs) : null;
    return () => { alive = false; if (t) clearInterval(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick, pollMs]);
  return { ...state, reload: () => setTick((x) => x + 1) };
}
