import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Requests from './pages/Requests.jsx';
import NewRequest from './pages/NewRequest.jsx';
import RequestDetail from './pages/RequestDetail.jsx';
import Notifications from './pages/Notifications.jsx';
import Profile from './pages/Profile.jsx';
import AgentMonitor from './pages/AgentMonitor.jsx';
import AuditLogs from './pages/AuditLogs.jsx';
import Workflows from './pages/Workflows.jsx';
import Users from './pages/Users.jsx';

function Guard({ roles, children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="center-screen">Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  const { user } = useAuth();
  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
      <Route path="/register" element={user ? <Navigate to="/" replace /> : <Register />} />
      <Route element={<Guard><Layout /></Guard>}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/requests" element={<Requests />} />
        <Route path="/requests/new" element={<Guard roles={['student']}><NewRequest /></Guard>} />
        <Route path="/requests/:id" element={<RequestDetail />} />
        <Route path="/notifications" element={<Notifications />} />
        <Route path="/profile" element={<Guard roles={['student']}><Profile /></Guard>} />
        <Route path="/admin/agents" element={<Guard roles={['admin']}><AgentMonitor /></Guard>} />
        <Route path="/admin/audit" element={<Guard roles={['admin']}><AuditLogs /></Guard>} />
        <Route path="/admin/workflows" element={<Guard roles={['admin']}><Workflows /></Guard>} />
        <Route path="/admin/users" element={<Guard roles={['admin']}><Users /></Guard>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
