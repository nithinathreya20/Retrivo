import { Navigate } from 'react-router';
import Layout from './components/Layout.jsx';
import { PublicOnly, RequireAuth } from './auth/guards.jsx';
import LoginPage from './pages/LoginPage.jsx';
import RegisterPage from './pages/RegisterPage.jsx';
import BrowsePage from './pages/BrowsePage.jsx';
import AdminPage from './pages/AdminPage.jsx';
import AdminListingsTab from './pages/AdminListingsTab.jsx';
import AdminActivityTab from './pages/AdminActivityTab.jsx';
import AdminUsersTab from './pages/AdminUsersTab.jsx';
import AdminListingPage from './pages/AdminListingPage.jsx';
import ListingDetailPage from './pages/ListingDetailPage.jsx';
import ReportListingPage from './pages/ReportListingPage.jsx';
import EditListingPage from './pages/EditListingPage.jsx';
import MyListingsPage from './pages/MyListingsPage.jsx';
import MyClaimsPage from './pages/MyClaimsPage.jsx';
import ClaimsToReviewPage from './pages/ClaimsToReviewPage.jsx';
import MyActivityPage from './pages/MyActivityPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';

// Routes from docs/ARCHITECTURE.md §6.1. Exported separately from the browser
// router so tests can mount them in a memory router.
export const routes = [
  {
    // Login and register are full-page (AuthLayout), without the header and footer.
    element: <PublicOnly />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/register', element: <RegisterPage /> },
    ],
  },
  {
    element: <Layout />,
    children: [
      // No landing page: '/' opens the login page, which sends a signed-in user on to Browse.
      { path: '/', element: <Navigate to="/login" replace /> },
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
          { path: '/me/activity', element: <MyActivityPage /> },
        ],
      },
      {
        element: <RequireAuth roles={['ADMIN']} />,
        children: [
          {
            path: '/admin',
            element: <AdminPage />,
            children: [
              { index: true, element: <AdminListingsTab /> },
              { path: 'activity', element: <AdminActivityTab /> },
              { path: 'users', element: <AdminUsersTab /> },
            ],
          },
          { path: '/admin/listings/:id', element: <AdminListingPage /> },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
