import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ReactNode, useEffect } from 'react';
import { AuthProvider, StaffRole, useAuth } from './context/AuthContext';
import { LandingPage } from './pages/LandingPage';
import { RegisterPage } from './pages/RegisterPage';
import { LoginPage } from './pages/LoginPage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';
import { ClientMenuPage } from './pages/ClientMenuPage';
import { KitchenPage } from './pages/KitchenPage';
import { WaiterPage } from './pages/WaiterPage';
import { AdminPage } from './pages/AdminPage';
import { SaasAdminPage } from './pages/SaasAdminPage';
import { StaffScreenSkeleton } from './components/Skeleton';

/**
 * Habilita la instalación PWA para el equipo y administradores,
 * pero oculta/desactiva la opción de instalar PWA para clientes en mesas QR (/m/*).
 */
function PwaManifestController() {
  const { pathname } = useLocation();
  const isCustomerMenu = pathname.startsWith('/m/');

  useEffect(() => {
    const existing = document.querySelector('link[rel="manifest"]');
    if (isCustomerMenu) {
      existing?.remove();
    } else if (!existing) {
      const link = document.createElement('link');
      link.rel = 'manifest';
      link.href = '/manifest.webmanifest';
      document.head.appendChild(link);
    }

    const handleInstallPrompt = (e: Event) => {
      if (isCustomerMenu) {
        e.preventDefault();
      }
    };

    window.addEventListener('beforeinstallprompt', handleInstallPrompt);
    return () => window.removeEventListener('beforeinstallprompt', handleInstallPrompt);
  }, [isCustomerMenu]);

  return null;
}

function ProtectedStaffRoute({
  allowedRoles,
  children,
}: {
  allowedRoles: StaffRole[];
  children: ReactNode;
}) {
  const { restaurant, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-[#F9F8F6] px-4 py-10 sm:px-8">
        <div className="mx-auto max-w-5xl">
          <StaffScreenSkeleton title="Cargando sesión" />
        </div>
      </div>
    );
  }
  if (!restaurant || !allowedRoles.includes(restaurant.role)) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <BrowserRouter>
      <PwaManifestController />
      <AuthProvider>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/registro" element={<RegisterPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/verificar-email" element={<VerifyEmailPage />} />
          <Route path="/m/:token" element={<ClientMenuPage />} />

          <Route
            path="/cocina"
            element={
              <ProtectedStaffRoute
                allowedRoles={['kitchen', 'restaurant_admin', 'restaurant_owner']}
              >
                <KitchenPage />
              </ProtectedStaffRoute>
            }
          />
          <Route
            path="/mesero"
            element={
              <ProtectedStaffRoute
                allowedRoles={['waiter', 'restaurant_admin', 'restaurant_owner']}
              >
                <WaiterPage />
              </ProtectedStaffRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedStaffRoute allowedRoles={['restaurant_admin', 'restaurant_owner']}>
                <AdminPage />
              </ProtectedStaffRoute>
            }
          />
          <Route
            path="/saas"
            element={
              <ProtectedStaffRoute allowedRoles={['platform_admin']}>
                <SaasAdminPage />
              </ProtectedStaffRoute>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
