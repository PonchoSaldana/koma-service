import { FormEvent, useCallback, useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Plus,
  RefreshCw,
  Ban,
  Download,
  Trash2,
  TrendingUp,
  Users,
  Settings,
  UtensilsCrossed,
  QrCode,
  ImagePlus,
  X,
} from 'lucide-react';
import { StaffShell } from '../components/StaffShell';
import { ActionModal } from '../components/ActionModal';
import { PasswordInput, isStrongPassword } from '../components/PasswordInput';
import { apiRequest, ApiError, sanitizeUrl } from '../lib/api';
import { formatCurrency } from '../lib/format';

interface Category {
  id: string;
  name: string;
}

interface Product {
  id: string;
  category_id: string | null;
  name: string;
  price: number;
  is_available: boolean;
  image_url: string | null;
}

interface TableRow {
  id: string;
  name: string;
  code: string;
  capacity: number;
  status: string;
}

interface QrRow {
  id: string;
  token: string;
  active: boolean;
}

interface WorkerRow {
  membership_id: string;
  email: string;
  username: string | null;
  full_name: string;
  role: string;
  is_active: boolean;
}

interface FinancialReport {
  registered_sales: number;
  taxes: number;
  collections: number;
  tips_collected: number;
  refunds: number;
  net_collections: number;
  cost_analysis: {
    total_cost: number;
    has_sufficient_cost_data: boolean;
    estimated_profit: number | null;
    note: string;
  };
}

interface AuditEntry {
  id: string;
  action: string;
  entity_type: string;
  created_at: string;
}

type AdminTab = 'menu' | 'tables' | 'workers' | 'reports' | 'settings';

