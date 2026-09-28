import { lazy, Suspense, type ReactNode } from 'react';
import { createBrowserRouter, Navigate, Outlet, useLocation } from 'react-router';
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
      { path: '/casting-roles', element: <Roles /> },
      { path: '/casting-roles/:slug', element: <RoleDetail /> },
      { path: '/legal/:type', element: <Legal /> },
    ],
  },
  { path: '/login', element: <Login /> },
  { path: '/signup', element: <Signup /> },
  { path: '/forgot-password', element: <ForgotPassword /> },
  { path: '/reset-password', element: <ResetPassword /> },
  { path: '/admin/login', element: <Login admin /> },
  { path: '/checkout/test', element: <RequireAuth>{L(() => import('./pages/studio/TestCheckout'))}</RequireAuth> },
  {
    path: '/studio',
    element: <RequireAuth>{L(() => import('./pages/studio/StudioLayout'))}</RequireAuth>,
    children: [
      { index: true, element: L(() => import('./pages/studio/Dashboard')) },
      { path: 'verify-email', element: L(() => import('./pages/studio/VerifyEmail')) },
      { path: 'profile', element: L(() => import('./pages/studio/Profile')) },
      { path: 'profile/complete', element: L(() => import('./pages/studio/ProfileComplete')) },
      { path: 'register', element: L(() => import('./pages/studio/RegisterAs')) },
      { path: 'roles', element: L(() => import('./pages/studio/Registrations')) },
      { path: 'media', element: L(() => import('./pages/studio/Media')) },
      { path: 'registrations', element: <Navigate to="/studio/roles" replace /> },
      { path: 'register/:slug', element: L(() => import('./pages/studio/StartRegistration')) },
      { path: 'registrations/:id', element: L(() => import('./pages/studio/Registration')) },
      { path: 'registrations/:id/payment', element: L(() => import('./pages/studio/Payment')) },
      { path: 'registrations/:id/activation', element: L(() => import('./pages/studio/Activation')) },
      { path: 'casting-profile', element: L(() => import('./pages/studio/CastingProfile')) },
      { path: 'opportunities', element: L(() => import('./pages/studio/Opportunities')) },
      { path: 'opportunities/:id', element: L(() => import('./pages/studio/Opportunity')) },
      { path: 'messages', element: L(() => import('./pages/studio/Messages')) },
      { path: 'messages/:id', element: L(() => import('./pages/studio/Messages')) },
      { path: 'payments', element: L(() => import('./pages/studio/Payments')) },
      { path: 'payments/:id/receipt', element: L(() => import('./pages/studio/Receipt')) },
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
      { path: 'roles', element: L(() => import('./pages/admin/Roles')) },
      { path: 'roles/:id', element: L(() => import('./pages/admin/RoleEditor')) },
      { path: 'forms', element: L(() => import('./pages/admin/Forms')) },
      { path: 'forms/:id', element: L(() => import('./pages/admin/FormBuilder')) },
      { path: 'registrations', element: L(() => import('./pages/admin/Registrations')) },
      { path: 'registrations/:id', element: L(() => import('./pages/admin/RegistrationDetail')) },
      { path: 'payments', element: L(() => import('./pages/admin/Payments')) },
      { path: 'opportunities', element: L(() => import('./pages/admin/Opportunities')) },
      { path: 'opportunities/:id', element: L(() => import('./pages/admin/OpportunityEditor')) },
      { path: 'talent', element: L(() => import('./pages/admin/Talent')) },
      { path: 'talent/:userId', element: L(() => import('./pages/admin/TalentProfile')) },
      { path: 'messages', element: L(() => import('./pages/admin/Messages')) },
      { path: 'messages/:id', element: L(() => import('./pages/admin/Messages')) },
      { path: 'media', element: L(() => import('./pages/admin/MediaModeration')) },
      { path: 'compliance', element: L(() => import('./pages/admin/Compliance')) },
      { path: 'imagery', element: L(() => import('./pages/admin/Imagery')) },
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
