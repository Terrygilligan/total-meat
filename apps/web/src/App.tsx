import { lazy, Suspense, type ReactElement } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import Layout from './components/Layout';
import StaffRoute from './components/StaffRoute';
import Home from './pages/Home';
import ProductPage from './pages/ProductPage';
import brand from '@brand/brand.config';

// Landing pages stay eager; secondary flows lazy-load on navigation.
const CartPage = lazy(() => import('./pages/CartPage'));
const CheckoutPage = lazy(() => import('./pages/CheckoutPage'));
const OrderSuccessPage = lazy(() => import('./pages/OrderSuccessPage'));
const MyOrdersPage = lazy(() => import('./pages/MyOrdersPage'));
const OrderDetailPage = lazy(() => import('./pages/OrderDetailPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const PrivacyPage = lazy(() => import('./pages/PrivacyPage'));
const TermsPage = lazy(() => import('./pages/TermsPage'));
const JobsPage = lazy(() => import('./pages/JobsPage'));

// Admin suite is lazy-loaded — shoppers never download it.
const AdminLayout = lazy(() => import('./pages/admin/AdminLayout'));
const Dashboard = lazy(() => import('./pages/admin/Dashboard'));
const OrdersAdmin = lazy(() => import('./pages/admin/OrdersAdmin'));
const WeighIn = lazy(() => import('./pages/admin/WeighIn'));
const ProductsAdmin = lazy(() => import('./pages/admin/ProductsAdmin'));
const DeliveryAdmin = lazy(() => import('./pages/admin/DeliveryAdmin'));
const CustomersAdmin = lazy(() => import('./pages/admin/CustomersAdmin'));
const PromosAdmin = lazy(() => import('./pages/admin/PromosAdmin'));
const StaffAdmin = lazy(() => import('./pages/admin/StaffAdmin'));
const SettingsAdmin = lazy(() => import('./pages/admin/SettingsAdmin'));
const JobsAdmin = lazy(() => import('./pages/admin/JobsAdmin'));

const admin = (el: ReactElement) => <Suspense fallback={null}>{el}</Suspense>;
const page = admin;

// Catalog-only brands (menus/brochures) ship no ordering routes at all.
const ordering = brand.features.ordering !== false;
const orderingRoutes = ordering
  ? [
      { path: '/cart', element: page(<CartPage />) },
      { path: '/checkout', element: page(<CheckoutPage />) },
      { path: '/order-success/:orderId', element: page(<OrderSuccessPage />) },
      { path: '/orders', element: page(<MyOrdersPage />) },
      { path: '/orders/:orderId', element: page(<OrderDetailPage />) },
    ]
  : [];

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/product/:id', element: <ProductPage /> },
      ...orderingRoutes,
      { path: '/profile', element: page(<ProfilePage />) },
      { path: '/login', element: page(<LoginPage />) },
      { path: '/privacy', element: page(<PrivacyPage />) },
      { path: '/terms', element: page(<TermsPage />) },
      { path: '/jobs', element: page(<JobsPage />) },
      {
        path: '/admin',
        element: (
          <StaffRoute>
            {admin(<AdminLayout />)}
          </StaffRoute>
        ),
        children: [
          { index: true, element: <StaffRoute perm="orders.view">{admin(<Dashboard />)}</StaffRoute> },
          { path: 'orders', element: <StaffRoute perm="orders.view">{admin(<OrdersAdmin />)}</StaffRoute> },
          { path: 'weigh', element: <StaffRoute perm="orders.weigh">{admin(<WeighIn />)}</StaffRoute> },
          { path: 'catalog', element: <StaffRoute perm="products.manage">{admin(<ProductsAdmin />)}</StaffRoute> },
          { path: 'delivery', element: <StaffRoute perm="slots.manage">{admin(<DeliveryAdmin />)}</StaffRoute> },
          { path: 'customers', element: <StaffRoute perm="customers.view">{admin(<CustomersAdmin />)}</StaffRoute> },
          { path: 'promos', element: <StaffRoute perm="promos.manage">{admin(<PromosAdmin />)}</StaffRoute> },
          { path: 'jobs', element: <StaffRoute perm="jobs.manage">{admin(<JobsAdmin />)}</StaffRoute> },
          { path: 'staff', element: <StaffRoute perm="staff.manage">{admin(<StaffAdmin />)}</StaffRoute> },
          { path: 'settings', element: <StaffRoute perm="settings.manage">{admin(<SettingsAdmin />)}</StaffRoute> },
        ],
      },
    ],
  },
]);

export default function App() {
  return <RouterProvider router={router} />;
}
