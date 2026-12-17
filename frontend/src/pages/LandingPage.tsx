import { FormEvent, useEffect, useRef, useState } from 'react';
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
  ClipboardCheck,
  ChefHat,
  Sparkles,
  Mail,
  Phone,
  Send,
} from 'lucide-react';
import { KomaLogo } from '../components/KomaLogo';
import celPhone from '../../../assets/koma/logos/cel.png';
import { apiRequest, ApiError } from '../lib/api';

type ContactFormState = {
  full_name: string;
  email: string;
  phone: string;
  restaurant_name: string;
  message: string;
  consent_to_contact: boolean;
  website: string;
};

const EMPTY_CONTACT_FORM: ContactFormState = {
  full_name: '',
  email: '',
  phone: '',
  restaurant_name: '',
  message: '',
  consent_to_contact: false,
  website: '',
};

export function LandingPage() {
  const heroRef = useRef<HTMLDivElement | null>(null);
  const [contactForm, setContactForm] = useState<ContactFormState>(EMPTY_CONTACT_FORM);
  const [contactSending, setContactSending] = useState(false);
  const [contactSent, setContactSent] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);

  const handleContactSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setContactError(null);
    setContactSent(false);
    setContactSending(true);
    try {
      await apiRequest('/api/public/contact', {
        method: 'POST',
        body: JSON.stringify(contactForm),
      });
      setContactForm(EMPTY_CONTACT_FORM);
      setContactSent(true);
    } catch (error) {
      setContactError(error instanceof ApiError ? error.message : 'No se pudo enviar tu mensaje. Inténtalo de nuevo.');
    } finally {
      setContactSending(false);
    }
  };

  useEffect(() => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || !heroRef.current) return;

    const observers: IntersectionObserver[] = [];
    const ctx = gsap.context(() => {
      const entrance = gsap.from('.hero-stagger', {
        y: 22,
        opacity: 0,
        duration: 0.7,
        stagger: 0.09,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      });

      entrance.eventCallback('onComplete', () => {
        gsap.to('.hero-phone', {
          y: -10,
          duration: 2.8,
          repeat: -1,
          yoyo: true,
          ease: 'sine.inOut',
        });
        gsap.to('.hero-orbit', {
          rotation: 360,
          duration: 32,
          repeat: -1,
          ease: 'none',
        });
      });

      const reveal = (selector: string) => {
        const elements = gsap.utils.toArray<HTMLElement>(selector);
        const observer = new IntersectionObserver((entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            gsap.fromTo(
              entry.target,
              { y: 24, autoAlpha: 0 },
              { y: 0, autoAlpha: 1, duration: 0.65, ease: 'power3.out', clearProps: 'all' }
            );
            observer.unobserve(entry.target);
          });
        }, { threshold: 0.15 });
        elements.forEach((element) => observer.observe(element));
        observers.push(observer);
        return observer;
      };

      reveal('.landing-reveal');
      reveal('.workflow-card');
    }, heroRef);

    return () => {
      observers.forEach((observer) => observer.disconnect());
      ctx.revert();
    };
  }, []);

  return (
    <div ref={heroRef} className="min-h-screen overflow-x-hidden bg-[#FFFFFF] text-[#18181B]">
      {/* Header con logo principal grande y limpio */}
      <header className="sticky top-0 z-30 border-b border-[#E5E4E0] bg-[#FFFFFF]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 pb-3 pt-6 sm:px-6 sm:pb-3 sm:pt-8">
          <Link
            to="/"
            className="flex items-center rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E85D2A]"
          >
            <KomaLogo
              variant="principal"
              className="h-9 w-auto object-contain sm:h-14"
            />
          </Link>

          <nav className="flex shrink-0 items-center gap-1 sm:gap-3">
            <Link
              to="/login"
              className="inline-flex min-h-10 items-center whitespace-nowrap rounded-xl px-2.5 py-2 text-xs font-semibold text-[#18181B] transition-colors hover:bg-[#F9F8F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E85D2A] sm:min-h-[44px] sm:px-4 sm:text-sm"
            >
              <span className="sm:hidden">Entrar</span>
              <span className="hidden sm:inline">Iniciar sesión</span>
            </Link>
            <Link
              to="/registro"
              className="inline-flex min-h-10 items-center justify-center whitespace-nowrap rounded-xl bg-[#E85D2A] px-3 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#C94A1C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E85D2A] focus-visible:ring-offset-2 sm:min-h-[44px] sm:px-5 sm:py-2.5 sm:text-sm"
            >
              <span className="sm:hidden">Crear cuenta</span>
              <span className="hidden sm:inline">Registrar restaurante</span>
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
          <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-5 pb-12 pt-6 sm:gap-12 sm:px-6 sm:pt-8 sm:pb-20 lg:grid-cols-12 lg:pt-10 lg:pb-24">
            <div className="space-y-5 sm:space-y-6 lg:col-span-6">
              <h1 className="hero-stagger max-w-[15ch] font-display text-[clamp(2.45rem,8.5vw,3.5rem)] font-extrabold leading-[1.02] tracking-[-0.045em] text-[#18181B] sm:max-w-none sm:text-5xl sm:leading-[1.04] lg:text-[54px]">
                Atiende más rápido desde la mesa <span className="bg-gradient-to-r from-[#E85D2A] to-[#F08A4B] bg-clip-text text-transparent">hasta la cocina.</span>
              </h1>

              <p className="hero-stagger max-w-xl text-[15px] leading-7 text-[#52525B] sm:text-lg sm:leading-relaxed">
                Tus clientes escanean el código QR de su mesa y piden desde su celular sin descargar
                nada. Tus meseros aprueban la orden con un toque, cocina la prepara al instante y
                la cuenta se divide sin complicaciones.
              </p>

              <div className="hero-stagger flex flex-col gap-2.5 pt-1 min-[480px]:flex-row min-[480px]:flex-wrap min-[480px]:items-center sm:gap-3">
                <Link
                  to="/registro"
                  className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[#E85D2A] px-5 py-3 text-[15px] font-bold text-white shadow-lg shadow-[#E85D2A]/20 transition-all hover:bg-[#C94A1C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E85D2A] focus-visible:ring-offset-2 min-[480px]:w-auto sm:min-h-[50px] sm:px-6 sm:text-base"
                >
                  Registrar mi restaurante
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/login"
                  className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-[#E5E4E0] bg-white px-5 py-3 text-sm font-semibold text-[#18181B] transition-all hover:bg-[#F9F8F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E85D2A] min-[480px]:w-auto sm:min-h-[50px] sm:px-6 sm:text-base"
                >
                  Entrar al panel
                </Link>
              </div>

              <div className="hero-stagger grid grid-cols-3 gap-2 border-t border-[#E5E4E0] pt-4 sm:gap-3">
                <div className="rounded-2xl border border-[#E5E4E0] bg-white/80 p-2.5 sm:border-0 sm:bg-transparent sm:p-0">
                  <p className="font-display text-sm font-extrabold text-[#18181B] sm:text-xl">Sin apps</p>
                  <p className="mt-1 text-[11px] leading-snug text-[#52525B] sm:text-xs">Directo desde la cámara</p>
                </div>
                <div className="rounded-2xl border border-[#E5E4E0] bg-white/80 p-2.5 sm:border-0 sm:bg-transparent sm:p-0">
                  <p className="font-display text-sm font-extrabold text-[#18181B] sm:text-xl">En vivo</p>
                  <p className="mt-1 text-[11px] leading-snug text-[#52525B] sm:text-xs">Pedidos al momento</p>
                </div>
                <div className="rounded-2xl border border-[#E5E4E0] bg-white/80 p-2.5 sm:border-0 sm:bg-transparent sm:p-0">
                  <p className="font-display text-sm font-extrabold text-[#18181B] sm:text-xl">Cuenta clara</p>
                  <p className="mt-1 text-[11px] leading-snug text-[#52525B] sm:text-xs">Consumos y propinas</p>
                </div>
              </div>
            </div>

            {/* Vista real del menú móvil */}
            <div className="hero-stagger relative flex min-h-[390px] items-center justify-center lg:col-span-6 sm:min-h-[540px]">
              <div aria-hidden="true" className="hero-orbit absolute h-[78%] aspect-square rounded-full border border-dashed border-[#E85D2A]/20" />
              <div aria-hidden="true" className="absolute inset-x-[12%] top-[12%] h-[72%] rounded-full bg-[radial-gradient(circle,#FFE0D2_0%,#FFF3EE_46%,transparent_72%)] blur-2xl" />
              <img
                src={celPhone}
                alt="Vista del menú digital de Koma en un teléfono móvil"
                className="hero-phone relative z-10 h-auto max-h-[500px] w-full max-w-[360px] object-contain drop-shadow-[0_28px_35px_rgba(24,24,27,0.16)] sm:max-h-[640px] sm:max-w-[420px] lg:max-h-[720px]"
                loading="eager"
                fetchPriority="high"
              />
              <div className="absolute left-0 top-[22%] z-20 hidden items-center gap-2 rounded-2xl border border-white/80 bg-white/95 px-3.5 py-3 shadow-[0_14px_40px_rgba(24,24,27,0.12)] sm:flex">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFF3EE] text-[#E85D2A]"><QrCode className="h-5 w-5" /></span>
                <span><span className="block text-[10px] font-semibold uppercase tracking-wider text-[#71717A]">Mesa 04</span><span className="block text-xs font-bold">Pedido recibido</span></span>
              </div>
              <div className="absolute bottom-[18%] right-0 z-20 hidden items-center gap-2 rounded-2xl border border-white/80 bg-white/95 px-3.5 py-3 shadow-[0_14px_40px_rgba(24,24,27,0.12)] sm:flex">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600"><CheckCircle2 className="h-5 w-5" /></span>
                <span><span className="block text-[10px] font-semibold uppercase tracking-wider text-[#71717A]">Cocina</span><span className="block text-xs font-bold">Todo en orden</span></span>
              </div>
            </div>
          </div>
        </section>

        {/* Plan único de $799 MXN / mes */}
        <section className="mx-auto max-w-6xl px-5 pb-4 pt-10 sm:px-6 sm:pt-12">
          <div className="grid items-center gap-7 rounded-3xl border border-[#E5E4E0] bg-[#F9F8F6] p-5 sm:gap-8 sm:p-10 lg:grid-cols-12">
            <div className="lg:col-span-7 space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-[#E85D2A]">
                Precio claro y sin comisiones por pedido
              </p>
              <h2 className="font-display text-2xl font-extrabold tracking-tight text-[#18181B] sm:text-3xl">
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
              <div className="koma-card space-y-4 rounded-3xl p-5 text-center sm:p-8">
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
        <section className="mx-auto max-w-6xl space-y-7 px-5 py-10 sm:space-y-10 sm:px-6 sm:py-16">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-[#E85D2A]">
              Pensado para tu día a día
            </p>
            <h2 className="font-display text-2xl font-extrabold tracking-tight text-[#18181B] sm:text-3xl">
              Cada área de tu restaurante trabaja conectada
            </h2>
          </div>

          <div className="grid gap-3 sm:gap-5 md:grid-cols-3">
            <article className="koma-surface-card koma-card-hover space-y-3 rounded-3xl p-5 sm:p-6">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFF3EE] text-[#E85D2A]">
                <QrCode className="h-6 w-6" />
              </div>
              <h3 className="font-display text-lg font-bold">Menú digital con QR por mesa</h3>
              <p className="text-sm text-[#52525B] leading-relaxed">
                Imprime el código QR de cada mesa. Varios amigos en la misma mesa pueden ver el
                menú y pedir desde su propio teléfono.
              </p>
            </article>

            <article className="koma-surface-card koma-card-hover space-y-3 rounded-3xl p-5 sm:p-6">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFF3EE] text-[#E85D2A]">
                <Flame className="h-6 w-6" />
              </div>
              <h3 className="font-display text-lg font-bold">Salón y cocina sin gritos</h3>
              <p className="text-sm text-[#52525B] leading-relaxed">
                Tu mesero revisa y aprueba cada pedido antes de que llegue a cocina. Si un platillo
                se agota, lo ocultas del menú con un toque.
              </p>
            </article>

            <article className="koma-surface-card koma-card-hover space-y-3 rounded-3xl p-5 sm:p-6">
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

        {/* Flujo operativo: reemplaza el bloque oscuro señalado */}
        <section className="relative overflow-hidden bg-[#F9F8F6] py-14 sm:py-20">
          <div aria-hidden="true" className="pointer-events-none absolute -right-24 top-0 h-80 w-80 rounded-full bg-[#FFE3D6] blur-3xl" />
          <div className="relative mx-auto max-w-6xl px-5 sm:px-6">
            <div className="landing-reveal mx-auto mb-9 max-w-2xl text-center sm:mb-12">
              <p className="mb-3 text-xs font-bold uppercase tracking-[0.2em] text-[#C94A1C]">Un servicio que fluye</p>
              <h2 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">De la mesa a cocina, sin perder el ritmo.</h2>
              <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-[#52525B] sm:text-base">Cada pedido sigue un camino claro. Tu equipo sabe qué hacer y tus clientes saben qué esperar.</p>
            </div>

            <div className="relative grid gap-4 md:grid-cols-3 md:gap-5">
              <div aria-hidden="true" className="absolute left-[18%] right-[18%] top-10 hidden h-px bg-gradient-to-r from-[#F5C4AD] via-[#E85D2A] to-[#F5C4AD] md:block" />
              <article className="workflow-card koma-card-hover relative rounded-3xl border border-[#E5E4E0] bg-white p-5 shadow-sm sm:p-7">
                <div className="relative mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FFF3EE] text-[#E85D2A] ring-8 ring-white"><QrCode className="h-6 w-6" /></div>
                <p className="mb-2 text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#C94A1C]">01 · El cliente</p>
                <h3 className="font-display text-xl font-extrabold">Escanea y pide</h3>
                <p className="mt-2 text-sm leading-6 text-[#52525B]">Abre el menú al instante desde la cámara y agrega lo que se le antoja.</p>
              </article>
              <article className="workflow-card koma-card-hover relative rounded-3xl border border-[#E5E4E0] bg-white p-5 shadow-sm sm:p-7">
                <div className="relative mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FFF3EE] text-[#E85D2A] ring-8 ring-white"><ClipboardCheck className="h-6 w-6" /></div>
                <p className="mb-2 text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#C94A1C]">02 · El mesero</p>
                <h3 className="font-display text-xl font-extrabold">Revisa y confirma</h3>
                <p className="mt-2 text-sm leading-6 text-[#52525B]">Ve las solicitudes de cada mesa y autoriza el pedido con toda la información.</p>
              </article>
              <article className="workflow-card koma-card-hover relative rounded-3xl border border-[#E5E4E0] bg-white p-5 shadow-sm sm:p-7">
                <div className="relative mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FFF3EE] text-[#E85D2A] ring-8 ring-white"><ChefHat className="h-6 w-6" /></div>
                <p className="mb-2 text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#C94A1C]">03 · La cocina</p>
                <h3 className="font-display text-xl font-extrabold">Prepara al momento</h3>
                <p className="mt-2 text-sm leading-6 text-[#52525B]">La comanda aparece en la vista de cocina y el equipo actualiza su avance.</p>
              </article>
            </div>
            <div className="landing-reveal mt-7 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs font-semibold text-[#52525B] sm:mt-9 sm:gap-x-8">
              <span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-[#E85D2A]" />Espacio privado por restaurante</span>
              <span className="inline-flex items-center gap-2"><BarChart3 className="h-4 w-4 text-[#E85D2A]" />Ventas y cuentas más claras</span>
              <span className="inline-flex items-center gap-2"><Lock className="h-4 w-4 text-[#E85D2A]" />Accesos según cada puesto</span>
            </div>
          </div>
        </section>

        <section id="contacto" className="scroll-mt-24 border-t border-[#E5E4E0] bg-[#F9F8F6]">
          <div className="mx-auto grid max-w-6xl gap-8 px-5 py-12 sm:px-6 sm:py-16 lg:grid-cols-12 lg:gap-12">
            <div className="space-y-5 lg:col-span-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#C94A1C]">Contacto directo</p>
                <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Hablemos de tu restaurante</h2>
                <p className="mt-3 max-w-md text-sm leading-6 text-[#52525B]">
                  Escríbeme o déjame tus datos. Recibiré tu mensaje en el panel de Koma y me pondré en contacto contigo.
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
                <a href="tel:+522492791444" className="flex min-h-16 items-center gap-3 rounded-2xl border border-[#E5E4E0] bg-white p-4 transition-colors hover:border-[#E85D2A]/50">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFF3EE] text-[#E85D2A]"><Phone className="h-5 w-5" /></span>
                  <span><span className="block text-xs text-[#71717A]">Teléfono</span><span className="text-sm font-bold text-[#18181B]">+52 249 279 1444</span></span>
                </a>
                <a href="mailto:saldanaalfonso68@gmail.com" className="flex min-h-16 items-center gap-3 rounded-2xl border border-[#E5E4E0] bg-white p-4 transition-colors hover:border-[#E85D2A]/50">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFF3EE] text-[#E85D2A]"><Mail className="h-5 w-5" /></span>
                  <span className="min-w-0"><span className="block text-xs text-[#71717A]">Correo</span><span className="break-all text-sm font-bold text-[#18181B]">saldanaalfonso68@gmail.com</span></span>
                </a>
              </div>
              <p className="text-xs leading-5 text-[#71717A]">El formulario guarda la consulta para que pueda darle seguimiento. No se envía a una lista pública.</p>
            </div>

            <form onSubmit={handleContactSubmit} className="space-y-4 rounded-3xl border border-[#E5E4E0] bg-white p-5 shadow-[0_16px_40px_rgba(24,24,27,0.06)] sm:p-7 lg:col-span-7">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="contact-full-name" className="mb-1.5 block text-sm font-semibold">Nombre</label>
                  <input id="contact-full-name" required minLength={2} maxLength={120} autoComplete="name" value={contactForm.full_name} onChange={(event) => setContactForm({ ...contactForm, full_name: event.target.value })} className="min-h-12 w-full rounded-xl border border-[#E5E4E0] px-3.5 text-sm outline-none transition focus:border-[#E85D2A]" placeholder="Tu nombre" />
                </div>
                <div>
                  <label htmlFor="contact-email" className="mb-1.5 block text-sm font-semibold">Correo electrónico</label>
                  <input id="contact-email" type="email" required maxLength={255} autoComplete="email" value={contactForm.email} onChange={(event) => setContactForm({ ...contactForm, email: event.target.value })} className="min-h-12 w-full rounded-xl border border-[#E5E4E0] px-3.5 text-sm outline-none transition focus:border-[#E85D2A]" placeholder="tu@correo.com" />
                </div>
                <div>
                  <label htmlFor="contact-phone" className="mb-1.5 block text-sm font-semibold">Teléfono <span className="font-normal text-[#71717A]">(opcional)</span></label>
                  <input id="contact-phone" type="tel" maxLength={32} autoComplete="tel" value={contactForm.phone} onChange={(event) => setContactForm({ ...contactForm, phone: event.target.value })} className="min-h-12 w-full rounded-xl border border-[#E5E4E0] px-3.5 text-sm outline-none transition focus:border-[#E85D2A]" placeholder="+52…" />
                </div>
                <div>
                  <label htmlFor="contact-restaurant" className="mb-1.5 block text-sm font-semibold">Restaurante <span className="font-normal text-[#71717A]">(opcional)</span></label>
                  <input id="contact-restaurant" maxLength={180} value={contactForm.restaurant_name} onChange={(event) => setContactForm({ ...contactForm, restaurant_name: event.target.value })} className="min-h-12 w-full rounded-xl border border-[#E5E4E0] px-3.5 text-sm outline-none transition focus:border-[#E85D2A]" placeholder="Nombre del negocio" />
                </div>
              </div>
              <div>
                <label htmlFor="contact-message" className="mb-1.5 block text-sm font-semibold">¿En qué te puedo ayudar?</label>
                <textarea id="contact-message" required minLength={10} maxLength={2000} rows={5} value={contactForm.message} onChange={(event) => setContactForm({ ...contactForm, message: event.target.value })} className="w-full resize-y rounded-xl border border-[#E5E4E0] px-3.5 py-3 text-sm outline-none transition focus:border-[#E85D2A]" placeholder="Cuéntame qué necesitas saber de Koma…" />
              </div>
              <div className="absolute -left-[10000px] top-auto h-px w-px overflow-hidden" aria-hidden="true">
                <label htmlFor="contact-website">Deja este campo vacío</label>
                <input id="contact-website" tabIndex={-1} autoComplete="off" value={contactForm.website} onChange={(event) => setContactForm({ ...contactForm, website: event.target.value })} />
              </div>
              <label className="flex items-start gap-2.5 text-xs leading-5 text-[#52525B]">
                <input type="checkbox" required checked={contactForm.consent_to_contact} onChange={(event) => setContactForm({ ...contactForm, consent_to_contact: event.target.checked })} className="mt-1 h-4 w-4 shrink-0 accent-[#E85D2A]" />
                Acepto que Koma use estos datos para responder mi consulta.
              </label>
              {contactError && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{contactError}</p>}
              {contactSent && <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-700">Gracias. Recibimos tu mensaje y te contactaremos pronto.</p>}
              <button type="submit" disabled={contactSending} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#E85D2A] px-5 text-sm font-bold text-white transition hover:bg-[#C94A1C] disabled:cursor-wait disabled:opacity-60 sm:w-auto">
                <Send className="h-4 w-4" /> {contactSending ? 'Enviando…' : 'Enviar mensaje'}
              </button>
            </form>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#E5E4E0] bg-[#F9F8F6]">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-4 px-5 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <KomaLogo variant="principal" className="h-10 w-auto object-contain sm:h-11" />
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-semibold text-[#52525B] sm:gap-6">
            <a href="#contacto" className="hover:text-[#E85D2A]">Contacto</a>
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
