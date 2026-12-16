import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import gsap from 'gsap';
import {
  QrCode,
  Receipt,
  ShieldCheck,
  ArrowRight,
  Smartphone,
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
      {/* Header con logo principal grande y limpio */}
      <header className="sticky top-0 z-30 border-b border-[#E5E4E0] bg-[#FFFFFF]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-2 sm:px-6">
          <Link
            to="/"
            className="flex items-center rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E85D2A]"
          >
            <KomaLogo
              variant="principal"
              className="h-12 sm:h-14 w-auto object-contain"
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
        {/* Hero */}
        <section className="relative overflow-hidden border-b border-[#E5E4E0]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-32 right-0 h-[480px] w-[480px] rounded-full bg-[#FFF3EE] blur-3xl opacity-80"
          />

          <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 pt-12 pb-16 sm:px-6 lg:grid-cols-12 lg:pt-16 lg:pb-24">
            <div className="lg:col-span-6 space-y-6">
              <h1 className="hero-stagger font-display text-4xl font-extrabold tracking-tight text-[#18181B] sm:text-5xl lg:text-[54px] leading-[1.06]">
                Atiende más rápido desde la mesa hasta la cocina.
              </h1>

              <p className="hero-stagger max-w-xl text-base sm:text-lg text-[#52525B] leading-relaxed">
                Tus clientes escanean el código QR de su mesa y piden desde su celular sin descargar
                nada. Tus meseros aprueban la orden con un toque, cocina la prepara al instante y
                la cuenta se divide sin complicaciones.
              </p>

              <div className="hero-stagger flex flex-wrap items-center gap-3 pt-1">
                <Link
                  to="/registro"
                  className="min-h-[50px] inline-flex items-center gap-2 rounded-2xl bg-[#E85D2A] px-6 py-3 text-base font-semibold text-white shadow-lg shadow-[#E85D2A]/20 hover:bg-[#C94A1C] transition-all"
                >
                  Registrar mi restaurante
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
                  <p className="font-display text-xl font-extrabold text-[#18181B]">Sin apps</p>
                  <p className="text-xs text-[#52525B]">Directo desde la cámara</p>
                </div>
                <div>
                  <p className="font-display text-xl font-extrabold text-[#18181B]">Al instante</p>
                  <p className="text-xs text-[#52525B]">Pedidos en cocina al momento</p>
                </div>
                <div>
                  <p className="font-display text-xl font-extrabold text-[#18181B]">Sin errores</p>
                  <p className="text-xs text-[#52525B]">Cuentas y propinas claras</p>
                </div>
              </div>
            </div>

            {/* Simulador interactivo en vivo */}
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
                      <p className="text-xs text-[#52525B]">Mesa activa · 3 comensales</p>
                    </div>
                  </div>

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
                        <p className="text-xs text-[#52525B]">Con piña · Pedido #104</p>
                      </div>
                      <span className="rounded-full bg-[#D97706]/10 border border-[#D97706]/25 px-3 py-1 text-xs font-semibold text-[#D97706]">
                        En cocina
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-2xl bg-[#F9F8F6] p-3.5 border border-[#E5E4E0]">
                      <div>
                        <p className="text-sm font-bold">1× Agua de Horchata</p>
                        <p className="text-xs text-[#52525B]">Sin hielo · Pedido #105</p>
                      </div>
                      <span className="rounded-full bg-[#16A34A]/10 border border-[#16A34A]/25 px-3 py-1 text-xs font-semibold text-[#16A34A]">
                        Listo
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-2xl bg-[#18181B] p-4 text-white">
                      <div>
                        <p className="text-xs text-white/70">Total de la mesa (IVA incluido)</p>
                        <p className="font-display text-xl font-extrabold">$245.00 MXN</p>
                      </div>
                      <span className="rounded-xl bg-[#E85D2A] px-4 py-2 text-xs font-semibold">
                        Pedir la cuenta
                      </span>
                    </div>
                  </div>
                )}

                {demoTab === 'mesero' && (
                  <div className="space-y-3">
                    <div className="rounded-2xl bg-[#FFF3EE] border border-[#E85D2A]/25 p-4 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold text-[#C94A1C]">Nuevo pedido de mesa</p>
                        <p className="text-sm font-bold text-[#18181B]">
                          Pedido #106 · 1× Quesadilla de Birria
                        </p>
                      </div>
                      <span className="rounded-xl bg-[#E85D2A] px-3.5 py-2 text-xs font-semibold text-white">
                        Enviar a cocina
                      </span>
                    </div>
                    <div className="rounded-2xl bg-[#F9F8F6] border border-[#E5E4E0] p-4 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-semibold text-[#2563EB]">Mesa ocupada</p>
                        <p className="text-sm font-bold">Por cobrar: $245.00</p>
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
                        <span className="font-display text-sm font-bold">Pedido #104 · Mesa 4</span>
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

        {/* Plan único de $799 MXN / mes */}
        <section className="mx-auto max-w-6xl px-4 pt-12 pb-6 sm:px-6">
          <div className="rounded-3xl border border-[#E5E4E0] bg-[#F9F8F6] p-8 sm:p-10 grid gap-8 lg:grid-cols-12 items-center">
            <div className="lg:col-span-7 space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-[#E85D2A]">
                Precio claro y sin comisiones por pedido
              </p>
              <h2 className="font-display text-3xl font-extrabold tracking-tight text-[#18181B]">
                Un solo plan con todo incluido
              </h2>
              <p className="text-sm sm:text-base text-[#52525B] leading-relaxed">
                Sin planes confusos ni cobros por mesa. Incluye menú digital con QR, vistas
                separadas para mesero y cocina, división de cuentas, propinas y reportes reales.
              </p>
              <ul className="grid gap-2 pt-2 sm:grid-cols-2 text-sm text-[#18181B]">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16A34A]" />
                  <span>Mesas, códigos QR y platillos ilimitados</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16A34A]" />
                  <span>Perfiles de mesero y cocina incluidos</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16A34A]" />
                  <span>División de cuentas y recibo en PDF</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16A34A]" />
                  <span>Reportes de ventas, cobros y costos</span>
                </li>
              </ul>
            </div>

            <div className="lg:col-span-5">
              <div className="koma-card rounded-3xl p-6 sm:p-8 text-center space-y-4">
                <p className="text-xs font-bold uppercase tracking-wider text-[#52525B]">
                  Plan Koma Mensual
                </p>
                <div className="flex items-baseline justify-center gap-1.5">
                  <span className="font-display text-5xl font-extrabold text-[#18181B]">$799</span>
                  <span className="text-sm font-semibold text-[#52525B]">MXN / mes</span>
                </div>
                <p className="text-xs text-[#52525B]">
                  Pago mensual único por restaurante. Activa tu cuenta hoy mismo.
                </p>
                <Link
                  to="/registro"
                  className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#E85D2A] px-5 py-3 text-sm font-semibold text-white hover:bg-[#C94A1C] transition-colors"
                >
                  Registrar mi restaurante
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Beneficios para el restaurante */}
        <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 space-y-10">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-[#E85D2A]">
              Pensado para tu día a día
            </p>
            <h2 className="font-display text-3xl font-extrabold tracking-tight text-[#18181B]">
              Cada área de tu restaurante trabaja conectada
            </h2>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            <article className="koma-surface-card koma-card-hover rounded-3xl p-6 space-y-3">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFF3EE] text-[#E85D2A]">
                <QrCode className="h-6 w-6" />
              </div>
              <h3 className="font-display text-lg font-bold">Menú digital con QR por mesa</h3>
              <p className="text-sm text-[#52525B] leading-relaxed">
                Imprime el código QR de cada mesa. Varios amigos en la misma mesa pueden ver el
                menú y pedir desde su propio teléfono.
              </p>
            </article>

            <article className="koma-surface-card koma-card-hover rounded-3xl p-6 space-y-3">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFF3EE] text-[#E85D2A]">
                <Flame className="h-6 w-6" />
              </div>
              <h3 className="font-display text-lg font-bold">Salón y cocina sin gritos</h3>
              <p className="text-sm text-[#52525B] leading-relaxed">
                Tu mesero revisa y aprueba cada pedido antes de que llegue a cocina. Si un platillo
                se agota, lo ocultas del menú con un toque.
              </p>
            </article>

            <article className="koma-surface-card koma-card-hover rounded-3xl p-6 space-y-3">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFF3EE] text-[#E85D2A]">
                <Receipt className="h-6 w-6" />
              </div>
              <h3 className="font-display text-lg font-bold">Cuentas claras y división fácil</h3>
              <p className="text-sm text-[#52525B] leading-relaxed">
                Acepta pagos parciales en efectivo, tarjeta o transferencia, registra propinas y
                permite que cada persona pague solo lo que consumió.
              </p>
            </article>
          </div>
        </section>

        {/* Bloque de control y tranquilidad para el dueño */}
        <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
          <div className="rounded-3xl bg-[#18181B] p-8 sm:p-12 text-white grid gap-8 lg:grid-cols-12 items-center">
            <div className="lg:col-span-7 space-y-4">
              <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1 text-xs font-semibold text-[#FFF3EE]">
                <ShieldCheck className="h-4 w-4 text-[#E85D2A]" />
                <span>Control total para dueños</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold leading-tight">
                Tu negocio protegido y tus números claros desde el primer día.
              </h2>
              <p className="text-sm sm:text-base text-white/75 leading-relaxed">
                Cada restaurante tiene su propio espacio privado. Consulta cuánto vendes, cuánto
                cobras, tus propinas, devoluciones y la utilidad estimada de tus platillos sin
                depender de hojas de cálculo.
              </p>
            </div>

            <div className="lg:col-span-5 grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-white/5 border border-white/10 p-4 space-y-1.5">
                <Lock className="h-5 w-5 text-[#E85D2A]" />
                <p className="font-display text-sm font-bold">Espacio privado</p>
                <p className="text-xs text-white/65">Tus datos nunca se mezclan con otros negocios</p>
              </div>
              <div className="rounded-2xl bg-white/5 border border-white/10 p-4 space-y-1.5">
                <BarChart3 className="h-5 w-5 text-[#E85D2A]" />
                <p className="font-display text-sm font-bold">Reportes reales</p>
                <p className="text-xs text-white/65">Ventas, cobros, propinas y costos claros</p>
              </div>
              <div className="rounded-2xl bg-white/5 border border-white/10 p-4 space-y-1.5">
                <Users className="h-5 w-5 text-[#E85D2A]" />
                <p className="font-display text-sm font-bold">Permisos por puesto</p>
                <p className="text-xs text-white/65">Cada mesero y cocinero ve solo lo suyo</p>
              </div>
              <div className="rounded-2xl bg-white/5 border border-white/10 p-4 space-y-1.5">
                <Smartphone className="h-5 w-5 text-[#E85D2A]" />
                <p className="font-display text-sm font-bold">Acceso protegido</p>
                <p className="text-xs text-white/65">Historial de cobros y cancelaciones</p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#E5E4E0] bg-[#F9F8F6]">
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 flex flex-wrap items-center justify-between gap-4">
          <KomaLogo variant="principal" className="h-11 w-auto object-contain" />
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