export function AdminPage() {
  const [tab, setTab] = useState<AdminTab>('menu');
  const [feedback, setFeedback] = useState<string | null>(null);

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [tables, setTables] = useState<TableRow[]>([]);
  const [selectedQr, setSelectedQr] = useState<{ table: TableRow; qr: QrRow | null } | null>(null);
  const [workers, setWorkers] = useState<WorkerRow[]>([]);
  const [report, setReport] = useState<FinancialReport | null>(null);
  const [logs, setLogs] = useState<AuditEntry[]>([]);

  // Form states
  const [catName, setCatName] = useState('');
  const [prodName, setProdName] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodCatId, setProdCatId] = useState('');
  const [prodImageUrl, setProdImageUrl] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);

  const [costModalProduct, setCostModalProduct] = useState<Product | null>(null);
  const [deleteTableTarget, setDeleteTableTarget] = useState<TableRow | null>(null);

  const [tableName, setTableName] = useState('');
  const [tableCode, setTableCode] = useState('');
  const [tableCap, setTableCap] = useState('4');

  const [workerName, setWorkerName] = useState('');
  const [workerUsername, setWorkerUsername] = useState('');
  const [workerPass, setWorkerPass] = useState('');
  const [workerRole, setWorkerRole] = useState<'waiter' | 'kitchen'>('waiter');

  const [taxIncluded, setTaxIncluded] = useState(true);
  const [taxRate, setTaxRate] = useState('0.16');
  const [receiptFooter, setReceiptFooter] = useState('');

  const notify = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 4000);
  };

  const loadMenu = useCallback(async () => {
    const [cRes, pRes] = await Promise.all([
      apiRequest<{ categories: Category[] }>('/api/admin/categories'),
      apiRequest<{ products: Product[] }>('/api/admin/products'),
    ]);
    setCategories(cRes.categories);
    setProducts(pRes.products);
  }, []);

  const loadTables = useCallback(async () => {
    const tRes = await apiRequest<{ tables: TableRow[] }>('/api/staff/tables');
    setTables(tRes.tables);
  }, []);

  const loadWorkers = useCallback(async () => {
    const wRes = await apiRequest<{ workers: WorkerRow[] }>('/api/admin/workers');
    setWorkers(wRes.workers);
  }, []);

  const loadReports = useCallback(async () => {
    const [rRes, aRes] = await Promise.all([
      apiRequest<{ report: FinancialReport }>('/api/admin/reports/financial'),
      apiRequest<{ logs: AuditEntry[] }>('/api/admin/audit-logs?limit=25'),
    ]);
    setReport(rRes.report);
    setLogs(aRes.logs);
  }, []);

  const loadSettings = useCallback(async () => {
    const sRes = await apiRequest<{
      settings: { tax_included_in_prices: boolean; default_tax_rate: number; receipt_footer: string | null };
    }>('/api/admin/settings');
    setTaxIncluded(sRes.settings.tax_included_in_prices);
    setTaxRate(String(sRes.settings.default_tax_rate));
    setReceiptFooter(sRes.settings.receipt_footer || '');
  }, []);

  useEffect(() => {
    if (tab === 'menu') void loadMenu();
    if (tab === 'tables') void loadTables();
    if (tab === 'workers') void loadWorkers();
    if (tab === 'reports') void loadReports();
    if (tab === 'settings') void loadSettings();
  }, [tab, loadMenu, loadTables, loadWorkers, loadReports, loadSettings]);

  const handleCreateCategory = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/categories', {
        method: 'POST',
        body: JSON.stringify({ name: catName }),
      });
      setCatName('');
      await loadMenu();
      notify('Categoría creada.');
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Error al crear categoría.');
    }
  };

  const handleUploadProductImage = async (file: File | undefined) => {
    if (!file) return;
    setUploadingImage(true);
    try {
      const form = new FormData();
      form.append('image', file);
      const res = await fetch('/api/admin/uploads/product-image', {
        method: 'POST',
        body: form,
        credentials: 'include',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.image_url) {
        throw new Error(data?.message || 'No se pudo subir la imagen');
      }
      setProdImageUrl(data.image_url);
      notify('Imagen cargada.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error subiendo imagen.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleCreateProduct = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/products', {
        method: 'POST',
        body: JSON.stringify({
          name: prodName,
          price: parseFloat(prodPrice),
          category_id: prodCatId || null,
          image_url: prodImageUrl || null,
        }),
      });
      setProdName('');
      setProdPrice('');
      setProdImageUrl(null);
      await loadMenu();
      notify('Producto agregado al menú.');
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Error al crear producto.');
    }
  };

  const handleToggleProduct = async (p: Product) => {
    await apiRequest(`/api/admin/products/${p.id}/availability`, {
      method: 'PATCH',
      body: JSON.stringify({ is_available: !p.is_available }),
    });
    await loadMenu();
  };

  const confirmSetCost = async (raw?: string) => {
    if (!costModalProduct || !raw) return;
    const costAmount = parseFloat(raw);
    if (!Number.isFinite(costAmount) || costAmount < 0) return;
    try {
      await apiRequest(`/api/admin/products/${costModalProduct.id}/cost`, {
        method: 'POST',
        body: JSON.stringify({ cost_amount: costAmount, source: 'ajuste_manual' }),
      });
      notify(`Costo actualizado para ${costModalProduct.name}.`);
      setCostModalProduct(null);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'No se pudo guardar el costo.');
    }
  };

  const handleCreateTable = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ table: TableRow; qr: QrRow }>('/api/admin/tables', {
        method: 'POST',
        body: JSON.stringify({
          name: tableName,
          code: tableCode,
          capacity: parseInt(tableCap, 10) || 4,
        }),
      });
      setTableName('');
      setTableCode('');
      await loadTables();
      setSelectedQr({ table: res.table, qr: res.qr });
      notify('Mesa y QR creados.');
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Error al crear mesa.');
    }
  };

  const handleViewQr = async (table: TableRow) => {
    const res = await apiRequest<{ qr: QrRow | null }>(`/api/admin/tables/${table.id}/qr`);
    setSelectedQr({ table, qr: res.qr });
  };

  const confirmDeleteTable = async () => {
    if (!deleteTableTarget) return;
    const table = deleteTableTarget;
    try {
      await apiRequest(`/api/admin/tables/${table.id}`, { method: 'DELETE' });
      if (selectedQr?.table.id === table.id) {
        setSelectedQr(null);
      }
      setDeleteTableTarget(null);
      await loadTables();
      notify(`Mesa "${table.name}" eliminada.`);
    } catch (err) {
      setDeleteTableTarget(null);
      notify(err instanceof ApiError ? err.message : 'No se pudo eliminar la mesa.');
    }
  };

  const handleRegenerateQr = async () => {
    if (!selectedQr) return;
    const res = await apiRequest<{ qr: QrRow }>(
      `/api/admin/tables/${selectedQr.table.id}/qr/regenerate`,
      { method: 'POST' }
    );
    setSelectedQr({ table: selectedQr.table, qr: res.qr });
    notify('QR regenerado. El anterior quedó invalidado.');
  };

  const handleRevokeQr = async () => {
    if (!selectedQr?.qr) return;
    await apiRequest(`/api/admin/qr/${selectedQr.qr.id}/revoke`, { method: 'POST' });
    setSelectedQr({ table: selectedQr.table, qr: null });
    notify('QR revocado.');
  };

  const handleDownloadQrSvg = () => {
    if (!selectedQr) return;
    const svgEl = document.getElementById('koma-qr-svg');
    if (!svgEl) return;
    const serializer = new XMLSerializer();
    const blob = new Blob([serializer.serializeToString(svgEl)], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `qr-${selectedQr.table.code}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleInviteWorker = async (e: FormEvent) => {
    e.preventDefault();
    if (!isStrongPassword(workerPass)) {
      notify('La contraseña debe cumplir todos los requisitos de seguridad.');
      return;
    }
    try {
      await apiRequest('/api/admin/workers', {
        method: 'POST',
        body: JSON.stringify({
          full_name: workerName,
          username: workerUsername,
          password: workerPass,
          role: workerRole,
        }),
      });
      setWorkerName('');
      setWorkerUsername('');
      setWorkerPass('');
      await loadWorkers();
      notify('Empleado creado. Ya puede entrar con su usuario y contraseña.');
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Error al invitar trabajador.');
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          tax_included_in_prices: taxIncluded,
          default_tax_rate: parseFloat(taxRate),
          receipt_footer: receiptFooter || null,
        }),
      });
      notify('Configuración guardada.');
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'No se pudo guardar.');
    }
  };

  const tabs: Array<{ id: AdminTab; label: string; icon: typeof UtensilsCrossed }> = [
    { id: 'menu', label: 'Menú y costos', icon: UtensilsCrossed },
    { id: 'tables', label: 'Mesas y QR', icon: QrCode },
    { id: 'workers', label: 'Equipo', icon: Users },
    { id: 'reports', label: 'Reportes y auditoría', icon: TrendingUp },
    { id: 'settings', label: 'Configuración', icon: Settings },
  ];

  return (
    <StaffShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-2xl font-bold">Administración del restaurante</h1>
          {feedback && (
            <div className="rounded-xl bg-[#1C1D1F] text-white px-4 py-2 text-xs font-semibold">
              {feedback}
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {tabs.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`min-h-[42px] inline-flex items-center gap-2 rounded-2xl px-4 text-xs font-semibold cursor-pointer transition-colors ${
                  tab === t.id
                    ? 'bg-[#E85D2A] text-white'
                    : 'bg-white border border-[#E5E3DF] text-[#5A5D62] hover:text-[#1C1D1F]'
                }`}
              >
                <Icon className="h-4 w-4" />
                {t.label}
              </button>
            );
          })}
        </div>

        {tab === 'menu' && (
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-5">
              <form onSubmit={handleCreateCategory} className="koma-card rounded-3xl p-5 space-y-3">
                <h2 className="font-display text-base font-bold">Nueva categoría</h2>
                <input
                  required
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="Ej. Entradas, Bebidas"
                  className="w-full min-h-[42px] rounded-xl border border-[#E5E3DF] px-3 text-sm"
                />
                <button
                  type="submit"
                  className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1C1D1F] text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus className="h-4 w-4" /> Crear categoría
                </button>
              </form>

              <form onSubmit={handleCreateProduct} className="koma-card rounded-3xl p-5 space-y-3">
                <h2 className="font-display text-base font-bold">Nuevo producto</h2>
                <input
                  required
                  value={prodName}
                  onChange={(e) => setProdName(e.target.value)}
                  placeholder="Nombre del platillo"
                  className="w-full min-h-[42px] rounded-xl border border-[#E5E3DF] px-3 text-sm"
                />
                <input
                  required
                  type="number"
                  step="0.01"
                  value={prodPrice}
                  onChange={(e) => setProdPrice(e.target.value)}
                  placeholder="Precio (con IVA)"
                  className="w-full min-h-[42px] rounded-xl border border-[#E5E3DF] px-3 text-sm"
                />
                <select
                  value={prodCatId}
                  onChange={(e) => setProdCatId(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-[#E5E4E0] px-3 text-sm"
                >
                  <option value="">Sin categoría</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>

                <div className="space-y-2">
                  <label className="block text-xs font-medium text-[#52525B]">
                    Imagen del platillo <span className="font-normal">(opcional)</span>
                  </label>
                  {prodImageUrl ? (
                    <div className="flex items-center gap-3 rounded-xl border border-[#E5E4E0] bg-[#F9F8F6] p-2">
                      <img
                        src={sanitizeUrl(prodImageUrl) || ''}
                        alt="Vista previa"
                        className="h-12 w-12 rounded-lg object-cover"
                      />
                      <span className="text-xs text-[#16A34A] font-medium flex-1">Imagen lista</span>
                      <button
                        type="button"
                        aria-label="Quitar imagen"
                        onClick={() => setProdImageUrl(null)}
                        className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-[#52525B] hover:bg-white cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <label className="min-h-[42px] w-full inline-flex items-center justify-center gap-2 rounded-xl border border-dashed border-[#E5E4E0] bg-[#F9F8F6] px-3 text-xs font-semibold text-[#52525B] hover:border-[#E85D2A] hover:text-[#18181B] cursor-pointer">
                      <ImagePlus className="h-4 w-4 text-[#E85D2A]" />
                      <span>{uploadingImage ? 'Subiendo...' : 'Cargar imagen (JPG, PNG, WebP)'}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={uploadingImage}
                        onChange={(e) => void handleUploadProductImage(e.target.files?.[0])}
                        className="sr-only"
                      />
                    </label>
                  )}
                </div>

                <button
                  type="submit"
                  className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#E85D2A] hover:bg-[#C94A1C] text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus className="h-4 w-4" /> Agregar producto
                </button>
              </form>
            </div>

            <div className="lg:col-span-2 koma-card rounded-3xl p-5 space-y-3">
              <h2 className="font-display text-base font-bold">Catálogo ({products.length})</h2>
              <div className="divide-y divide-[#E5E4E0]">
                {products.map((p) => {
                  const thumb = sanitizeUrl(p.image_url);
                  return (
                  <div key={p.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      {thumb && (
                        <img
                          src={thumb}
                          alt={p.name}
                          className="h-11 w-11 rounded-xl object-cover border border-[#E5E4E0]"
                        />
                      )}
                      <div>
                        <p className="font-semibold text-sm">{p.name}</p>
                        <p className="text-xs text-[#52525B]">{formatCurrency(p.price)}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setCostModalProduct(p)}
                        className="min-h-[36px] rounded-xl border border-[#E5E4E0] px-3 text-xs font-semibold cursor-pointer"
                      >
                        Capturar costo
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleProduct(p)}
                        className={`min-h-[36px] rounded-xl px-3 text-xs font-semibold cursor-pointer ${
                          p.is_available
                            ? 'bg-[#16A34A]/10 text-[#16A34A]'
                            : 'bg-[#DC2626]/10 text-[#DC2626]'
                        }`}
                      >
                        {p.is_available ? 'Disponible' : 'Agotado'}
                      </button>
                    </div>
                  </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {tab === 'tables' && (
          <div className="grid gap-6 lg:grid-cols-3">
            <form onSubmit={handleCreateTable} className="koma-card rounded-3xl p-5 space-y-3 h-fit">
              <h2 className="font-display text-base font-bold">Nueva mesa y QR</h2>
              <div>
                <label htmlFor="tableName" className="block text-xs font-medium text-[#52525B] mb-1">
                  Nombre de la mesa
                </label>
                <input
                  id="tableName"
                  required
                  value={tableName}
                  onChange={(e) => setTableName(e.target.value)}
                  placeholder="Ej. Mesa 5"
                  className="w-full min-h-[42px] rounded-xl border border-[#E5E4E0] px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="tableCode" className="block text-xs font-medium text-[#52525B] mb-1">
                  Código interno
                </label>
                <input
                  id="tableCode"
                  required
                  value={tableCode}
                  onChange={(e) => setTableCode(e.target.value)}
                  placeholder="Ej. M-05"
                  className="w-full min-h-[42px] rounded-xl border border-[#E5E4E0] px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="tableCap" className="block text-xs font-medium text-[#52525B] mb-1">
                  Número de personas (capacidad)
                </label>
                <input
                  id="tableCap"
                  type="number"
                  min={1}
                  value={tableCap}
                  onChange={(e) => setTableCap(e.target.value)}
                  placeholder="Ej. 4"
                  className="w-full min-h-[42px] rounded-xl border border-[#E5E4E0] px-3 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full min-h-[42px] rounded-xl bg-[#E85D2A] hover:bg-[#C94A1C] text-white text-xs font-semibold cursor-pointer"
              >
                Crear mesa
              </button>
            </form>

            <div className="lg:col-span-2 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                {tables.map((t) => (
                  <div key={t.id} className="koma-card rounded-2xl p-4 flex items-center justify-between">
                    <div>
                      <p className="font-bold text-sm">{t.name}</p>
                      <p className="text-xs text-[#5A5D62]">
                        {t.code} · {t.capacity} personas
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleViewQr(t)}
                        className="min-h-[38px] rounded-xl bg-[#18181B] text-white px-3 text-xs font-semibold cursor-pointer"
                      >
                        Ver QR
                      </button>
                      <button
                        type="button"
                        aria-label={`Borrar ${t.name}`}
                        onClick={() => setDeleteTableTarget(t)}
                        className="min-h-[38px] inline-flex items-center justify-center rounded-xl border border-[#DC2626]/30 text-[#DC2626] hover:bg-[#DC2626]/10 px-2.5 text-xs font-semibold cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {selectedQr && (
                <div className="koma-card rounded-3xl p-6 flex flex-col sm:flex-row items-center gap-6">
                  {selectedQr.qr ? (
                    <div className="rounded-2xl bg-white p-4 border border-[#E5E3DF]">
                      <QRCodeSVG
                        id="koma-qr-svg"
                        value={`${window.location.origin}/m/${selectedQr.qr.token}`}
                        size={160}
                      />
                    </div>
                  ) : (
                    <div className="h-40 w-40 rounded-2xl bg-[#F3F2F0] flex items-center justify-center text-xs text-[#5A5D62] text-center p-4">
                      Sin QR activo
                    </div>
                  )}

                  <div className="space-y-3 flex-1">
                    <h3 className="font-display text-lg font-bold">{selectedQr.table.name}</h3>
                    {selectedQr.qr && (
                      <p className="text-xs text-[#5A5D62] break-all">
                        URL: {`${window.location.origin}/m/${selectedQr.qr.token}`}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      {selectedQr.qr && (
                        <button
                          type="button"
                          onClick={handleDownloadQrSvg}
                          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[#1C1D1F] text-white px-3.5 text-xs font-semibold cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" /> Descargar SVG
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleRegenerateQr}
                        className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[#E85D2A] text-white px-3.5 text-xs font-semibold cursor-pointer"
                      >
                        <RefreshCw className="h-3.5 w-3.5" /> Regenerar QR
                      </button>
                      {selectedQr.qr && (
                        <button
                          type="button"
                          onClick={handleRevokeQr}
                          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-red-200 text-red-700 px-3.5 text-xs font-semibold cursor-pointer"
                        >
                          <Ban className="h-3.5 w-3.5" /> Revocar
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'workers' && (
          <div className="grid gap-6 lg:grid-cols-3">
            <form onSubmit={handleInviteWorker} className="koma-card rounded-3xl p-5 space-y-3 h-fit">
              <h2 className="font-display text-base font-bold">Crear perfil de empleado</h2>
              <p className="text-xs text-[#52525B]">
                Dale un usuario y contraseña para que entre directo a su vista (mesero o cocina).
              </p>
              <div>
                <label htmlFor="workerName" className="block text-xs font-medium text-[#52525B] mb-1">
                  Nombre completo
                </label>
                <input
                  id="workerName"
                  required
                  value={workerName}
                  onChange={(e) => setWorkerName(e.target.value)}
                  placeholder="Ej. Carlos Ruiz"
                  className="w-full min-h-[42px] rounded-xl border border-[#E5E4E0] px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="workerUsername" className="block text-xs font-medium text-[#52525B] mb-1">
                  Usuario de acceso
                </label>
                <input
                  id="workerUsername"
                  required
                  minLength={3}
                  pattern="[a-zA-Z0-9_.\-]{3,32}"
                  value={workerUsername}
                  onChange={(e) => setWorkerUsername(e.target.value)}
                  placeholder="ej. carlos_mesero"
                  className="w-full min-h-[42px] rounded-xl border border-[#E5E4E0] px-3 text-sm"
                />
              </div>
              <PasswordInput
                id="workerPass"
                label="Contraseña"
                value={workerPass}
                onChange={setWorkerPass}
                placeholder="Contraseña segura"
                showStrengthChecklist
                compact
              />
              <div>
                <label htmlFor="workerRole" className="block text-xs font-medium text-[#52525B] mb-1">
                  Puesto
                </label>
                <select
                  id="workerRole"
                  value={workerRole}
                  onChange={(e) => setWorkerRole(e.target.value as 'waiter' | 'kitchen')}
                  className="w-full min-h-[42px] rounded-xl border border-[#E5E4E0] px-3 text-sm"
                >
                  <option value="waiter">Mesero</option>
                  <option value="kitchen">Cocina</option>
                </select>
              </div>
              <button
                type="submit"
                className="w-full min-h-[42px] rounded-xl bg-[#E85D2A] hover:bg-[#C94A1C] text-white text-xs font-semibold cursor-pointer"
              >
                Crear empleado
              </button>
            </form>

            <div className="lg:col-span-2 koma-card rounded-3xl p-5 space-y-3">
              <h2 className="font-display text-base font-bold">Personal ({workers.length})</h2>
              <div className="divide-y divide-[#E5E4E0]">
                {workers.map((w) => (
                  <div key={w.membership_id} className="py-3 flex items-center justify-between">
                    <div>
                      <p className="text-sm font-semibold">{w.full_name}</p>
                      <p className="text-xs text-[#52525B]">
                        {w.username ? `Usuario: ${w.username}` : w.email} · {w.role}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                        w.is_active ? 'bg-[#16A34A]/10 text-[#16A34A]' : 'bg-[#DC2626]/10 text-[#DC2626]'
                      }`}
                    >
                      {w.is_active ? 'Activo' : 'Inactivo'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'reports' && report && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="koma-card rounded-2xl p-4">
                <p className="text-xs text-[#5A5D62]">Ventas registradas</p>
                <p className="font-display text-xl font-bold mt-1">
                  {formatCurrency(report.registered_sales)}
                </p>
              </div>
              <div className="koma-surface-card rounded-2xl p-4">
                <p className="text-xs text-[#52525B]">Cobros efectivos</p>
                <p className="font-display text-xl font-bold mt-1 text-[#16A34A]">
                  {formatCurrency(report.collections)}
                </p>
              </div>
              <div className="koma-card rounded-2xl p-4">
                <p className="text-xs text-[#5A5D62]">Propinas (separadas)</p>
                <p className="font-display text-xl font-bold mt-1">
                  {formatCurrency(report.tips_collected)}
                </p>
              </div>
              <div className="koma-card rounded-2xl p-4">
                <p className="text-xs text-[#5A5D62]">Utilidad estimada</p>
                <p className="font-display text-xl font-bold mt-1 text-[#E85D2A]">
                  {report.cost_analysis.has_sufficient_cost_data &&
                  report.cost_analysis.estimated_profit !== null
                    ? formatCurrency(report.cost_analysis.estimated_profit)
                    : 'Sin costos suficientes'}
                </p>
                <p className="text-[11px] text-[#5A5D62] mt-1">{report.cost_analysis.note}</p>
              </div>
            </div>

            <div className="koma-card rounded-3xl p-5 space-y-3">
              <h2 className="font-display text-base font-bold">Bitácora de auditoría reciente</h2>
              <div className="divide-y divide-[#E5E3DF] text-xs">
                {logs.map((l) => (
                  <div key={l.id} className="py-2.5 flex justify-between">
                    <span className="font-semibold">{l.action}</span>
                    <span className="text-[#5A5D62]">
                      {l.entity_type} · {new Date(l.created_at).toLocaleString('es-MX')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'settings' && (
          <form onSubmit={handleSaveSettings} className="koma-card max-w-lg rounded-3xl p-6 space-y-4">
            <h2 className="font-display text-lg font-bold">Configuración de impuestos y recibos</h2>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={taxIncluded}
                onChange={(e) => setTaxIncluded(e.target.checked)}
                className="h-4 w-4 accent-[#E85D2A]"
              />
              Precios incluyen impuestos por defecto
            </label>
            <div>
              <label className="block text-xs font-medium mb-1">Tasa de impuesto (ej. 0.16)</label>
              <input
                type="number"
                step="0.01"
                value={taxRate}
                onChange={(e) => setTaxRate(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#E5E3DF] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Pie de comprobante</label>
              <input
                value={receiptFooter}
                onChange={(e) => setReceiptFooter(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#E5E3DF] px-3 text-sm"
              />
            </div>
            <button
              type="submit"
              className="min-h-[44px] rounded-2xl bg-[#E85D2A] text-white px-5 text-sm font-semibold cursor-pointer"
            >
              Guardar cambios
            </button>
          </form>
        )}
      </div>
      <ActionModal
        open={Boolean(deleteTableTarget)}
        title="Borrar mesa"
        description={`¿Seguro que deseas borrar la mesa "${deleteTableTarget?.name || ''}"? Su código QR dejará de funcionar.`}
        confirmLabel="Sí, borrar mesa"
        tone="danger"
        onConfirm={confirmDeleteTable}
        onCancel={() => setDeleteTableTarget(null)}
      />

      <ActionModal
        open={Boolean(costModalProduct)}
        title="Capturar costo unitario"
        description={`Ingresa el costo de preparación de "${costModalProduct?.name || ''}" para calcular la utilidad estimada en reportes.`}
        confirmLabel="Guardar costo"
        inputLabel="Costo unitario (MXN)"
        inputPlaceholder="Ej. 35.00"
        inputType="number"
        inputRequired
        onConfirm={confirmSetCost}
        onCancel={() => setCostModalProduct(null)}
      />
    </StaffShell>
  );
}
