import { lazyPage } from './lazyPage.js';
import { Navigate } from 'react-router-dom';
import { Layout } from './Layout.jsx';
import { RequireAuth, RequireSession } from '../features/auth/components/RequireAuth.jsx';
// The login screen is the first thing a signed-out visitor sees, so it ships with the app too.
import LoginPage from '../features/auth/pages/LoginPage.jsx';
// Home is the first screen almost everyone sees, so it ships with the app
// instead of waiting for a second download after the app starts.
import HomePage from '../features/home/pages/HomePage.jsx';

// Route-level code splitting (spec NFR: Vite code splitting per route).
const ExplorePage = lazyPage(() => import('../features/explore/pages/ExplorePage.jsx'), { path: /^\/discover\/?$/ });
const AboutPage = lazyPage(() => import('../features/static/pages/AboutPage.jsx'));
const NotFoundPage = lazyPage(() => import('../features/static/pages/NotFoundPage.jsx'));
const ProfilePage = lazyPage(() => import('../features/profile/pages/ProfilePage.jsx'), { path: /^\/profile\/?$/ });
const BusinessListPage = lazyPage(() => import('../features/businesses/pages/BusinessListPage.jsx'), { path: /^\/businesses\/?$/ });
const BusinessDetailPage = lazyPage(() => import('../features/businesses/pages/BusinessDetailPage.jsx'), { path: /^\/businesses\/[^/]+$/ });
const ManageHomePage = lazyPage(() => import('../features/manage/pages/ManageHomePage.jsx'));
const ManageBusinessPage = lazyPage(() => import('../features/manage/pages/ManageBusinessPage.jsx'));
const AdminHomePage = lazyPage(() => import('../features/admin/pages/AdminHomePage.jsx'));
const AdminBusinessesPage = lazyPage(() => import('../features/admin/pages/AdminBusinessesPage.jsx'));
const AdminBusinessFormPage = lazyPage(() => import('../features/admin/pages/AdminBusinessFormPage.jsx'));
const AddBusinessPage = lazyPage(() => import('../features/manage/pages/AddBusinessPage.jsx'));
const AdminSubmissionsPage = lazyPage(() => import('../features/admin/pages/AdminSubmissionsPage.jsx'));
const AdminSubmissionDetailPage = lazyPage(() => import('../features/admin/pages/AdminSubmissionDetailPage.jsx'));
const AdminCategoriesPage = lazyPage(() => import('../features/admin/pages/AdminCategoriesPage.jsx'));
const OffersFeedPage = lazyPage(() => import('../features/offers/pages/OffersFeedPage.jsx'), { path: /^\/offers\/?$/ });
const OfferDetailPage = lazyPage(() => import('../features/offers/pages/OfferDetailPage.jsx'));
const ManageOffersPage = lazyPage(() => import('../features/offers/pages/ManageOffersPage.jsx'));
const OfferEditorPage = lazyPage(() => import('../features/offers/pages/OfferEditorPage.jsx'));
const EventsListPage = lazyPage(() => import('../features/events/pages/EventsListPage.jsx'), { path: /^\/events\/?$/ });
const EventDetailPage = lazyPage(() => import('../features/events/pages/EventDetailPage.jsx'));
const SubmitEventPage = lazyPage(() => import('../features/events/pages/SubmitEventPage.jsx'));
const MySubmissionsPage = lazyPage(() => import('../features/events/pages/MySubmissionsPage.jsx'));
const SubmissionPage = lazyPage(() => import('../features/events/pages/SubmissionPage.jsx'));
const AdminEventSubmissionsPage = lazyPage(() => import('../features/admin/pages/AdminEventSubmissionsPage.jsx'));
const AdminEventReviewPage = lazyPage(() => import('../features/admin/pages/AdminEventReviewPage.jsx'));
const AdminEventsPage = lazyPage(() => import('../features/admin/pages/AdminEventsPage.jsx'));
const AdminEventFormPage = lazyPage(() => import('../features/admin/pages/AdminEventFormPage.jsx'));
const NewsListPage = lazyPage(() => import('../features/news/pages/NewsListPage.jsx'), { path: /^\/news\/?$/ });
const NewsDetailPage = lazyPage(() => import('../features/news/pages/NewsDetailPage.jsx'), { path: /^\/news\/[^/]+$/ });
const AdminNewsPage = lazyPage(() => import('../features/admin/pages/AdminNewsPage.jsx'));
const AdminNewsFormPage = lazyPage(() => import('../features/admin/pages/AdminNewsFormPage.jsx'));
const AdminNewsImportsPage = lazyPage(() => import('../features/admin/pages/AdminNewsImportsPage.jsx'));
const SearchPage = lazyPage(() => import('../features/search/pages/SearchPage.jsx'), { path: /^\/search\/?$/ });
const CommunityPage = lazyPage(() => import('../features/community/pages/CommunityPage.jsx'), { path: /^\/community\/?$/ });
const PostDetailPage = lazyPage(() => import('../features/community/pages/PostDetailPage.jsx'), { path: /^\/community\/(?!new$)[^/]+$/ });
const PostEditorPage = lazyPage(() => import('../features/community/pages/PostEditorPage.jsx'));
const SavedPage = lazyPage(() => import('../features/favorites/pages/SavedPage.jsx'), { path: /^\/saved\/?$/ });
const SuggestPage = lazyPage(() => import('../features/reports/pages/SuggestPage.jsx'), { path: /^\/suggest\/?$/ });
const MyReviewsPage = lazyPage(() => import('../features/reviews/pages/MyReviewsPage.jsx'));
const AdminReportsPage = lazyPage(() => import('../features/admin/pages/AdminReportsPage.jsx'));
const AdminUsersPage = lazyPage(() => import('../features/admin/pages/AdminUsersPage.jsx'));
const AdminMetricsPage = lazyPage(() => import('../features/admin/pages/AdminMetricsPage.jsx'));
const AdminModerationPage = lazyPage(() => import('../features/admin/pages/AdminModerationPage.jsx'));
const MarketplaceHomePage = lazyPage(() => import('../features/marketplace/pages/MarketplaceHomePage.jsx'), { path: /^\/marketplace\/?$/ });
const MarketplaceCategoryPage = lazyPage(() => import('../features/marketplace/pages/MarketplaceCategoryPage.jsx'), { path: /^\/marketplace\/(browse|category\/[^/]+)$/ });
const MarketplaceListingDetailsPage = lazyPage(() => import('../features/marketplace/pages/MarketplaceListingDetailsPage.jsx'), { path: /^\/marketplace\/listing\/[^/]+$/ });
const CreateListingPage = lazyPage(() => import('../features/marketplace/pages/CreateListingPage.jsx'), { path: /^\/marketplace\/create$/ });
const MyListingsPage = lazyPage(() => import('../features/marketplace/pages/MyListingsPage.jsx'), { path: /^\/marketplace\/(my-listings|favourites)$/ });
const AdminMarketplacePage = lazyPage(() => import('../features/marketplace/pages/AdminMarketplacePage.jsx'));

