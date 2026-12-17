import { ReactNode } from 'react';

export function ShimmerBlock({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`koma-skeleton ${className}`} />;
}

export function ClientMenuSkeleton() {
  return (
    <div role="status" aria-label="Cargando menú" aria-busy="true" className="min-h-screen bg-[#FAF9F7] pb-10">
      <span className="sr-only">Cargando menú y productos…</span>
      <header className="border-b border-[#E5E4E0] bg-white px-4 py-4">
        <div className="mx-auto flex max-w-5xl items-center gap-3">
          <ShimmerBlock className="h-12 w-12 shrink-0 rounded-2xl" />
          <div className="flex-1 space-y-2">
            <ShimmerBlock className="h-4 w-28 rounded-md" />
            <ShimmerBlock className="h-3 w-36 rounded-md" />
          </div>
        </div>
        <div className="mx-auto mt-4 grid max-w-5xl grid-cols-3 gap-2 rounded-2xl border border-[#E5E4E0] bg-[#F3F2F0] p-1">
          {Array.from({ length: 3 }, (_, index) => <ShimmerBlock key={index} className="h-11 rounded-xl" />)}
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6">
        <ShimmerBlock className="h-12 rounded-2xl" />
        <div className="flex gap-2 overflow-hidden">
          {Array.from({ length: 5 }, (_, index) => <ShimmerBlock key={index} className="h-10 w-24 shrink-0 rounded-full" />)}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="flex items-center gap-4 rounded-3xl border border-[#E5E4E0] bg-white p-4">
              <ShimmerBlock className="h-20 w-20 shrink-0 rounded-2xl" />
              <div className="flex-1 space-y-3">
                <ShimmerBlock className="h-4 w-4/5 rounded-md" />
                <ShimmerBlock className="h-4 w-2/5 rounded-md" />
              </div>
              <ShimmerBlock className="h-11 w-11 shrink-0 rounded-xl" />
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}

export function StaffScreenSkeleton({ title = 'Cargando operación' }: { title?: string }) {
  return (
    <div role="status" aria-label={title} aria-busy="true" className="space-y-6 py-2">
      <span className="sr-only">{title}…</span>
      <div className="space-y-2">
        <ShimmerBlock className="h-7 w-56 rounded-lg" />
        <ShimmerBlock className="h-4 w-72 max-w-full rounded-md" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => (
          <div key={index} className="space-y-4 rounded-3xl border border-[#E5E4E0] bg-white p-5">
            <div className="flex items-center justify-between">
              <ShimmerBlock className="h-5 w-28 rounded-md" />
              <ShimmerBlock className="h-6 w-20 rounded-full" />
            </div>
            <ShimmerBlock className="h-24 w-full rounded-2xl" />
            <ShimmerBlock className="h-10 w-full rounded-xl" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function AdminScreenSkeleton({ children }: { children?: ReactNode }) {
  return (
    <div role="status" aria-label="Cargando administración" aria-busy="true" className="space-y-6">
      <span className="sr-only">Cargando datos de administración…</span>
      <div className="flex gap-2 overflow-hidden">
        {Array.from({ length: 4 }, (_, index) => <ShimmerBlock key={index} className="h-11 w-28 shrink-0 rounded-2xl" />)}
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 rounded-3xl border border-[#E5E4E0] bg-white p-5">
          <ShimmerBlock className="h-5 w-40 rounded-md" />
          <ShimmerBlock className="h-10 w-full rounded-xl" />
          <ShimmerBlock className="h-10 w-full rounded-xl" />
          <ShimmerBlock className="h-36 w-full rounded-2xl" />
        </div>
        <div className="space-y-3 lg:col-span-2">
          {Array.from({ length: 3 }, (_, index) => (
            <div key={index} className="flex items-center gap-4 rounded-3xl border border-[#E5E4E0] bg-white p-4">
              <ShimmerBlock className="h-16 w-16 shrink-0 rounded-2xl" />
              <div className="flex-1 space-y-2">
                <ShimmerBlock className="h-4 w-2/3 rounded-md" />
                <ShimmerBlock className="h-3 w-1/2 rounded-md" />
              </div>
              <ShimmerBlock className="h-10 w-10 rounded-xl" />
            </div>
          ))}
        </div>
      </div>
      {children}
    </div>
  );
}
