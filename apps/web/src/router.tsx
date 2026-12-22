import { lazy, Suspense, type ReactNode } from 'react';
import { createBrowserRouter, Navigate, Outlet, useLocation } from 'react-router';
import { MonetizedOnly } from './components/MonetizedOnly';
import { RolesOnly } from './components/RolesOnly';
import { PublicLayout } from './components/SiteChrome';
import { PageLoading } from './components/ui';
import { isStaff, useAuth } from './lib/auth';
import { ForgotPassword, Login, ResetPassword, Signup } from './pages/public/Auth';
import Landing from './pages/public/Landing';
import Legal from './pages/public/Legal';
import RoleDetail from './pages/public/RoleDetail';
import Roles from './pages/public/Roles';

const L = (f: () => Promise<{ default: React.ComponentType<any> }>) => {
  const C = lazy(f);
  return <Suspense fallback={<PageLoading />}><C /></Suspense>;
};

function RequireAuth({ children, staff }: { children: ReactNode; staff?: boolean }) {
  const { user, ready } = useAuth();
  const loc = useLocation();
  if (!ready) return <PageLoading />;
  if (!user) return <Navigate to={`${staff ? '/admin/login' : '/login'}?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  if (staff && !isStaff(user)) return <Navigate to="/studio" replace />;
  if (!staff && isStaff(user) && loc.pathname.startsWith('/studio')) return <Navigate to="/admin" replace />;
  return <>{children}</>;
}

export const router = createBrowserRouter([
  {
    element: <PublicLayout />,
    children: [
      { path: '/', element: <Landing /> },
      { path: '/casting-roles', element: <RolesOnly to="/"><Roles /></RolesOnly> },
      { path: '/casting-roles/:slug', element: <RolesOnly to="/"><RoleDetail /></RolesOnly> },
      { path: '/legal/:type', element: <Legal /> },
    ],
  },
  { path: '/login', element: <Login /> },
  { path: '/signup', element: <Signup /> },
  { path: '/forgot-password', element: <ForgotPassword /> },
  { path: '/reset-password', element: <ResetPassword /> },
  { path: '/admin/login', element: <Login admin /> },
  { path: '/checkout/test', element: <RequireAuth><MonetizedOnly to="/studio">{L(() => import('./pages/studio/TestCheckout'))}</MonetizedOnly></RequireAuth> },
  {
    path: '/studio',
    element: <RequireAuth>{L(() => import('./pages/studio/StudioLayout'))}</RequireAuth>,
    children: [
      { index: true, element: L(() => import('./pages/studio/Dashboard')) },
      { path: 'verify-email', element: L(() => import('./pages/studio/VerifyEmail')) },
      { path: 'profile', element: L(() => import('./pages/studio/Profile')) },
      { path: 'profile/complete', element: L(() => import('./pages/studio/ProfileComplete')) },
      { path: 'register', element: <RolesOnly to="/studio">{L(() => import('./pages/studio/RegisterAs'))}</RolesOnly> },
      { path: 'roles', element: <RolesOnly to="/studio">{L(() => import('./pages/studio/Registrations'))}</RolesOnly> },
      { path: 'media', element: L(() => import('./pages/studio/Media')) },
      { path: 'registrations', element: <Navigate to="/studio/roles" replace /> },
      { path: 'register/:slug', element: <RolesOnly to="/studio">{L(() => import('./pages/studio/StartRegistration'))}</RolesOnly> },
      { path: 'registrations/:id', element: <RolesOnly to="/studio">{L(() => import('./pages/studio/Registration'))}</RolesOnly> },
      { path: 'registrations/:id/payment', element: <RolesOnly to="/studio">{L(() => import('./pages/studio/Payment'))}</RolesOnly> },
      { path: 'registrations/:id/activation', element: <RolesOnly to="/studio">{L(() => import('./pages/studio/Activation'))}</RolesOnly> },
      { path: 'casting-profile', element: L(() => import('./pages/studio/CastingProfile')) },
      { path: 'messages', element: L(() => import('./pages/studio/Messages')) },
      { path: 'messages/:id', element: L(() => import('./pages/studio/Messages')) },
      { path: 'payments', element: <MonetizedOnly to="/studio">{L(() => import('./pages/studio/Payments'))}</MonetizedOnly> },
      { path: 'payments/:id/receipt', element: <MonetizedOnly to="/studio">{L(() => import('./pages/studio/Receipt'))}</MonetizedOnly> },
      { path: 'notifications', element: L(() => import('./pages/studio/Notifications')) },
      { path: 'settings', element: L(() => import('./pages/studio/Settings')) },
    ],
  },
  {
    path: '/admin',
    element: <RequireAuth staff>{L(() => import('./pages/admin/AdminLayout'))}</RequireAuth>,
    children: [
      { index: true, element: L(() => import('./pages/admin/Dashboard')) },
      { path: 'users', element: L(() => import('./pages/admin/Users')) },
      { path: 'users/:id', element: L(() => import('./pages/admin/UserDetail')) },
      { path: 'roles', element: <RolesOnly to="/admin">{L(() => import('./pages/admin/Roles'))}</RolesOnly> },
      { path: 'roles/:id', element: <RolesOnly to="/admin">{L(() => import('./pages/admin/RoleEditor'))}</RolesOnly> },
      { path: 'forms', element: L(() => import('./pages/admin/Forms')) },
      { path: 'forms/:id', element: L(() => import('./pages/admin/FormBuilder')) },
      { path: 'registrations', element: <RolesOnly to="/admin">{L(() => import('./pages/admin/Registrations'))}</RolesOnly> },
      { path: 'registrations/:id', element: <RolesOnly to="/admin">{L(() => import('./pages/admin/RegistrationDetail'))}</RolesOnly> },
      { path: 'payments', element: <MonetizedOnly to="/admin">{L(() => import('./pages/admin/Payments'))}</MonetizedOnly> },
      { path: 'talent', element: L(() => import('./pages/admin/Talent')) },
      { path: 'talent/:userId', element: L(() => import('./pages/admin/TalentProfile')) },
      { path: 'messages', element: L(() => import('./pages/admin/Messages')) },
      { path: 'messages/:id', element: L(() => import('./pages/admin/Messages')) },
      { path: 'notifications', element: L(() => import('./pages/admin/Notifications')) },
      { path: 'media', element: L(() => import('./pages/admin/MediaModeration')) },
      { path: 'compliance', element: L(() => import('./pages/admin/Compliance')) },
      { path: 'imagery', element: L(() => import('./pages/admin/Imagery')) },
      { path: 'categories', element: L(() => import('./pages/admin/Categories')) },
      { path: 'settings', element: L(() => import('./pages/admin/Settings')) },
      { path: 'audit', element: L(() => import('./pages/admin/Audit')) },
    ],
  },
  { path: '*', element: <PublicLayout />, children: [{ path: '*', element: <NotFound /> }] },
]);

function NotFound() {
  return (
    <div className="container" style={{ padding: '160px var(--gutter)', minHeight: '70vh' }}>
      <span className="eyebrow">Scene missing</span>
      <h1 className="display-l" style={{ margin: '16px 0 24px' }}>This page didn’t make the final cut.</h1>
      <a href="/" className="btn btn-outline">Return home</a>
    </div>
  );
}

export const Passthrough = () => <Outlet />;
