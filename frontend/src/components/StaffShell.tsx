import { ReactNode, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LogOut, Utensils, ChefHat, LayoutDashboard, Shield } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { KomaLogo } from './KomaLogo';
import { ActionModal } from './ActionModal';

export function StaffShell({ children }: { children: ReactNode }) {
  const { user, restaurant, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);

  const handleConfirmLogout = async () => {
    setConfirmLogoutOpen(false);
    await logout();
    navigate('/login');
  };

  const role = restaurant?.role;
  const navItems = [
    ...(role && ['waiter', 'restaurant_admin', 'restaurant_owner'].includes(role)
      ? [{ to: '/mesero', label: 'Mesero', icon: Utensils }]
      : []),
    ...(role && ['kitchen', 'restaurant_admin', 'restaurant_owner'].includes(role)
      ? [{ to: '/cocina', label: 'Cocina', icon: ChefHat }]
      : []),
    ...(role && ['restaurant_admin', 'restaurant_owner'].includes(role)
      ? [{ to: '/admin', label: 'Administración', icon: LayoutDashboard }]
      : []),
    ...(role === 'platform_admin'
      ? [{ to: '/saas', label: 'Panel SaaS', icon: Shield }]
      : []),
  ];

  return (
    <div className="min-h-screen bg-[#FFFFFF] text-[#18181B]">
      <header className="sticky top-0 z-30 border-b border-[#E5E4E0] bg-[#F9F8F6]/95 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 py-2.5 sm:px-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <Link to="/" className="flex items-center">
              <KomaLogo variant="principal" className="h-11 w-auto object-contain" />
            </Link>
            {restaurant && (
              <div className="hidden sm:block border-l border-[#E5E4E0] pl-4">
                <p className="text-xs font-bold leading-tight text-[#18181B]">{restaurant.name}</p>
                <p className="text-[11px] text-[#52525B]">
                  {user?.full_name} · {restaurant.role}
                </p>
              </div>
            )}
          </div>

          <nav className="flex items-center gap-1.5 overflow-x-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = location.pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#E85D2A] text-white shadow-sm'
                      : 'text-[#52525B] hover:bg-[#FFFFFF] hover:text-[#18181B]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </Link>
              );
            })}

            <button
              type="button"
              onClick={() => setConfirmLogoutOpen(true)}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-[#52525B] hover:bg-[#DC2626]/10 hover:text-[#DC2626] cursor-pointer transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              Salir
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">{children}</main>

      <ActionModal
        open={confirmLogoutOpen}
        title="¿Cerrar sesión?"
        description="Saldrás de tu cuenta actual en Koma y tendrás que volver a iniciar sesión para acceder al panel."
        confirmLabel="Sí, cerrar sesión"
        cancelLabel="Cancelar"
        tone="danger"
        onConfirm={handleConfirmLogout}
        onCancel={() => setConfirmLogoutOpen(false)}
      />
    </div>
  );
}
