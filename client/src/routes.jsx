import Layout from './components/Layout.jsx';
import { PublicOnly, RequireAuth } from './auth/guards.jsx';
import LandingPage from './pages/LandingPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import RegisterPage from './pages/RegisterPage.jsx';
import BrowsePage from './pages/BrowsePage.jsx';
import AdminPage from './pages/AdminPage.jsx';
import ListingDetailPage from './pages/ListingDetailPage.jsx';
import ReportListingPage from './pages/ReportListingPage.jsx';
import EditListingPage from './pages/EditListingPage.jsx';
import MyListingsPage from './pages/MyListingsPage.jsx';
import MyClaimsPage from './pages/MyClaimsPage.jsx';
import ClaimsToReviewPage from './pages/ClaimsToReviewPage.jsx';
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
        children: [
          { path: '/browse', element: <BrowsePage /> },
          { path: '/listings/:id', element: <ListingDetailPage /> },
          // Ownership is checked by the server; the page shows 404 for non-creators.
          { path: '/listings/:id/edit', element: <EditListingPage /> },
        ],
      },
      {
        // Admins moderate and don't report or claim items (R-2).
        element: <RequireAuth roles={['USER']} />,
        children: [
          { path: '/listings/new', element: <ReportListingPage /> },
          { path: '/me/listings', element: <MyListingsPage /> },
          { path: '/me/claims', element: <MyClaimsPage /> },
          { path: '/me/reviews', element: <ClaimsToReviewPage /> },
        ],
      },
      {
        element: <RequireAuth roles={['ADMIN']} />,
        children: [{ path: '/admin', element: <AdminPage /> }],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
