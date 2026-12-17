import { FormEvent, useCallback, useEffect, useState } from 'react';
import { jsPDF } from 'jspdf';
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
  Pencil,
} from 'lucide-react';
import { StaffShell } from '../components/StaffShell';
import { ActionModal } from '../components/ActionModal';
import { AdminScreenSkeleton } from '../components/Skeleton';
import { PasswordInput, isStrongPassword } from '../components/PasswordInput';
import { apiRequest, ApiError, sanitizeUrl } from '../lib/api';
import { formatCurrency, ORDER_STATUS_LABEL } from '../lib/format';

interface Category {
  id: string;
  name: string;
  is_active?: boolean;
}

interface Product {
  id: string;
  category_id: string | null;
  name: string;
  description: string | null;
  price: number;
  tax_rate: number;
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

interface SalesRecord {
  order_id: string;
  folio: string;
  table_name: string;
  order_status: string;
  subtotal: number;
  tax_total: number;
  total_amount: number;
  created_at: string;
}

interface FinancialReport {
  registered_sales: number;
  taxes: number;
  collections: number;
  tips_collected: number;
  refunds: number;
  net_collections: number;
  sales_records: SalesRecord[];
  cost_analysis: {
    total_cost: number;
    has_sufficient_cost_data: boolean;
    estimated_profit: number | null;
    note: string;
  };
}

type AdminTab = 'menu' | 'tables' | 'workers' | 'reports' | 'settings';

export function AdminPage() {
  const [tab, setTab] = useState<AdminTab>('menu');
  const [loadingTab, setLoadingTab] = useState<AdminTab | null>('menu');
  const [feedback, setFeedback] = useState<string | null>(null);

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [tables, setTables] = useState<TableRow[]>([]);
  const [selectedQr, setSelectedQr] = useState<{ table: TableRow; qr: QrRow | null } | null>(null);
  const [workers, setWorkers] = useState<WorkerRow[]>([]);
  const [report, setReport] = useState<FinancialReport | null>(null);
  const [reportFrom, setReportFrom] = useState('');
  const [reportTo, setReportTo] = useState('');

  // Form states
  const [catName, setCatName] = useState('');
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [deleteCategoryTarget, setDeleteCategoryTarget] = useState<Category | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodDescription, setProdDescription] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodTaxRate, setProdTaxRate] = useState('');
  const [prodCatId, setProdCatId] = useState('');
  const [prodImageUrl, setProdImageUrl] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);

  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [deleteProductTarget, setDeleteProductTarget] = useState<Product | null>(null);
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
  const [taxRate, setTaxRate] = useState('0');
  const [receiptFooter, setReceiptFooter] = useState('');
  const [restaurantLogoUrl, setRestaurantLogoUrl] = useState<string | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [applyTaxRateConfirm, setApplyTaxRateConfirm] = useState(false);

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
    const params = new URLSearchParams();
    if (reportFrom) params.set('from', `${reportFrom}T00:00:00.000Z`);
    if (reportTo) params.set('to', `${reportTo}T23:59:59.999Z`);
    const qs = params.toString();
    const rRes = await apiRequest<{ report: FinancialReport }>(
      `/api/admin/reports/financial${qs ? `?${qs}` : ''}`
    );
    setReport(rRes.report);
  }, [reportFrom, reportTo]);

  const handleExportReportCsv = () => {
    if (!report) return;
    const header = ['Folio', 'Mesa', 'Estado', 'Subtotal', 'Impuestos', 'Total', 'Fecha'];
    const rows = report.sales_records.map((s) => [
      s.folio,
      s.table_name,
      ORDER_STATUS_LABEL[s.order_status] || s.order_status,
      String(s.subtotal),
      String(s.tax_total),
      String(s.total_amount),
      new Date(s.created_at).toLocaleString('es-MX'),
    ]);
    const csv = [header, ...rows]
      .map((line) => line.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `reporte-ventas-koma-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportReportPdf = () => {
    if (!report) return;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    let y = 48;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text('Reporte de ventas — Koma', 45, y);
    y += 18;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(`Generado: ${new Date().toLocaleString('es-MX')}`, 45, y);
    y += 22;

    doc.text(`Ventas registradas: ${formatCurrency(report.registered_sales)}`, 45, y);
    doc.text(`Cobros efectivos: ${formatCurrency(report.collections)}`, 240, y);
    doc.text(`Propinas: ${formatCurrency(report.tips_collected)}`, 420, y);
    y += 24;

    doc.setFont('helvetica', 'bold');
    doc.text('Folio', 45, y);
    doc.text('Mesa', 165, y);
    doc.text('Estado', 280, y);
    doc.text('Total', 400, y);
    doc.text('Fecha', 475, y);
    y += 14;
    doc.setFont('helvetica', 'normal');

    for (const s of report.sales_records) {
      doc.text(s.folio, 45, y);
      doc.text(String(s.table_name).slice(0, 18), 165, y);
      doc.text(ORDER_STATUS_LABEL[s.order_status] || s.order_status, 280, y);
      doc.text(formatCurrency(s.total_amount), 400, y);
      doc.text(new Date(s.created_at).toLocaleDateString('es-MX'), 475, y);
      y += 16;
      if (y > 760) {
        doc.addPage();
        y = 48;
      }
    }

    doc.save(`reporte-ventas-koma-${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  const loadSettings = useCallback(async () => {
    const [sRes, rRes] = await Promise.all([
      apiRequest<{ settings: { tax_included_in_prices: boolean; default_tax_rate: number; receipt_footer: string | null } }>('/api/admin/settings'),
      apiRequest<{ restaurant: { logo_url: string | null } }>('/api/admin/restaurant'),
    ]);
    setTaxIncluded(sRes.settings.tax_included_in_prices);
    setTaxRate(String(sRes.settings.default_tax_rate));
    setReceiptFooter(sRes.settings.receipt_footer || '');
    setRestaurantLogoUrl(rRes.restaurant.logo_url);
  }, []);

  const handleUploadRestaurantLogo = async (file: File | undefined) => {
    if (!file) return;
    setUploadingLogo(true);
    try {
      const form = new FormData();
      form.append('image', file);
      const response = await fetch('/api/admin/uploads/product-image', {
        method: 'POST', body: form, credentials: 'include',
      });
      const uploadData = await response.json().catch(() => null);
      if (!response.ok || !uploadData?.image_url) throw new Error(uploadData?.message || 'No se pudo subir el logo');
      await apiRequest('/api/admin/restaurant', {
        method: 'PATCH', body: JSON.stringify({ logo_url: uploadData.image_url }),
      });
      setRestaurantLogoUrl(uploadData.image_url);
      notify('Logo actualizado. Aparecerá en los recibos nuevos.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'No se pudo guardar el logo.');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleRemoveRestaurantLogo = async () => {
    try {
      await apiRequest('/api/admin/restaurant', {
        method: 'PATCH', body: JSON.stringify({ logo_url: null }),
      });
      setRestaurantLogoUrl(null);
      notify('Logo quitado del restaurante.');
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'No se pudo quitar el logo.');
    }
  };

  const handleApplyTaxRateToCatalog = async () => {
    try {
      for (const product of products) {
        await apiRequest(`/api/admin/products/${product.id}`, {
          method: 'PATCH', body: JSON.stringify({ tax_rate: Number(taxRate || 0) }),
        });
      }
      await loadMenu();
      setApplyTaxRateConfirm(false);
      notify(`Tasa ${(Number(taxRate || 0) * 100).toFixed(0)}% aplicada a ${products.length} productos.`);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'No se pudo actualizar todo el catálogo. Revisa los productos e inténtalo de nuevo.');
    }
  };

  useEffect(() => {
    let active = true;
    setLoadingTab(tab);
    const loadTab = async () => {
      try {
        if (tab === 'menu') await loadMenu();
        if (tab === 'tables') await loadTables();
        if (tab === 'workers') await loadWorkers();
        if (tab === 'reports') await loadReports();
        if (tab === 'settings') await Promise.all([loadSettings(), loadMenu()]);
      } catch (err) {
        setFeedback(err instanceof ApiError ? err.message : 'No se pudo cargar esta sección. Revisa la conexión e inténtalo de nuevo.');
      } finally {
        if (active) setLoadingTab(null);
      }
    };
    void loadTab();
    return () => { active = false; };
  }, [tab, loadMenu, loadTables, loadWorkers, loadReports, loadSettings]);

  const handleCreateCategory = async (e: FormEvent) => {
    e.preventDefault();
    const currentEdit = editingCategory;
    try {
      await apiRequest(currentEdit ? `/api/admin/categories/${currentEdit.id}` : '/api/admin/categories', {
        method: currentEdit ? 'PATCH' : 'POST',
        body: JSON.stringify({ name: catName.trim() }),
      });
      setCatName('');
      setEditingCategory(null);
      notify(currentEdit ? 'Categoría actualizada.' : 'Categoría creada.');
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'No se pudo guardar la categoría.');
      return;
    }
    try {
      await loadMenu();
    } catch {
      notify('La categoría se guardó, pero no se pudo actualizar el catálogo. Revisa la conexión y las migraciones de PostgreSQL.');
    }
  };

  const handleArchiveCategory = async () => {
    if (!deleteCategoryTarget) return;
    try {
      await apiRequest(`/api/admin/categories/${deleteCategoryTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: false }),
      });
      if (editingCategory?.id === deleteCategoryTarget.id) {
        setEditingCategory(null);
        setCatName('');
      }
      setDeleteCategoryTarget(null);
      await loadMenu();
      notify('Categoría archivada. Ya no aparece en el menú y puedes reactivarla después.');
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'No se pudo archivar la categoría.');
    }
  };

  const handleToggleCategory = async (category: Category) => {
    try {
      await apiRequest(`/api/admin/categories/${category.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: category.is_active === false }),
      });
      await loadMenu();
      notify(category.is_active === false ? 'Categoría reactivada.' : 'Categoría archivada.');
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'No se pudo actualizar la categoría.');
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
      await apiRequest(
        editingProduct ? `/api/admin/products/${editingProduct.id}` : '/api/admin/products',
        {
          method: editingProduct ? 'PATCH' : 'POST',
          body: JSON.stringify({
            name: prodName,
            description: prodDescription.trim() || null,
            price: parseFloat(prodPrice),
            tax_rate: prodTaxRate.trim() ? parseFloat(prodTaxRate) : Number(taxRate || 0),
            category_id: prodCatId || null,
            image_url: prodImageUrl || null,
          }),
        }
      );
      const wasEditing = Boolean(editingProduct);
      setEditingProduct(null);
      setProdName('');
      setProdDescription('');
      setProdPrice('');
      setProdTaxRate('');
      setProdCatId('');
      setProdImageUrl(null);
      notify(wasEditing ? 'Cambios del platillo guardados.' : 'Platillo agregado al menú.');
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'No se pudo guardar el platillo.');
      return;
    }
    try {
      await loadMenu();
    } catch {
      notify('El platillo se guardó, pero no se pudo actualizar el catálogo. Revisa la conexión y las migraciones de PostgreSQL.');
    }
  };

  const startEditingProduct = (product: Product) => {
    setEditingProduct(product);
    setProdName(product.name);
    setProdDescription(product.description || '');
    setProdPrice(String(product.price));
    setProdTaxRate(String(product.tax_rate));
    setProdCatId(product.category_id || '');
    setProdImageUrl(product.image_url);
    document.getElementById('product-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const cancelProductEdit = () => {
    setEditingProduct(null);
    setProdName('');
    setProdDescription('');
    setProdPrice('');
    setProdTaxRate('');
    setProdCatId('');
    setProdImageUrl(null);
  };

  const confirmDeleteProduct = async () => {
    if (!deleteProductTarget) return;
    try {
      await apiRequest(`/api/admin/products/${deleteProductTarget.id}`, { method: 'DELETE' });
      if (editingProduct?.id === deleteProductTarget.id) cancelProductEdit();
      setDeleteProductTarget(null);
      await loadMenu();
      notify('Platillo eliminado del menú. El historial de pedidos se conserva.');
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'No se pudo eliminar el platillo.');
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
    { id: 'reports', label: 'Reportes', icon: TrendingUp },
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

        {loadingTab ? <AdminScreenSkeleton /> : (
        <>
        {tab === 'menu' && (
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-5">
              <form onSubmit={handleCreateCategory} className="koma-card rounded-3xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-base font-bold">{editingCategory ? 'Editar categoría' : 'Categorías del menú'}</h2>
                  {editingCategory && (
                    <button type="button" onClick={() => { setEditingCategory(null); setCatName(''); }} className="min-h-9 rounded-lg px-2 text-xs font-semibold text-[#52525B] hover:bg-[#F9F8F6]">
                      Cancelar
                    </button>
                  )}
                </div>
                <input
                  required
                  maxLength={120}
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder={editingCategory ? 'Nombre de la categoría' : 'Ej. Entradas, Bebidas'}
                  className="w-full min-h-[42px] rounded-xl border border-[#E5E3DF] px-3 text-sm"
                />
                <button
                  type="submit"
                  className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1C1D1F] text-white text-xs font-semibold cursor-pointer"
                >
                  {editingCategory ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                  {editingCategory ? 'Guardar categoría' : 'Agregar categoría'}
                </button>
                <div className="space-y-2 border-t border-[#E5E4E0] pt-3">
                  <p className="text-xs font-semibold text-[#71717A]">Categorías existentes</p>
                  {categories.length === 0 ? (
                    <p className="text-xs text-[#71717A]">Todavía no hay categorías.</p>
                  ) : categories.map((category) => {
                    const active = category.is_active !== false;
                    return (
                      <div key={category.id} className="flex min-w-0 items-center gap-2 rounded-xl bg-[#F9F8F6] px-3 py-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{category.name}</p>
                          {!active && <p className="text-[11px] text-[#71717A]">Archivada</p>}
                        </div>
                        <button
                          type="button"
                          aria-label={`Editar categoría ${category.name}`}
                          onClick={() => { setEditingCategory(category); setCatName(category.name); }}
                          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#52525B] hover:bg-white hover:text-[#E85D2A]"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        {active ? (
                          <button
                            type="button"
                            aria-label={`Archivar categoría ${category.name}`}
                            onClick={() => setDeleteCategoryTarget(category)}
                            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#52525B] hover:bg-white hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleToggleCategory(category)}
                            className="min-h-9 shrink-0 rounded-lg px-2 text-xs font-semibold text-[#C94A1C] hover:bg-white"
                          >
                            Reactivar
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </form>

              <form id="product-form" onSubmit={handleCreateProduct} className="koma-card scroll-mt-24 space-y-3 rounded-3xl p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-base font-bold">{editingProduct ? 'Editar platillo' : 'Nuevo platillo'}</h2>
                  {editingProduct && (
                    <button type="button" onClick={cancelProductEdit} className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[#52525B] hover:bg-[#F9F8F6]">
                      <X className="h-4 w-4" /> Cancelar
                    </button>
                  )}
                </div>
                <input
                  required
                  value={prodName}
                  onChange={(e) => setProdName(e.target.value)}
                  placeholder="Nombre del platillo"
                  className="w-full min-h-[42px] rounded-xl border border-[#E5E3DF] px-3 text-sm"
                />
                <textarea
                  value={prodDescription}
                  onChange={(e) => setProdDescription(e.target.value)}
                  placeholder="Descripción (opcional)"
                  rows={3}
                  maxLength={1000}
                  className="w-full resize-y rounded-xl border border-[#E5E3DF] px-3 py-2.5 text-sm"
                />
                <input
                  required
                  type="number"
                  step="0.01"
                  min="0"
                  value={prodPrice}
                  onChange={(e) => setProdPrice(e.target.value)}
                  placeholder="Precio (con IVA)"
                  className="w-full min-h-[42px] rounded-xl border border-[#E5E3DF] px-3 text-sm"
                />
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#52525B]" htmlFor="product-tax-rate">
                    Impuesto (opcional)
                  </label>
                  <input
                    id="product-tax-rate"
                    type="number"
                    step="0.01"
                    min="0"
                    max="1"
                    value={prodTaxRate}
                    onChange={(e) => setProdTaxRate(e.target.value)}
                    placeholder={`Predeterminado: ${(Number(taxRate || 0) * 100).toFixed(0)}%`}
                    className="w-full min-h-[42px] rounded-xl border border-[#E5E3DF] px-3 text-sm"
                  />
                  <p className="mt-1 text-xs text-[#71717A]">
                    Si lo dejas vacío, se usa la tasa configurada. Actualmente es {(Number(taxRate || 0) * 100).toFixed(0)}%; escribe 0 si no aplicas impuesto.
                  </p>
                </div>
                <select
                  value={prodCatId}
                  onChange={(e) => setProdCatId(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-[#E5E4E0] px-3 text-sm"
                >
                  <option value="">Sin categoría</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}{c.is_active === false ? ' (archivada)' : ''}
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
                  disabled={uploadingImage}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#E85D2A] text-xs font-semibold text-white transition-colors hover:bg-[#C94A1C] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {editingProduct ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                  {editingProduct ? 'Guardar cambios' : 'Agregar platillo'}
                </button>
              </form>
            </div>

            <div className="lg:col-span-2 koma-card rounded-3xl p-5 space-y-3">
              <h2 className="font-display text-base font-bold">Catálogo ({products.length})</h2>
              <div className="divide-y divide-[#E5E4E0]">
                {products.map((p) => {
                  const thumb = sanitizeUrl(p.image_url);
                  return (
                  <div key={p.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-center gap-3">
                      {thumb && (
                        <img
                          src={thumb}
                          alt={p.name}
                          className="h-11 w-11 rounded-xl object-cover border border-[#E5E4E0]"
                        />
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{p.name}</p>
                        <p className="text-xs text-[#52525B]">{formatCurrency(p.price)}</p>
                        {p.description && <p className="mt-1 line-clamp-2 text-xs text-[#71717A]">{p.description}</p>}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => startEditingProduct(p)}
                        aria-label={`Editar ${p.name}`}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[#E5E4E0] px-3 text-xs font-semibold transition-colors hover:bg-[#F9F8F6]"
                      >
                        <Pencil className="h-3.5 w-3.5" /> Editar
                      </button>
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
                      <button
                        type="button"
                        onClick={() => setDeleteProductTarget(p)}
                        aria-label={`Eliminar ${p.name}`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#FECACA] text-[#DC2626] transition-colors hover:bg-[#FEF2F2]"
                      >
                        <Trash2 className="h-4 w-4" />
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
            <div className="koma-card rounded-3xl p-5 flex flex-wrap items-end justify-between gap-4">
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label htmlFor="repFrom" className="block text-xs font-medium text-[#52525B] mb-1">
                    Desde
                  </label>
                  <input
                    id="repFrom"
                    type="date"
                    value={reportFrom}
                    onChange={(e) => setReportFrom(e.target.value)}
                    className="min-h-[40px] rounded-xl border border-[#E5E4E0] px-3 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="repTo" className="block text-xs font-medium text-[#52525B] mb-1">
                    Hasta
                  </label>
                  <input
                    id="repTo"
                    type="date"
                    value={reportTo}
                    onChange={(e) => setReportTo(e.target.value)}
                    className="min-h-[40px] rounded-xl border border-[#E5E4E0] px-3 text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void loadReports()}
                  className="min-h-[40px] rounded-xl bg-[#18181B] text-white px-4 text-xs font-semibold cursor-pointer"
                >
                  Filtrar
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportReportCsv}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-[#E5E4E0] bg-white px-4 text-xs font-semibold text-[#18181B] hover:bg-[#F9F8F6] cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Exportar CSV
                </button>
                <button
                  type="button"
                  onClick={handleExportReportPdf}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#E85D2A] hover:bg-[#C94A1C] text-white px-4 text-xs font-semibold cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Exportar PDF
                </button>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="koma-surface-card rounded-2xl p-4">
                <p className="text-xs text-[#52525B]">Ventas registradas</p>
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
              <div className="koma-surface-card rounded-2xl p-4">
                <p className="text-xs text-[#52525B]">Propinas (separadas)</p>
                <p className="font-display text-xl font-bold mt-1">
                  {formatCurrency(report.tips_collected)}
                </p>
              </div>
              <div className="koma-surface-card rounded-2xl p-4">
                <p className="text-xs text-[#52525B]">Utilidad estimada</p>
                <p className="font-display text-xl font-bold mt-1 text-[#E85D2A]">
                  {report.cost_analysis.has_sufficient_cost_data &&
                  report.cost_analysis.estimated_profit !== null
                    ? formatCurrency(report.cost_analysis.estimated_profit)
                    : 'Sin costos suficientes'}
                </p>
                <p className="text-[11px] text-[#52525B] mt-1">{report.cost_analysis.note}</p>
              </div>
            </div>

            <div className="koma-card rounded-3xl p-5 space-y-3">
              <h2 className="font-display text-base font-bold">
                Registro de ventas ({report.sales_records.length})
              </h2>
              {report.sales_records.length === 0 ? (
                <p className="text-sm text-[#52525B]">No hay ventas registradas en este periodo.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E5E4E0] text-[#52525B]">
                        <th className="py-2.5 pr-4 font-semibold">Folio</th>
                        <th className="py-2.5 pr-4 font-semibold">Mesa</th>
                        <th className="py-2.5 pr-4 font-semibold">Estado</th>
                        <th className="py-2.5 pr-4 font-semibold">Subtotal</th>
                        <th className="py-2.5 pr-4 font-semibold">Impuestos</th>
                        <th className="py-2.5 pr-4 font-semibold">Total</th>
                        <th className="py-2.5 font-semibold">Fecha</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E4E0]">
                      {report.sales_records.map((s) => (
                        <tr key={s.order_id}>
                          <td className="py-2.5 pr-4 font-semibold">{s.folio}</td>
                          <td className="py-2.5 pr-4">{s.table_name}</td>
                          <td className="py-2.5 pr-4">
                            {ORDER_STATUS_LABEL[s.order_status] || s.order_status}
                          </td>
                          <td className="py-2.5 pr-4">{formatCurrency(s.subtotal)}</td>
                          <td className="py-2.5 pr-4">{formatCurrency(s.tax_total)}</td>
                          <td className="py-2.5 pr-4 font-bold">{formatCurrency(s.total_amount)}</td>
                          <td className="py-2.5 text-[#52525B]">
                            {new Date(s.created_at).toLocaleString('es-MX')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'settings' && (
          <form onSubmit={handleSaveSettings} className="koma-card max-w-lg rounded-3xl p-6 space-y-4">
            <h2 className="font-display text-lg font-bold">Configuración de impuestos, recibos y logo</h2>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={taxIncluded}
                onChange={(e) => setTaxIncluded(e.target.checked)}
                className="h-4 w-4 accent-[#E85D2A]"
              />
              Los precios capturados ya incluyen la tasa indicada
            </label>
            <div>
              <label className="block text-xs font-medium mb-1">Tasa predeterminada (0 para no cobrar impuesto; 0.16 = 16%)</label>
              <input
                required
                type="number"
                step="0.01"
                min="0"
                max="1"
                value={taxRate}
                onChange={(e) => setTaxRate(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#E5E3DF] px-3 text-sm"
              />
              <p className="mt-1 text-xs text-[#71717A]">Cambiar esta tasa afecta nuevos platillos. Para actualizar los existentes, aplica la tasa al catálogo.</p>
              <button type="button" onClick={() => setApplyTaxRateConfirm(true)} disabled={products.length === 0} className="mt-2 min-h-10 w-full rounded-xl border border-[#E5E4E0] px-3 text-xs font-semibold text-[#52525B] hover:bg-[#F9F8F6] disabled:opacity-50">
                Aplicar {(Number(taxRate || 0) * 100).toFixed(0)}% a los {products.length} productos actuales
              </button>
            </div>
            <div className="space-y-2 border-t border-[#E5E4E0] pt-4">
              <div>
                <label className="block text-sm font-semibold">Logo del restaurante</label>
                <p className="mt-1 text-xs text-[#71717A]">Se incluirá en los recibos PDF descargados por el cliente.</p>
              </div>
              {restaurantLogoUrl ? (
                <div className="flex items-center gap-3 rounded-2xl border border-[#E5E4E0] bg-[#F9F8F6] p-3">
                  <img src={sanitizeUrl(restaurantLogoUrl) || ''} alt="Logo del restaurante" className="h-14 w-14 rounded-xl bg-white object-contain p-1" />
                  <span className="min-w-0 flex-1 text-xs font-medium text-[#52525B]">Logo listo para el recibo</span>
                  <button type="button" onClick={() => void handleRemoveRestaurantLogo()} aria-label="Quitar logo" className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#52525B] hover:bg-white hover:text-red-600">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <label className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#E5E4E0] bg-[#F9F8F6] px-3 text-xs font-semibold text-[#52525B] hover:border-[#E85D2A]">
                  <ImagePlus className="h-4 w-4 text-[#E85D2A]" />
                  {uploadingLogo ? 'Subiendo logo…' : 'Subir logo (JPG, PNG o WebP)'}
                  <input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploadingLogo} onChange={(e) => void handleUploadRestaurantLogo(e.target.files?.[0])} className="sr-only" />
                </label>
              )}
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
        </>
        )}
      </div>
      <ActionModal
        open={Boolean(deleteProductTarget)}
        title="Eliminar platillo"
        description={`¿Quieres quitar "${deleteProductTarget?.name || ''}" del menú? No aparecerá a los clientes y sus pedidos e importes históricos se conservarán.`}
        confirmLabel="Sí, eliminar"
        tone="danger"
        onConfirm={confirmDeleteProduct}
        onCancel={() => setDeleteProductTarget(null)}
      />

      <ActionModal
        open={Boolean(deleteCategoryTarget)}
        title="Archivar categoría"
        description={`¿Quieres archivar "${deleteCategoryTarget?.name || ''}"? Dejará de mostrarse como categoría del menú público. Los platillos y pedidos históricos se conservan; puedes reactivarla después.`}
        confirmLabel="Sí, archivar"
        tone="danger"
        onConfirm={handleArchiveCategory}
        onCancel={() => setDeleteCategoryTarget(null)}
      />

      <ActionModal
        open={applyTaxRateConfirm}
        title="Actualizar impuesto del catálogo"
        description={`Se cambiará la tasa a ${(Number(taxRate || 0) * 100).toFixed(0)}% en ${products.length} productos y bebidas de este restaurante. Los pedidos y recibos históricos conservarán sus importes originales.`}
        confirmLabel="Aplicar tasa"
        tone={Number(taxRate || 0) === 0 ? 'danger' : 'primary'}
        onConfirm={handleApplyTaxRateToCatalog}
        onCancel={() => setApplyTaxRateConfirm(false)}
      />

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
