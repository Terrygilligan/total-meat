import { lazy, Suspense, type ReactElement } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import Layout from './components/Layout';
import StaffRoute from './components/StaffRoute';
import Home from './pages/Home';
import ProductPage from './pages/ProductPage';
import CartPage from './pages/CartPage';
import CheckoutPage from './pages/CheckoutPage';
import OrderSuccessPage from './pages/OrderSuccessPage';
import MyOrdersPage from './pages/MyOrdersPage';
import OrderDetailPage from './pages/OrderDetailPage';
import ProfilePage from './pages/ProfilePage';
import LoginPage from './pages/LoginPage';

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

const admin = (el: ReactElement) => <Suspense fallback={null}>{el}</Suspense>;

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/product/:id', element: <ProductPage /> },
      { path: '/cart', element: <CartPage /> },
      { path: '/checkout', element: <CheckoutPage /> },
      { path: '/order-success/:orderId', element: <OrderSuccessPage /> },
      { path: '/orders', element: <MyOrdersPage /> },
      { path: '/orders/:orderId', element: <OrderDetailPage /> },
      { path: '/profile', element: <ProfilePage /> },
      { path: '/login', element: <LoginPage /> },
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
