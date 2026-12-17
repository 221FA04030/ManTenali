import { Suspense } from 'react';
import { lazyPage } from './lazyPage.js';
import { Navigate } from 'react-router-dom';
import { Layout } from './Layout.jsx';
import { RequireAuth, RequireSession } from '../features/auth/components/RequireAuth.jsx';
import { can } from '../features/auth/access.js';
import { AdminShell } from '../features/admin/console/AdminShell.jsx';
import { AdminIndex } from '../features/admin/console/AdminIndex.jsx';
import { FullScreenLoader } from '../components/ui/GreenAppleLoader.jsx';
// The login screen is the first thing a signed-out visitor sees, so it ships with the app too.
import LoginPage, { SignupRedirect } from '../features/auth/pages/LoginPage.jsx';
// Home is the first screen almost everyone sees, so it ships with the app
// instead of waiting for a second download after the app starts.
import HomePage from '../features/home/pages/HomePage.jsx';

// Route-level code splitting (spec NFR: Vite code splitting per route).
const ExplorePage = lazyPage(() => import('../features/explore/pages/ExplorePage.jsx'), { path: /^\/discover\/?$/ });
const AboutPage = lazyPage(() => import('../features/static/pages/AboutPage.jsx'));
// Account screens reached from emailed links or the login screen (no app frame).
const ForgotPasswordPage = lazyPage(() => import('../features/auth/pages/ForgotPasswordPage.jsx'));
const ResetPasswordPage = lazyPage(() => import('../features/auth/pages/ResetPasswordPage.jsx'));
const VerifyEmailPage = lazyPage(() => import('../features/auth/pages/VerifyEmailPage.jsx'));
const LegalPage = lazyPage(() => import('../features/static/pages/LegalPage.jsx'));
const NotFoundPage = lazyPage(() => import('../features/static/pages/NotFoundPage.jsx'));
const ProfilePage = lazyPage(() => import('../features/profile/pages/ProfilePage.jsx'), { path: /^\/profile\/?$/ });
const BusinessListPage = lazyPage(() => import('../features/businesses/pages/BusinessListPage.jsx'), { path: /^\/businesses\/?$/ });
const BusinessDetailPage = lazyPage(() => import('../features/businesses/pages/BusinessDetailPage.jsx'), { path: /^\/businesses\/[^/]+$/ });
const ManageHomePage = lazyPage(() => import('../features/manage/pages/ManageHomePage.jsx'));
const ManageBusinessPage = lazyPage(() => import('../features/manage/pages/ManageBusinessPage.jsx'));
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
const SearchPage = lazyPage(() => import('../features/search/pages/SearchPage.jsx'), { path: /^\/search\/?$/ });
const CommunityPage = lazyPage(() => import('../features/community/pages/CommunityPage.jsx'), { path: /^\/community\/?$/ });
const PostDetailPage = lazyPage(() => import('../features/community/pages/PostDetailPage.jsx'), { path: /^\/community\/(?!new$)[^/]+$/ });
const PostEditorPage = lazyPage(() => import('../features/community/pages/PostEditorPage.jsx'));
const SavedPage = lazyPage(() => import('../features/favorites/pages/SavedPage.jsx'), { path: /^\/saved\/?$/ });
const SuggestPage = lazyPage(() => import('../features/reports/pages/SuggestPage.jsx'), { path: /^\/suggest\/?$/ });
const MyReviewsPage = lazyPage(() => import('../features/reviews/pages/MyReviewsPage.jsx'));
const AdminReportsPage = lazyPage(() => import('../features/admin/pages/AdminReportsPage.jsx'));
const AdminMetricsPage = lazyPage(() => import('../features/admin/pages/AdminMetricsPage.jsx'));
const AdminModerationPage = lazyPage(() => import('../features/admin/pages/AdminModerationPage.jsx'));
const MarketplaceHomePage = lazyPage(() => import('../features/marketplace/pages/MarketplaceHomePage.jsx'), { path: /^\/marketplace\/?$/ });
const MarketplaceCategoryPage = lazyPage(() => import('../features/marketplace/pages/MarketplaceCategoryPage.jsx'), { path: /^\/marketplace\/(browse|category\/[^/]+)$/ });
const MarketplaceListingDetailsPage = lazyPage(() => import('../features/marketplace/pages/MarketplaceListingDetailsPage.jsx'), { path: /^\/marketplace\/listing\/[^/]+$/ });
const CreateListingPage = lazyPage(() => import('../features/marketplace/pages/CreateListingPage.jsx'), { path: /^\/marketplace\/create$/ });
const FoodPage = lazyPage(() => import('../features/food/pages/FoodPage.jsx'), { path: /^\/food\/?$/ });
const FoodListPage = lazyPage(() => import('../features/food/pages/FoodListPage.jsx'), { path: /^\/food\/[^/]+$/ });
const HostelsRentsPage = lazyPage(() => import('../features/housing/pages/HostelsRentsPage.jsx'), { path: /^\/hostels-rents\/?$/ });
const CampusTransportPage = lazyPage(() => import('../features/transport/pages/CampusTransportPage.jsx'), { path: /^\/transport\/?$/ });
const WhereIsMyBusPage = lazyPage(() => import('../features/transport/pages/WhereIsMyBusPage.jsx'), { path: /^\/transport\/where-is-my-bus\/?$/ });
const VehicleRentalsPage = lazyPage(() => import('../features/vehicles/pages/VehicleRentalsPage.jsx'), { path: /^\/vehicle-rentals\/?$/ });
const BikeRentalsPage = lazyPage(() => import('../features/vehicles/pages/BikeRentalsPage.jsx'), { path: /^\/bike-rentals\/?$/ });
const CarRentalsPage = lazyPage(() => import('../features/vehicles/pages/CarRentalsPage.jsx'), { path: /^\/car-rentals\/?$/ });
const HostelsPage = lazyPage(() => import('../features/housing/pages/HostelsPage.jsx'), { path: /^\/hostels\/?$/ });
const RentsPage = lazyPage(() => import('../features/housing/pages/RentsPage.jsx'), { path: /^\/rents\/?$/ });
const ListingSubmissionsPage = lazyPage(() => import('../features/submissions/pages/MySubmissionsPage.jsx'), { path: /^\/profile\/submissions\/?$/ });
const SubmissionDetailPage = lazyPage(() => import('../features/submissions/pages/SubmissionDetailPage.jsx'), { path: /^\/profile\/submissions\/[^/]+$/ });
const SubmissionSuccessPage = lazyPage(() => import('../features/submissions/pages/SubmissionSuccessPage.jsx'));
const NotificationsPage = lazyPage(() => import('../features/notifications/pages/NotificationsPage.jsx'), { path: /^\/notifications\/?$/ });
const MyListingsPage = lazyPage(() => import('../features/marketplace/pages/MyListingsPage.jsx'), { path: /^\/marketplace\/(my-listings|favourites)$/ });
const AdminDashboardPage = lazyPage(() => import('../features/admin/console/pages/DashboardPage.jsx'));
const AdminConsoleUsersPage = lazyPage(() => import('../features/admin/console/pages/UsersPage.jsx'));
const AdminUserDetailPage = lazyPage(() => import('../features/admin/console/pages/UserDetailPage.jsx'));
const AdminRolesPage = lazyPage(() => import('../features/admin/console/pages/RolesPage.jsx'));
const AdminAuditPage = lazyPage(() => import('../features/admin/console/pages/AuditPage.jsx'));
const AdminMarketplacePage = lazyPage(() => import('../features/marketplace/pages/AdminMarketplacePage.jsx'));

