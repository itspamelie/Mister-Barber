import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Layout } from './components/Layout';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { AgendaPage } from './pages/AgendaPage';
import { ClientsPage } from './pages/ClientsPage';
import { BarbersPage } from './pages/BarbersPage';
import { ServicesPage } from './pages/ServicesPage';
import { HolidaysPage } from './pages/HolidaysPage';
import { RentControlPage } from './pages/RentControlPage';
import { SettingsPage } from './pages/SettingsPage';
import { BarberStatsPage } from './pages/BarberStatsPage';
import { InventoryPage } from './pages/InventoryPage';
import { ElVallePage } from './pages/ElVallePage';

function LoadingScreen() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-obsidian text-white">
      <div className="relative p-2">
        <div className="pointer-events-none absolute -right-1 -top-1 h-8 w-8 border-r-2 border-t-2 border-gold" />
        <div className="pointer-events-none absolute -bottom-1 -left-1 h-8 w-8 border-b-2 border-l-2 border-gold" />
        <img
          src="/logo.jpg"
          alt="Mister Barber"
          className="h-20 w-20 border border-white/10 object-cover"
        />
      </div>
      <p
        className="mt-4 text-xs font-medium uppercase tracking-[0.24em] text-gold"
        style={{ fontFamily: 'var(--font-editorial)' }}
      >
        Cargando Mister Barber...
      </p>
    </div>
  );
}

function ProtectedRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return children;
}

function AdminRoute({ children }) {
  const { isAdmin, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!isAdmin) return <Navigate to="/panel" replace />;
  return children;
}

function BarberOrAdminRoute({ children }) {
  const { isAdmin, isBarbero, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!isAdmin && !isBarbero) return <Navigate to="/panel" replace />;
  return children;
}

function ElValleRoute({ children }) {
  const { hasElValleAccess, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!hasElValleAccess) return <Navigate to="/panel" replace />;
  return children;
}

function GuestRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  if (isAuthenticated) return <Navigate to="/panel" replace />;
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<HomePage />} />

          <Route
            path="/login"
            element={
              <GuestRoute>
                <LoginPage />
              </GuestRoute>
            }
          />

          <Route
            path="/panel"
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route index element={<AgendaPage />} />
            <Route path="clients" element={<ClientsPage />} />
            <Route path="inventory" element={<InventoryPage />} />
            <Route
              path="my-stats"
              element={
                <BarberOrAdminRoute>
                  <BarberStatsPage />
                </BarberOrAdminRoute>
              }
            />
            <Route path="barbers" element={<BarbersPage />} />
            <Route path="services" element={<ServicesPage />} />
            <Route path="holidays" element={<HolidaysPage />} />
            <Route
              path="rent-control"
              element={
                <AdminRoute>
                  <RentControlPage />
                </AdminRoute>
              }
            />
            <Route
              path="el-valle"
              element={
                <ElValleRoute>
                  <ElVallePage />
                </ElValleRoute>
              }
            />
            <Route path="settings" element={<SettingsPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