const signedIn = (el) => <RequireAuth>{el}</RequireAuth>;
const ownerOrAdmin = (el) => <RequireAuth roles={['owner', 'admin']}>{el}</RequireAuth>;
const adminOnly = (el) => <RequireAuth roles={['admin']}>{el}</RequireAuth>;

/** Route table (spec section 10). Placeholders are replaced step by step. */
export const routes = [
  // Log in / sign up: the one screen open without a session, outside the app frame.
  { path: 'login', element: <LoginPage /> },
  {
    // Everything else needs a session (see RequireSession).
    element: <RequireSession />,
    children: [
      {
        element: <Layout />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'discover', element: <ExplorePage /> },
          { path: 'explore', element: <Navigate to="/discover" replace /> }, // old address
          { path: 'businesses', element: <BusinessListPage /> },
          { path: 'businesses/:slug', element: <BusinessDetailPage /> },
          { path: 'offers', element: <OffersFeedPage /> },
          { path: 'offers/:id', element: <OfferDetailPage /> },
          { path: 'events', element: <EventsListPage /> },
          { path: 'events/submit', element: signedIn(<SubmitEventPage />) },
          { path: 'events/submissions', element: signedIn(<MySubmissionsPage />) },
          { path: 'events/submissions/:id', element: signedIn(<SubmissionPage />) },
          { path: 'events/:slug', element: <EventDetailPage /> },
          { path: 'news', element: <NewsListPage /> },
          { path: 'news/:slug', element: <NewsDetailPage /> },
          { path: 'community', element: <CommunityPage /> },
          { path: 'community/new', element: signedIn(<PostEditorPage />) },
          { path: 'community/:id/edit', element: signedIn(<PostEditorPage />) },
          { path: 'community/:id', element: <PostDetailPage /> },
          { path: 'search', element: <SearchPage /> },
          // Marketplace (OLX-style local classifieds): one entry point, every category inside it.
          { path: 'marketplace', element: <MarketplaceHomePage /> },
          { path: 'marketplace/browse', element: <MarketplaceCategoryPage /> },
          { path: 'marketplace/category/:category', element: <MarketplaceCategoryPage /> },
          { path: 'marketplace/listing/:id', element: <MarketplaceListingDetailsPage /> },
          { path: 'marketplace/listing/:id/edit', element: signedIn(<CreateListingPage />) },
          { path: 'marketplace/create', element: signedIn(<CreateListingPage />) },
          { path: 'marketplace/my-listings', element: signedIn(<MyListingsPage />) },
          { path: 'marketplace/favourites', element: signedIn(<MyListingsPage initialTab="favourites" />) },
          { path: 'saved', element: signedIn(<SavedPage />) },
          { path: 'suggest', element: <SuggestPage /> },
          {
            path: 'profile',
            element: (
              <RequireAuth>
                <ProfilePage />
              </RequireAuth>
            ),
          },
          {
            path: 'profile/reviews',
            element: <RequireAuth><MyReviewsPage /></RequireAuth>,
          },
          { path: 'manage', element: signedIn(<ManageHomePage />) },
          { path: 'manage/new', element: signedIn(<AddBusinessPage />) },
          { path: 'manage/businesses/:id', element: signedIn(<ManageBusinessPage />) },
          // Offers management: owners (own businesses) and admins (any); the server enforces ownership.
          { path: 'manage/businesses/:businessId/offers', element: ownerOrAdmin(<ManageOffersPage />) },
          { path: 'manage/businesses/:businessId/offers/new', element: ownerOrAdmin(<OfferEditorPage />) },
          { path: 'manage/offers/:offerId/edit', element: ownerOrAdmin(<OfferEditorPage />) },
          { path: 'admin', element: adminOnly(<AdminHomePage />) },
          { path: 'admin/businesses', element: adminOnly(<AdminBusinessesPage />) },
          { path: 'admin/businesses/new', element: adminOnly(<AdminBusinessFormPage />) },
          { path: 'admin/businesses/:slug/edit', element: adminOnly(<AdminBusinessFormPage />) },
          { path: 'admin/submissions', element: adminOnly(<AdminSubmissionsPage />) },
          { path: 'admin/submissions/:id', element: adminOnly(<AdminSubmissionDetailPage />) },
          { path: 'admin/categories', element: adminOnly(<AdminCategoriesPage />) },
          { path: 'admin/event-submissions', element: adminOnly(<AdminEventSubmissionsPage />) },
          { path: 'admin/event-submissions/:id', element: adminOnly(<AdminEventReviewPage />) },
          { path: 'admin/events', element: adminOnly(<AdminEventsPage />) },
          { path: 'admin/events/new', element: adminOnly(<AdminEventFormPage />) },
          { path: 'admin/events/:id/edit', element: adminOnly(<AdminEventFormPage />) },
          { path: 'admin/news', element: adminOnly(<AdminNewsPage />) },
          { path: 'admin/reports', element: adminOnly(<AdminReportsPage />) },
          { path: 'admin/moderation', element: adminOnly(<AdminModerationPage />) },
          { path: 'admin/users', element: adminOnly(<AdminUsersPage />) },
          { path: 'admin/metrics', element: adminOnly(<AdminMetricsPage />) },
          { path: 'admin/marketplace', element: adminOnly(<AdminMarketplacePage />) },
          { path: 'admin/news/new', element: adminOnly(<AdminNewsFormPage />) },
          { path: 'admin/news/imports', element: adminOnly(<AdminNewsImportsPage />) },
          { path: 'admin/news/:id/edit', element: adminOnly(<AdminNewsFormPage />) },
          { path: 'about', element: <AboutPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
];
