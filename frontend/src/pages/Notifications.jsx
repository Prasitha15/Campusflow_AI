import { Link } from 'react-router-dom';
import api from '../api';
import { useFetch, fmt, Alert } from '../components/ui.jsx';

export default function Notifications() {
  const { data, error, reload } = useFetch(() => api.get('/notifications').then((r) => r.data), [], 8000);
  const read = async (id) => { await api.post(`/notifications/${id}/read`); reload(); };
  const readAll = async () => { await api.post('/notifications/read-all'); reload(); };
  return (<>
    <div className="page-head"><h1>Notifications</h1>{data?.unread > 0 && <button className="btn ghost" onClick={readAll}>Mark all read</button>}</div>
    <Alert>{error}</Alert>
    <div className="card">
      {!data?.notifications.length ? <p className="muted">No notifications yet.</p> : data.notifications.map((n) => (
        <div key={n.id} className={`notif ${n.is_read ? '' : 'unread'}`}>
          <div><b>{n.title}</b><p>{n.message}</p><small>{fmt(n.created_at)}</small></div>
          <div className="row">{n.request_id && <Link className="btn ghost sm" to={`/requests/${n.request_id}`} onClick={() => !n.is_read && read(n.id)}>Open</Link>}
            {!n.is_read && <button className="btn ghost sm" onClick={() => read(n.id)}>Mark read</button>}</div>
        </div>))}
    </div>
  </>);
}
