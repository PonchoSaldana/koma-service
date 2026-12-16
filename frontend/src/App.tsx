import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ReactNode } from 'react';
import { AuthProvider, StaffRole, useAuth } from './context/AuthContext';
import { LandingPage } from './pages/LandingPage';
import { RegisterPage } from './pages/RegisterPage';
import { LoginPage } from './pages/LoginPage';
import { ClientMenuPage } from './pages/ClientMenuPage';
import { KitchenPage } from './pages/KitchenPage';
import { WaiterPage } from './pages/WaiterPage';
import { AdminPage } from './pages/AdminPage';
import { SaasAdminPage } from './pages/SaasAdminPage';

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
      <div className="min-h-screen bg-[#F3F2F0] flex items-center justify-center text-sm text-[#5A5D62]">
        Cargando sesión...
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
      <AuthProvider>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/registro" element={<RegisterPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/m/:token" element={<ClientMenuPage />} />

          <Route
            path="/cocina"
            element={
              <ProtectedStaffRoute
                allowedRoles={['kitchen', 'waiter', 'restaurant_admin', 'restaurant_owner']}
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
