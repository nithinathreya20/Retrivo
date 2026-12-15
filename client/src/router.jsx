import { createBrowserRouter } from 'react-router';
import Layout from './components/Layout.jsx';
import LandingPage from './pages/LandingPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';

// Routes from docs/USER_FLOWS.md section 1 are added phase by phase.
export const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <LandingPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