const signedIn = (el) => <RequireAuth>{el}</RequireAuth>;
// Business owners manage their own offers; offers.manage manages anyone's (the server checks ownership).
const ownerOrAdmin = (el) => <RequireAuth allow={(u) => u.role === 'owner' || can(u, 'offers.manage')}>{el}</RequireAuth>;
// Admin console screens: any one of the listed permissions (the server checks the same one).
const needs = (perms, el) => <RequireAuth perms={perms}>{el}</RequireAuth>;

/** Route table (spec section 10). Placeholders are replaced step by step. */
export const routes = [
  // Log in / sign up: the one screen open without a session, outside the app frame.
  { path: 'login', element: <LoginPage /> },
  // /signup and /register open the same screen on its "Sign up" tab.
  { path: 'signup', element: <SignupRedirect /> },
  { path: 'register', element: <SignupRedirect /> },
  // Linked from sign-up, so readable without an account.
  { path: 'terms', element: <Suspense fallback={<FullScreenLoader />}><LegalPage doc="terms" /></Suspense> },
  { path: 'privacy', element: <Suspense fallback={<FullScreenLoader />}><LegalPage doc="privacy" /></Suspense> },
  // Open without a session too: reset and confirm links may be opened on any device.
  // Outside the app frame, so each brings its own loader while its code downloads (these pages
  // are often the very first one opened, straight from an email).
  { path: 'forgot-password', element: <Suspense fallback={<FullScreenLoader />}><ForgotPasswordPage /></Suspense> },
  { path: 'reset-password', element: <Suspense fallback={<FullScreenLoader />}><ResetPasswordPage /></Suspense> },
  { path: 'verify-email', element: <Suspense fallback={<FullScreenLoader />}><VerifyEmailPage /></Suspense> },
  {
    // Everything else needs a session (see RequireSession).
    element: <RequireSession />,
    children: [
      {
        // The admin console: its own frame, apart from the app's.
        path: 'admin',
        element: <AdminShell />,
        children: [
          { index: true, element: <AdminIndex dashboard={<AdminDashboardPage />} /> },
          { path: 'users', element: needs(['users.view'], <AdminConsoleUsersPage />) },
          { path: 'users/:id', element: needs(['users.view'], <AdminUserDetailPage />) },
          { path: 'roles', element: needs(['users.view', 'users.assign_roles', 'roles.manage'], <AdminRolesPage />) },
          { path: 'audit', element: needs(['audit.view', 'moderation.manage'], <AdminAuditPage />) },
          { path: 'metrics', element: needs(['analytics.view'], <AdminMetricsPage />) },
          { path: 'businesses', element: needs(['businesses.manage'], <AdminBusinessesPage />) },
          { path: 'businesses/new', element: needs(['businesses.manage'], <AdminBusinessFormPage />) },
          { path: 'businesses/:slug/edit', element: needs(['businesses.manage'], <AdminBusinessFormPage />) },
          { path: 'submissions', element: needs(['businesses.manage'], <AdminSubmissionsPage />) },
          { path: 'submissions/:id', element: needs(['businesses.manage'], <AdminSubmissionDetailPage />) },
          { path: 'categories', element: needs(['categories.manage'], <AdminCategoriesPage />) },
          { path: 'event-submissions', element: needs(['events.manage'], <AdminEventSubmissionsPage />) },
          { path: 'event-submissions/:id', element: needs(['events.manage'], <AdminEventReviewPage />) },
          { path: 'events', element: needs(['events.manage'], <AdminEventsPage />) },
          { path: 'events/new', element: needs(['events.manage'], <AdminEventFormPage />) },
          { path: 'events/:id/edit', element: needs(['events.manage'], <AdminEventFormPage />) },
          { path: 'reports', element: needs(['reports.manage'], <AdminReportsPage />) },
          { path: 'moderation', element: needs(['moderation.manage'], <AdminModerationPage />) },
          { path: 'marketplace', element: needs(['marketplace.manage'], <AdminMarketplacePage />) },
          { path: 'marketplace/:id/edit', element: needs(['marketplace.manage'], <CreateListingPage admin />) },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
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
          { path: 'community', element: <CommunityPage /> },
          { path: 'community/new', element: signedIn(<PostEditorPage />) },
          { path: 'community/:id/edit', element: signedIn(<PostEditorPage />) },
          { path: 'community/:id', element: <PostDetailPage /> },
          { path: 'search', element: <SearchPage /> },
          // Marketplace (OLX-style local buy, sell and rent): one entry point, every category inside it.
          // Hostels & Rents: a choice screen, then separate browsing for hostels and for rentals.
          // Food & Drinks: what people eat and drink in Tenali, then the places serving each.
          { path: 'food', element: <FoodPage /> },
          { path: 'food/:type', element: <FoodListPage /> },
          { path: 'hostels-rents', element: <HostelsRentsPage /> },
          { path: 'hostels', element: <HostelsPage /> },
          { path: 'rents', element: <RentsPage /> },
          { path: 'transport', element: <CampusTransportPage /> },
          { path: 'transport/where-is-my-bus', element: <WhereIsMyBusPage /> },
          { path: 'vehicle-rentals', element: <VehicleRentalsPage /> },
          { path: 'bike-rentals', element: <BikeRentalsPage /> },
          { path: 'car-rentals', element: <CarRentalsPage /> },
          { path: 'marketplace', element: <MarketplaceHomePage /> },
          { path: 'marketplace/browse', element: <MarketplaceCategoryPage /> },
          { path: 'marketplace/category/:category', element: <MarketplaceCategoryPage /> },
          { path: 'marketplace/listing/:id', element: <MarketplaceListingDetailsPage /> },
          { path: 'marketplace/listing/:id/edit', element: signedIn(<CreateListingPage />) },
          { path: 'marketplace/create', element: signedIn(<CreateListingPage />) },
          // Shown only after the server saved a submission (the post form navigates here on success).
          { path: 'marketplace/submitted/:id', element: signedIn(<SubmissionSuccessPage />) },
          // My Submissions: every ad I posted (products, bike and car rentals, rooms / houses, hostels) and its review status.
          { path: 'profile/submissions', element: signedIn(<ListingSubmissionsPage />) },
          { path: 'profile/submissions/:id', element: signedIn(<SubmissionDetailPage />) },
          { path: 'notifications', element: signedIn(<NotificationsPage />) },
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
          { path: 'about', element: <AboutPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
];
