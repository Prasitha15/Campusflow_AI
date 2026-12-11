import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import api from '../api';

const NAV = {
  student: [['/', 'Dashboard'], ['/requests', 'My Requests'], ['/requests/new', 'New Request'], ['/notifications', 'Notifications'], ['/profile', 'My Profile']],
  staff: [['/', 'Dashboard'], ['/requests', 'Department Requests'], ['/notifications', 'Notifications']],
  admin: [['/', 'Analytics'], ['/requests', 'All Requests'], ['/admin/agents', 'Agent Monitor'], ['/admin/workflows', 'Workflows'], ['/admin/audit', 'Audit Logs'], ['/admin/users', 'Users'], ['/notifications', 'Notifications']],
};

export default function Layout() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    const load = () => api.get('/notifications').then((r) => setUnread(r.data.unread)).catch(() => {});
    load(); const t = setInterval(load, 10000); return () => clearInterval(t);
  }, []);

  return (
    <div className="shell">
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="brand"><span className="logo">C</span><div><b>CampusFlow AI</b><small>Multi-agent administration</small></div></div>
        <nav onClick={() => setOpen(false)}>
          {NAV[user.role].map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>
              {label}{label === 'Notifications' && unread > 0 && <span className="pill">{unread}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="userbox">
          <div><b>{user.name}</b><small>{user.role.toUpperCase()}</small></div>
          <button className="btn ghost sm" onClick={() => { logout(); nav('/login'); }}>Sign out</button>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <button className="menu-btn" aria-label="Toggle menu" onClick={() => setOpen(!open)}>☰</button>
          <span className="topbar-title">CampusFlow AI</span>
        </header>
        <div className="content"><Outlet /></div>
      </div>
    </div>
  );
}
