import { ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LogOut, Utensils, ChefHat, LayoutDashboard, Shield } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { KomaLogo } from './KomaLogo';

export function StaffShell({ children }: { children: ReactNode }) {
  const { user, restaurant, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const role = restaurant?.role;
  const navItems = [
    ...(role && ['waiter', 'restaurant_admin', 'restaurant_owner'].includes(role)
      ? [{ to: '/mesero', label: 'Mesero', icon: Utensils }]
      : []),
    ...(role && ['kitchen', 'waiter', 'restaurant_admin', 'restaurant_owner'].includes(role)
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
    <div className="min-h-screen bg-[#F3F2F0] text-[#1C1D1F]">
      <header className="sticky top-0 z-30 border-b border-[#E5E3DF] bg-white/90 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 py-2.5 sm:px-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <Link to="/" className="flex items-center gap-2">
              <KomaLogo variant="principal" className="h-8 w-auto" />
            </Link>
            {restaurant && (
              <div className="hidden sm:block border-l border-[#E5E3DF] pl-4">
                <p className="text-xs font-bold leading-tight">{restaurant.name}</p>
                <p className="text-[11px] text-[#5A5D62]">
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
                      ? 'bg-[#1C1D1F] text-white'
                      : 'text-[#5A5D62] hover:bg-[#F3F2F0] hover:text-[#1C1D1F]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </Link>
              );
            })}

            <button
              type="button"
              onClick={handleLogout}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-[#5A5D62] hover:bg-red-50 hover:text-red-700 cursor-pointer transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              Salir
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
