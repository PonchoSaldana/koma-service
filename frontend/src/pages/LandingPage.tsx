import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import gsap from 'gsap';
import {
  QrCode,
  ChefHat,
  Receipt,
  ShieldCheck,
  ArrowRight,
  Smartphone,
  Clock,
  CheckCircle2,
  Flame,
  Users,
  BarChart3,
  Lock,
} from 'lucide-react';
import { KomaLogo } from '../components/KomaLogo';

type DemoTab = 'cliente' | 'mesero' | 'cocina';

export function LandingPage() {
  const heroRef = useRef<HTMLDivElement | null>(null);
  const [demoTab, setDemoTab] = useState<DemoTab>('cliente');

  useEffect(() => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || !heroRef.current) return;

    const ctx = gsap.context(() => {
      gsap.from('.hero-stagger', {
        y: 22,
        opacity: 0,
        duration: 0.7,
        stagger: 0.09,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      });
    }, heroRef);

    return () => ctx.revert();
  }, []);

  return (
    <div ref={heroRef} className="min-h-screen bg-[#FFFFFF] text-[#18181B]">
      {/* Header con logo principal sin fondo en tamaño protagonista */}
      <header className="sticky top-0 z-30 border-b border-[#E5E4E0] bg-[#FFFFFF]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-2.5 sm:px-6">
          <Link
            to="/"
            className="flex items-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E85D2A] rounded-xl"
          >
            <KomaLogo
              variant="principal"
              className="h-14 sm:h-16 w-auto object-contain"
            />
          </Link>

          <nav className="flex items-center gap-2 sm:gap-3">
            <Link
              to="/login"
              className="min-h-[44px] inline-flex items-center rounded-xl px-4 py-2 text-sm font-semibold text-[#18181B] hover:bg-[#F9F8F6] transition-colors"
            >
              Iniciar sesión
            </Link>
            <Link
              to="/registro"
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#E85D2A] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#C94A1C] transition-colors"
            >
              Registrar restaurante
            </Link>
          </nav>
        </div>
      </header>

      <main>
        {/* Hero con sutil tinte Terracota y vista previa interactiva */}
        <section className="relative overflow-hidden border-b border-[#E5E4E0]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-32 right-0 h-[480px] w-[480px] rounded-full bg-[#FFF3EE] blur-3xl opacity-80"
          />

          <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 pt-12 pb-16 sm:px-6 lg:grid-cols-12 lg:pt-16 lg:pb-24">
            <div className="lg:col-span-6 space-y-6">
              <div className="hero-stagger inline-flex items-center gap-2 rounded-full border border-[#E85D2A]/20 bg-[#FFF3EE] px-4 py-1.5 text-xs font-semibold text-[#C94A1C]">
                <span className="h-2 w-2 rounded-full bg-[#E85D2A]" />
                <span>Sistema operativo de salón para restaurantes</span>
              </div>

              <h1 className="hero-stagger font-display text-4xl font-extrabold tracking-tight text-[#18181B] sm:text-5xl lg:text-[54px] leading-[1.06]">
                Menú QR, cocina y cuentas en perfecta sincronía.
              </h1>

              <p className="hero-stagger max-w-xl text-base sm:text-lg text-[#52525B] leading-relaxed">
                Koma conecta a tus comensales con tu equipo en tiempo real: ordenan desde su mesa,
                el mesero aprueba con un toque, cocina prepara sin papel y la cuenta se divide
                entre amigos sin errores.
              </p>

              <div className="hero-stagger flex flex-wrap items-center gap-3 pt-1">
                <Link
                  to="/registro"
                  className="min-h-[50px] inline-flex items-center gap-2 rounded-2xl bg-[#E85D2A] px-6 py-3 text-base font-semibold text-white shadow-lg shadow-[#E85D2A]/20 hover:bg-[#C94A1C] transition-all"
                >
                  Comenzar prueba de 14 días
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/login"
                  className="min-h-[50px] inline-flex items-center gap-2 rounded-2xl border border-[#E5E4E0] bg-[#FFFFFF] px-6 py-3 text-base font-semibold text-[#18181B] hover:bg-[#F9F8F6] transition-all"
                >
                  Entrar al panel
                </Link>
              </div>

              <div className="hero-stagger grid grid-cols-3 gap-3 pt-4 border-t border-[#E5E4E0]">
                <div>
                  <p className="font-display text-xl font-extrabold text-[#18181B]">QR único</p>
                  <p className="text-xs text-[#52525B]">Multi-comensal por mesa</p>
                </div>
                <div>
                  <p className="font-display text-xl font-extrabold text-[#18181B]">SSE vivo</p>
                  <p className="text-xs text-[#52525B]">Sin refrescar pantallas</p>
                </div>
                <div>
                  <p className="font-display text-xl font-extrabold text-[#18181B]">RLS</p>
                  <p className="text-xs text-[#52525B]">Aislamiento por restaurante</p>
                </div>
              </div>
            </div>

            {/* Simulador interactivo de Koma en vivo */}
            <div className="lg:col-span-6">
              <div className="hero-stagger koma-glass rounded-3xl p-5 sm:p-6 space-y-5 will-change-transform">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E4E0] pb-4">
                  <div className="flex items-center gap-3">
                    <img
                      src="/brand/koma-orange.webp"
                      alt="Koma"
                      className="h-10 w-10 rounded-xl object-cover"
                    />
                    <div>
                      <p className="font-display text-sm font-bold text-[#18181B]">
                        Mesa Terraza 4
                      </p>
                      <p className="text-xs text-[#52525B]">Sesión abierta · 3 participantes</p>
                    </div>
                  </div>

                  {/* Selector de vista en vivo */}
                  <div className="flex rounded-xl bg-[#F9F8F6] p-1 border border-[#E5E4E0]">
                    {(
                      [
                        { id: 'cliente', label: 'Cliente' },
                        { id: 'mesero', label: 'Mesero' },
                        { id: 'cocina', label: 'Cocina' },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setDemoTab(t.id)}
                        className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold cursor-pointer transition-colors ${
                          demoTab === t.id
                            ? 'bg-[#18181B] text-white'
                            : 'text-[#52525B] hover:text-[#18181B]'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                {demoTab === 'cliente' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between rounded-2xl bg-[#F9F8F6] p-3.5 border border-[#E5E4E0]">
                      <div>
                        <p className="text-sm font-bold">2× Tacos al Pastor</p>
                        <p className="text-xs text-[#52525B]">Con piña · Folio ORD-9F2A</p>
                      </div>
                      <span className="rounded-full bg-[#D97706]/10 border border-[#D97706]/25 px-3 py-1 text-xs font-semibold text-[#D97706]">
                        En cocina
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-2xl bg-[#F9F8F6] p-3.5 border border-[#E5E4E0]">
                      <div>
                        <p className="text-sm font-bold">1× Agua de Horchata</p>
                        <p className="text-xs text-[#52525B]">Sin hielo · Folio ORD-9F2B</p>
                      </div>
                      <span className="rounded-full bg-[#16A34A]/10 border border-[#16A34A]/25 px-3 py-1 text-xs font-semibold text-[#16A34A]">
                        Listo
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-2xl bg-[#18181B] p-4 text-white">
                      <div>
                        <p className="text-xs text-white/70">Consumo acumulado (IVA incluido)</p>
                        <p className="font-display text-xl font-extrabold">$245.00 MXN</p>
                      </div>
                      <span className="rounded-xl bg-[#E85D2A] px-4 py-2 text-xs font-semibold">
                        Solicitar cuenta
                      </span>
                    </div>
                  </div>
                )}

                {demoTab === 'mesero' && (
                  <div className="space-y-3">
                    <div className="rounded-2xl bg-[#FFF3EE] border border-[#E85D2A]/25 p-4 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold text-[#C94A1C]">Nuevo pedido QR</p>
                        <p className="text-sm font-bold text-[#18181B]">
                          ORD-9F2C · 1× Quesadilla de Birria
                        </p>
                      </div>
                      <span className="rounded-xl bg-[#E85D2A] px-3.5 py-2 text-xs font-semibold text-white">
                        Aprobar a cocina
                      </span>
                    </div>
                    <div className="rounded-2xl bg-[#F9F8F6] border border-[#E5E4E0] p-4 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-semibold text-[#2563EB]">Mesa ocupada</p>
                        <p className="text-sm font-bold">Saldo pendiente: $245.00</p>
                      </div>
                      <span className="rounded-full bg-[#2563EB]/10 px-3 py-1 text-xs font-semibold text-[#2563EB]">
                        Cuenta abierta
                      </span>
                    </div>
                  </div>
                )}

                {demoTab === 'cocina' && (
                  <div className="space-y-3">
                    <div className="rounded-2xl bg-[#F9F8F6] border border-[#E5E4E0] p-4 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="font-display text-sm font-bold">ORD-9F2A · Mesa 4</span>
                        <span className="rounded-full bg-[#D97706]/10 px-2.5 py-0.5 text-xs font-semibold text-[#D97706]">
                          Hace 4 min
                        </span>
                      </div>
                      <p className="text-sm text-[#18181B]">2× Tacos al Pastor (sin cebolla)</p>
                      <div className="inline-flex items-center gap-1.5 rounded-xl bg-[#16A34A] px-3.5 py-2 text-xs font-semibold text-white">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Marcar listo
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Bento Operativo */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20 space-y-10">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-[#E85D2A]">
              Diseñado para operación real
            </p>
            <h2 className="font-display text-3xl font-extrabold tracking-tight text-[#18181B]">
              Cada rol tiene exactamente lo que necesita
            </h2>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            <article className="koma-surface-card koma-card-hover rounded-3xl p-6 space-y-3">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFF3EE] text-[#E85D2A]">
                <QrCode className="h-6 w-6" />
              </div>
              <h3 className="font-display text-lg font-bold">Menú móvil sin apps</h3>
              <p className="text-sm text-[#52525B] leading-relaxed">
                Tokens QR de alta entropía rotables y revocables. Varios comensales en la misma
                mesa ordenan sobre una sola sesión activa.
              </p>
            </article>

            <article className="koma-surface-card koma-card-hover rounded-3xl p-6 space-y-3">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFF3EE] text-[#E85D2A]">
                <Flame className="h-6 w-6" />
              </div>
              <h3 className="font-display text-lg font-bold">Aprobación y KDS en vivo</h3>
              <p className="text-sm text-[#52525B] leading-relaxed">
                El mesero valida pedidos antes de cocina. Las comandas llegan al instante vía SSE y
                las cancelaciones quedan auditadas con motivo.
              </p>
            </article>

            <article className="koma-surface-card koma-card-hover rounded-3xl p-6 space-y-3">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFF3EE] text-[#E85D2A]">
                <Receipt className="h-6 w-6" />
              </div>
              <h3 className="font-display text-lg font-bold">Pagos parciales y división</h3>
              <p className="text-sm text-[#52525B] leading-relaxed">
                Efectivo, tarjeta en terminal o transferencia con idempotencia anti-doble-cobro,
                propinas separadas del consumo y división por producto.
              </p>
            </article>
          </div>
        </section>

        {/* Bloque de Seguridad y Finanzas */}
        <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
          <div className="rounded-3xl bg-[#18181B] p-8 sm:p-12 text-white grid gap-8 lg:grid-cols-12 items-center">
            <div className="lg:col-span-7 space-y-4">
              <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1 text-xs font-semibold text-[#FFF3EE]">
                <ShieldCheck className="h-4 w-4 text-[#E85D2A]" />
                <span>Arquitectura Multi-Tenant Verificada</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold leading-tight">
                Aislamiento estricto por restaurante y reportes financieros claros.
              </h2>
              <p className="text-sm sm:text-base text-white/75 leading-relaxed">
                Cada restaurante opera aislado con PostgreSQL Row-Level Security (FORCE RLS).
                Diferenciamos ventas registradas, cobros, propinas, devoluciones y utilidad
                estimada únicamente cuando existen costos reales capturados.
              </p>
            </div>

            <div className="lg:col-span-5 grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-white/5 border border-white/10 p-4 space-y-1.5">
                <Lock className="h-5 w-5 text-[#E85D2A]" />
                <p className="font-display text-sm font-bold">FORCE RLS</p>
                <p className="text-xs text-white/65">Cero acceso cruzado entre tenants</p>
              </div>
              <div className="rounded-2xl bg-white/5 border border-white/10 p-4 space-y-1.5">
                <BarChart3 className="h-5 w-5 text-[#E85D2A]" />
                <p className="font-display text-sm font-bold">Utilidad D11</p>
                <p className="text-xs text-white/65">Solo con costos históricos reales</p>
              </div>
              <div className="rounded-2xl bg-white/5 border border-white/10 p-4 space-y-1.5">
                <Users className="h-5 w-5 text-[#E85D2A]" />
                <p className="font-display text-sm font-bold">Roles y Auditoría</p>
                <p className="text-xs text-white/65">Bitácora inmutable de acciones</p>
              </div>
              <div className="rounded-2xl bg-white/5 border border-white/10 p-4 space-y-1.5">
                <Smartphone className="h-5 w-5 text-[#E85D2A]" />
                <p className="font-display text-sm font-bold">Cookies HttpOnly</p>
                <p className="text-xs text-white/65">Sesiones blindadas en servidor</p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#E5E4E0] bg-[#F9F8F6]">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 flex flex-wrap items-center justify-between gap-4">
          <KomaLogo variant="principal" className="h-12 w-auto object-contain" />
          <div className="flex items-center gap-6 text-xs font-semibold text-[#52525B]">
            <Link to="/registro" className="hover:text-[#E85D2A]">
              Registrar restaurante
            </Link>
            <Link to="/login" className="hover:text-[#E85D2A]">
              Acceso personal
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
