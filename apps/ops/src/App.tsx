import { BrowserRouter, Route, Routes } from 'react-router-dom';
import Landing from './pages/Landing';
import Signup from './pages/Signup';
import Describe from './pages/Describe';
import Login from './pages/Login';
import VerifyEmail from './pages/VerifyEmail';
import SiteStatus from './pages/SiteStatus';
import Dashboard from './pages/Dashboard';

export default function App() {
  return (
    <BrowserRouter>
      <main id="main">
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/describe" element={<Describe />} />
          <Route path="/login" element={<Login />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/sites/:clientId" element={<SiteStatus />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="*" element={<Landing />} />
        </Routes>
      </main>
    </BrowserRouter>
  );
}
