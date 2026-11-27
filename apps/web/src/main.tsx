import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@brand/theme.css';
import './styles/app.css';
import './i18n';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <CartProvider>
        <App />
      </CartProvider>
    </AuthProvider>
  </StrictMode>,
);
