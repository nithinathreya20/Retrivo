import Layout from './components/Layout.jsx';
import { PublicOnly, RequireAuth } from './auth/guards.jsx';
import LandingPage from './pages/LandingPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import RegisterPage from './pages/RegisterPage.jsx';
import BrowsePage from './pages/BrowsePage.jsx';
import AdminPage from './pages/AdminPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';

// Routes from docs/USER_FLOWS.md §1, added phase by phase. Exported separately
// from the browser router so tests can mount them in a memory router.
export const routes = [
  {
    element: <Layout />,
    children: [
      { path: '/', element: <LandingPage /> },
      {
        element: <PublicOnly />,
        children: [
          { path: '/login', element: <LoginPage /> },
          { path: '/register', element: <RegisterPage /> },
        ],
      },
      {
        element: <RequireAuth />,
        children: [{ path: '/browse', element: <BrowsePage /> }],
      },
      {
        element: <RequireAuth roles={['ADMIN']} />,
        children: [{ path: '/admin', element: <AdminPage /> }],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
