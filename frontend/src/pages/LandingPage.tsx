import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import gsap from 'gsap';
import {
  QrCode,
  ChefHat,
  Receipt,
  ShieldCheck,
  Sparkles,
  ArrowRight,
  Smartphone,
  Clock,
} from 'lucide-react';
import { KomaLogo } from '../components/KomaLogo';

export function LandingPage() {
  const heroRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || !heroRef.current) return;

    const ctx = gsap.context(() => {
      gsap.from('.hero-stagger', {
        y: 20,
        opacity: 0,
        duration: 0.65,
        stagger: 0.1,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      });
    }, heroRef);

    return () => ctx.revert();
  }, []);

  return (
    <div ref={heroRef} className="min-h-screen bg-[#F3F2F0] text-[#1C1D1F]">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-[#E5E3DF]/80 bg-[#F3F2F0]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <Link to="/" className="flex items-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E85D2A] rounded-lg">
            <KomaLogo variant="principal" className="h-9 sm:h-10 w-auto object-contain" />
          </Link>

          <nav className="flex items-center gap-2 sm:gap-3">
            <Link
              to="/login"
              className="min-h-[44px] inline-flex items-center rounded-xl px-4 py-2 text-sm font-medium text-[#1C1D1F] hover:bg-white transition-colors"
            >
              Iniciar sesión
            </Link>
            <Link
              to="/registro"
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#E85D2A] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#D24E1E] transition-colors"
            >
              Registrar restaurante
            </Link>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pt-12 pb-16 sm:px-6 lg:grid-cols-12 lg:pt-20 lg:pb-24">
          <div className="lg:col-span-7 space-y-6">
            <div className="hero-stagger inline-flex items-center gap-2 rounded-full border border-[#E5E3DF] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#5A5D62]">
              <Sparkles className="h-3.5 w-3.5 text-[#E85D2A]" />
              <span>Plataforma multi-restaurante para salón</span>
            </div>

            <h1 className="hero-stagger font-display text-4xl font-extrabold tracking-tight text-[#1C1D1F] sm:text-5xl lg:text-6xl leading-[1.08]">
              Tu salón conectado desde la mesa hasta la cocina.
            </h1>

            <p className="hero-stagger max-w-xl text-base sm:text-lg text-[#5A5D62] leading-relaxed">
              Con Koma tus comensales escanean el QR de su mesa, ordenan sin descargar apps,
              tus meseros aprueban con un toque, cocina recibe comandas en tiempo real y la cuenta
              se divide sin fricciones.
            </p>

            <div className="hero-stagger flex flex-wrap items-center gap-3 pt-2">
              <Link
                to="/registro"
                className="min-h-[48px] inline-flex items-center gap-2 rounded-2xl bg-[#E85D2A] px-6 py-3 text-base font-semibold text-white shadow-lg shadow-[#E85D2A]/20 hover:bg-[#D24E1E] transition-all"
              >
                Comenzar prueba gratis
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/login"
                className="min-h-[48px] inline-flex items-center gap-2 rounded-2xl border border-[#E5E3DF] bg-white px-6 py-3 text-base font-semibold text-[#1C1D1F] hover:bg-[#FAF9F7] transition-all"
              >
                Entrar al panel
              </Link>
            </div>

            <div className="hero-stagger flex flex-wrap items-center gap-6 pt-4 text-xs font-medium text-[#5A5D62]">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-[#E85D2A]" />
                Aislamiento multi-tenant RLS
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-[#E85D2A]" />
                Actualización en tiempo real SSE
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Smartphone className="h-4 w-4 text-[#E85D2A]" />
                PWA móvil sin descargas
              </span>
            </div>
          </div>

          {/* Floating spatial preview card */}
          <div className="lg:col-span-5">
            <div className="hero-stagger koma-glass rounded-3xl p-6 space-y-5 will-change-transform">
              <div className="flex items-center justify-between border-b border-[#E5E3DF] pb-4">
                <div className="flex items-center gap-3">
                  <img
                    src="/brand/koma-orange.webp"
                    alt="Koma"
                    className="h-10 w-10 rounded-xl object-cover"
                  />
                  <div>
                    <p className="text-sm font-bold text-[#1C1D1F]">Mesa Terraza 4</p>
                    <p className="text-xs text-[#5A5D62]">Sesión activa · 3 comensales</p>
                  </div>
                </div>
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                  En vivo
                </span>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between rounded-2xl bg-white p-3.5 border border-[#E5E3DF]">
                  <div>
                    <p className="text-sm font-semibold">2× Tacos al Pastor</p>
                    <p className="text-xs text-[#5A5D62]">Con piña · Folio ORD-9F2A</p>
                  </div>
                  <span className="rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">
                    En cocina
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-2xl bg-white p-3.5 border border-[#E5E3DF]">
                  <div>
                    <p className="text-sm font-semibold">1× Agua de Horchata</p>
                    <p className="text-xs text-[#5A5D62]">Sin hielo · Folio ORD-9F2B</p>
                  </div>
                  <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                    Listo
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-2xl bg-[#1C1D1F] p-4 text-white">
                <div>
                  <p className="text-xs text-white/70">Total acumulado (IVA incluido)</p>
                  <p className="text-xl font-bold">$245.00 MXN</p>
                </div>
                <span className="rounded-xl bg-[#E85D2A] px-3.5 py-2 text-xs font-semibold">
                  Dividir cuenta
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* 3-Step Flow */}
        <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
          <div className="grid gap-5 md:grid-cols-3">
            <article className="koma-card koma-card-hover rounded-3xl p-6 space-y-3">
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#E85D2A]/10 text-[#E85D2A]">
                <QrCode className="h-5 w-5" />
              </div>
              <h2 className="font-display text-lg font-bold">1. Escaneo por mesa</h2>
              <p className="text-sm text-[#5A5D62] leading-relaxed">
                Cada mesa tiene un token QR seguro y rotable. Varios comensales pueden unirse a la
                misma sesión desde su propio teléfono.
              </p>
            </article>

            <article className="koma-card koma-card-hover rounded-3xl p-6 space-y-3">
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#E85D2A]/10 text-[#E85D2A]">
                <ChefHat className="h-5 w-5" />
              </div>
              <h2 className="font-display text-lg font-bold">2. Control en salón y cocina</h2>
              <p className="text-sm text-[#5A5D62] leading-relaxed">
                El mesero aprueba los pedidos antes de enviarlos a cocina. La cola de preparación se
                actualiza al instante vía SSE.
              </p>
            </article>

            <article className="koma-card koma-card-hover rounded-3xl p-6 space-y-3">
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#E85D2A]/10 text-[#E85D2A]">
                <Receipt className="h-5 w-5" />
              </div>
              <h2 className="font-display text-lg font-bold">3. Cobro flexible y reportes</h2>
              <p className="text-sm text-[#5A5D62] leading-relaxed">
                Pagos parciales idempotentes, propinas opcionales, división por persona y reporte
                financiero con costos y auditoría.
              </p>
            </article>
          </div>
        </section>
      </main>
    </div>
  );
}
