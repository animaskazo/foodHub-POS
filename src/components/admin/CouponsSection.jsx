import { SettingsOptionRow } from '@/components/ui/SettingsOptionRow';
import { SectionLoader } from '@/components/ui/Spinner';
import { IconButton } from '@/components/ui/IconButton';
import React, { useState, useEffect } from 'react';
import { Loader2, Plus, Trash2, Check, Tag, CalendarIcon, Percent, DollarSign, Search, Copy, X, Pencil } from 'lucide-react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { getCoupons, createCoupon, updateCoupon, deleteCoupon } from '../../services/couponService';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import { saveInstantly } from '@/components/settings/settingsSave';
import Modal from '@/components/ui/Modal';

const CouponsSection = ({ orgId }) => {
  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCoupon, setEditingCoupon] = useState(null);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState({
    code: '',
    type: 'percentage',
    value: '',
    min_total: '',
    max_uses: '',
    expires_at: null,
    is_active: true,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [copiedCode, setCopiedCode] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!orgId) return;
    loadCoupons();
  }, [orgId]);

  const loadCoupons = async () => {
    setLoading(true);
    try {
      const data = await getCoupons(orgId);
      setCoupons(data);
    } catch (err) {
      console.error('Error loading coupons:', err);
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setForm({ code: '', type: 'percentage', value: '', min_total: '', max_uses: '', expires_at: null, is_active: true });
    setEditingCoupon(null);
    setError('');
  };

  const openCreate = () => {
    resetForm();
    setModalOpen(true);
  };

  const openEdit = (coupon) => {
    setEditingCoupon(coupon);
    setForm({
      code: coupon.code,
      type: coupon.type,
      value: coupon.value.toString(),
      min_total: coupon.min_total?.toString() || '',
      max_uses: coupon.max_uses?.toString() || '',
      expires_at: coupon.expires_at ? new Date(coupon.expires_at) : null,
      is_active: coupon.is_active,
    });
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    resetForm();
  };

  const handleSave = async () => {
    if (!form.code.trim() || !form.value) {
      setError('Código y valor son obligatorios.');
      return;
    }
    if (Number(form.value) <= 0) {
      setError('El valor debe ser mayor a 0.');
      return;
    }
    if (form.type === 'percentage' && Number(form.value) > 100) {
      setError('El descuento no puede superar el 100%.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = {
        organization_id: orgId,
        code: form.code.trim().toUpperCase(),
        type: form.type,
        value: Number(form.value),
        min_total: form.min_total ? Number(form.min_total) : 0,
        max_uses: form.max_uses ? Number(form.max_uses) : null,
        expires_at: form.expires_at ? new Date(form.expires_at.getFullYear(), form.expires_at.getMonth(), form.expires_at.getDate(), 23, 59, 59).toISOString() : null,
        is_active: form.is_active,
      };
      if (editingCoupon) {
        await updateCoupon(editingCoupon.id, payload);
      } else {
        await createCoupon(payload);
      }
      await loadCoupons();
      closeModal();
    } catch (err) {
      setError(err.message || 'Error al guardar el cupón.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await deleteCoupon(confirmDelete.id);
      setConfirmDelete(null);
      await loadCoupons();
    } catch (err) {
      console.error('Error deleting coupon:', err);
    } finally {
      setDeleting(false);
    }
  };

  const handleToggleActive = async (coupon) => {
    const ok = await saveInstantly(() => updateCoupon(coupon.id, { is_active: !coupon.is_active }),
      { successMessage: coupon.is_active ? 'Cupón desactivado' : 'Cupón activado' });
    if (ok) await loadCoupons();
  };

  const handleCopyCode = async (code) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 1500);
    } catch (err) {
      console.error('Error copying code:', err);
    }
  };

  const fmt = (n) => Number(n || 0).toLocaleString('es-CL');

  const filteredCoupons = coupons.filter((c) => {
    const q = search.toLowerCase();
    return c.code.toLowerCase().includes(q);
  });

  // ── Loading ───────────────────────────────────────────────
  if (loading) {
    return <SectionLoader />;
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative w-full sm:flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por código…"
            aria-label="Buscar cupón por código"
            className="h-11 w-full rounded-xl border border-gray-300 bg-white pl-9 pr-4 text-base outline-none transition-all placeholder:text-gray-400 focus:ring-2 focus:ring-black sm:text-sm"
          />
        </div>
        <Button
          size="sm"
          onClick={openCreate}
          className="w-full sm:w-auto"
        >
          <Plus  aria-hidden="true" />
          Crear cupón
        </Button>
      </div>

      {/* Empty state */}
      {coupons.length === 0 ? (
        <div className="text-center py-12">
          <Tag className="mx-auto mb-3 h-6 w-6" />
          <p className="text-sm text-gray-500 max-w-sm mx-auto">
            No hay cupones aún. Crea el primero para ofrecer descuentos a tus clientes.
          </p>
          <Button
            size="sm"
            onClick={openCreate}
            className="mt-4 mx-auto"
          >
            <Plus  aria-hidden="true" />
            Crear primer cupón
          </Button>
        </div>
      ) : filteredCoupons.length === 0 ? (
        <div className="text-center py-10 text-gray-400">
          <p className="text-sm text-gray-500">No se encontraron cupones con "{search}"</p>
        </div>
      ) : (
        <div className="md:overflow-hidden md:rounded-xl md:border md:border-gray-100">
          {/* Table header */}
          <div className="grid grid-cols-[1fr_100px_90px_90px_50px_120px] gap-3 px-6 py-3 bg-gray-50 border-b border-gray-100 text-xs font-semibold text-gray-500 hidden md:grid">
            <span>Cupón</span>
            <span>Descuento</span>
            <span>Usos</span>
            <span>Expira</span>
            <span className="text-center">Activo</span>
            <span className="text-right">Acciones</span>
          </div>

          {/* Mobile coupon cards */}
          <div className="divide-y divide-gray-100 md:hidden">
            {filteredCoupons.map((coupon) => {
              const isExpired = coupon.expires_at && new Date(coupon.expires_at) < new Date();
              return (
                <article key={coupon.id} className={`py-4 ${!coupon.is_active ? 'opacity-60' : ''}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <Tag className="h-4 w-4 shrink-0 text-gray-500" />
                      <span className="truncate font-bold text-gray-900">{coupon.code}</span>
                      <Button variant="ghost" size="icon-xs" onClick={() => handleCopyCode(coupon.code)} title="Copiar código">
                        {copiedCode === coupon.code ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      </Button>
                    </div>
                    <Switch aria-label={`Activar cupón ${coupon.code}`} checked={coupon.is_active} onCheckedChange={() => handleToggleActive(coupon)} />
                  </div>
                  <div className="mt-4 grid grid-cols-3 gap-2">
                    <div><p className="text-xs text-gray-500">Descuento</p><p className="mt-1 font-semibold text-gray-900">{coupon.type === 'percentage' ? `${coupon.value}%` : `$${fmt(coupon.value)}`}</p></div>
                    <div><p className="text-xs text-gray-500">Usos</p><p className="mt-1 font-semibold text-gray-900">{coupon.used_count || 0}{coupon.max_uses ? ` / ${coupon.max_uses}` : ''}</p></div>
                    <div><p className="text-xs text-gray-500">Vence</p><p className={`mt-1 font-semibold ${isExpired ? 'text-red-500' : 'text-gray-900'}`}>{coupon.expires_at ? new Date(coupon.expires_at).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' }) : '—'}</p></div>
                  </div>
                  <div className="mt-3 flex justify-end gap-2 border-t border-gray-100 pt-3">
                    <IconButton variant="ghost" size="icon" onClick={() => openEdit(coupon)} title="Editar" label="Editar"><Pencil aria-hidden="true" /></IconButton>
                    <IconButton variant="destructive" size="icon" onClick={() => setConfirmDelete(coupon)} title="Eliminar" label="Eliminar"><Trash2 aria-hidden="true" /></IconButton>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Desktop coupon table */}
          <div className="hidden divide-y divide-gray-100 md:block">
            {filteredCoupons.map((coupon) => {
              const isExpired = coupon.expires_at && new Date(coupon.expires_at) < new Date();
              return (
                <div key={coupon.id} className={`grid grid-cols-[1fr_100px_90px_90px_50px_120px] gap-3 px-6 py-4 items-center transition-colors hover:bg-gray-50 ${!coupon.is_active ? 'opacity-60' : ''}`}>
                  <div className="flex items-center gap-3 min-w-0"><Tag className="h-4 w-4 shrink-0" /><span className="font-bold text-sm text-gray-900 truncate">{coupon.code}</span><Button variant="ghost" size="icon-xs" onClick={() => handleCopyCode(coupon.code)} title="Copiar código">{copiedCode === coupon.code ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}</Button></div>
                  <span className="text-sm font-bold text-gray-900">{coupon.type === 'percentage' ? `${coupon.value}%` : `$${fmt(coupon.value)}`}</span>
                  <span className="text-sm text-gray-600">{coupon.used_count || 0}{coupon.max_uses ? ` / ${coupon.max_uses}` : ''}</span>
                  <span className={`text-sm ${isExpired ? 'text-red-500 font-medium' : 'text-gray-500'}`}>{coupon.expires_at ? new Date(coupon.expires_at).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' }) : '—'}</span>
                  <div className="flex justify-center"><Switch aria-label={`Activar cupón ${coupon.code}`} checked={coupon.is_active} onCheckedChange={() => handleToggleActive(coupon)} /></div>
                  <div className="flex items-center justify-end gap-1.5"><IconButton variant="ghost" size="icon" onClick={() => openEdit(coupon)} title="Editar" label="Editar"><Pencil aria-hidden="true" /></IconButton><IconButton variant="destructive" size="icon" onClick={() => setConfirmDelete(coupon)} title="Eliminar" label="Eliminar"><Trash2 aria-hidden="true" /></IconButton></div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Modal: Crear / Editar Cupón ──────────────────── */}
      <Modal
        isOpen={modalOpen}
        onClose={closeModal}
        title={editingCoupon ? 'Editar cupón' : 'Nuevo cupón'}
        maxWidth="max-w-lg"
        footer={
          <div className="px-6 py-4 flex items-center justify-end gap-2">
            <Button variant="outline" size="sm" onClick={closeModal}>
              Cancelar
            </Button>
            <Button
              size="sm"
              onClick={handleSave}
              disabled={saving || !form.code.trim() || !form.value}
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              {editingCoupon ? 'Guardar cambios' : 'Crear cupón'}
            </Button>
          </div>
        }
      >
        <div className="p-6 space-y-6">
          {/* ── Código + Tipo ──────────────────────────────── */}
          <div className="grid grid-cols-[1fr_auto] gap-4">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">Código del cupón</label>
              <p className="text-[11px] text-gray-400 mb-2">El código que ingresa el cliente.</p>
              <input
                type="text"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                placeholder="EJ: VERANO10"
                className="w-full h-11 px-4 border border-gray-200 rounded-xl text-sm font-bold outline-none focus:border-gray-900 focus:ring-1 focus:ring-gray-900 transition-all uppercase placeholder:text-gray-300 placeholder:font-normal tracking-wide"
              />
            </div>
            <div className="pt-0.5">
              <label className="block text-sm font-semibold text-gray-700 mb-2">Tipo</label>
              <p className="text-[11px] text-transparent mb-2 select-none">.</p>
              <div className="flex h-11 rounded-full border border-gray-200 p-1 gap-1 bg-white overflow-hidden focus-within:border-gray-900 focus-within:ring-1 focus-within:ring-gray-900 transition-all">
                <button
                  onClick={() => setForm({ ...form, type: 'percentage' })}
                  className={`flex items-center gap-1.5 px-4 text-sm font-bold rounded-full transition-all ${
                    form.type === 'percentage' ? 'bg-gray-100 text-black' : 'text-gray-500 hover:text-black'
                  }`}
                >
                  <Percent className="h-3.5 w-3.5" />
                  %
                </button>
                <button
                  onClick={() => setForm({ ...form, type: 'fixed' })}
                  className={`flex items-center gap-1.5 px-4 text-sm font-bold rounded-full transition-all ${
                    form.type === 'fixed' ? 'bg-gray-100 text-black' : 'text-gray-500 hover:text-black'
                  }`}
                >
                  <DollarSign className="h-3.5 w-3.5" />
                  $
                </button>
              </div>
            </div>
          </div>

          {/* ── Valor del descuento ────────────────────────── */}
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">
              {form.type === 'percentage' ? 'Porcentaje de descuento' : 'Monto de descuento'}
            </label>
            <div className="flex items-center h-11 border border-gray-200 rounded-xl focus-within:border-gray-900 focus-within:ring-1 focus-within:ring-gray-900 transition-all">
              <span className="pl-4 text-gray-400 font-bold">{form.type === 'percentage' ? '%' : '$'}</span>
              <input
                type="number"
                value={form.value}
                onChange={(e) => setForm({ ...form, value: e.target.value })}
                placeholder={form.type === 'percentage' ? '10' : '5000'}
                min="1"
                className="flex-1 h-full bg-transparent outline-none text-lg font-bold px-3 placeholder:text-gray-300 placeholder:font-normal"
              />
              {form.type === 'percentage' && form.value && (
                <span className="pr-4 text-sm font-bold text-gray-400">%</span>
              )}
              {form.type === 'fixed' && form.value && (
                <span className="pr-4 text-sm font-bold text-gray-400">CLP</span>
              )}
            </div>
            {form.type === 'percentage' && form.value && Number(form.value) > 100 && (
              <p className="text-xs text-amber-600 mt-1.5">El descuento no puede superar el 100%.</p>
            )}
          </div>

          {/* ── Condiciones ────────────────────────────────── */}
          <div className="border-t border-gray-100 pt-5">
            <h4 className="text-sm font-semibold text-gray-900 mb-3">Condiciones</h4>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Compra mínima</label>
                <div className="flex items-center h-10 border border-gray-200 rounded-xl focus-within:border-gray-900 focus-within:ring-1 focus-within:ring-gray-900 transition-all">
                  <span className="pl-3 text-gray-400 text-sm">$</span>
                  <input
                    type="number"
                    value={form.min_total}
                    onChange={(e) => setForm({ ...form, min_total: e.target.value })}
                    placeholder="0"
                    min="0"
                    className="flex-1 h-full bg-transparent outline-none text-sm font-medium px-2 placeholder:text-gray-300"
                  />
                </div>
                <p className="text-[11px] text-gray-400 mt-1">Sin mínimo si es 0</p>
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Usos totales</label>
                <input
                  type="number"
                  value={form.max_uses}
                  onChange={(e) => setForm({ ...form, max_uses: e.target.value })}
                  placeholder="Ilimitado"
                  min="0"
                  className="w-full bg-white border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-black placeholder:text-gray-400"
                />
                <p className="text-[11px] text-gray-400 mt-1">Vacío = ilimitado</p>
              </div>
            </div>
          </div>

          {/* ── Expiración + Estado ────────────────────────── */}
          <div className="border-t border-gray-100 pt-5">
            <h4 className="text-sm font-semibold text-gray-900 mb-3">Activación</h4>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Fecha de expiración</label>
                <Popover>
                  <PopoverTrigger
                    render={
                      <Button
                        variant="outline"
                        data-empty={!form.expires_at}
                        className="w-full justify-start text-left font-normal data-[empty=true]:text-muted-foreground h-10 text-sm"
                      />
                    }
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {form.expires_at ? format(form.expires_at, 'PPP', { locale: es }) : <span>Sin fecha de expiración</span>}
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0">
                    <Calendar
                      mode="single"
                      selected={form.expires_at}
                      onSelect={(date) => setForm({ ...form, expires_at: date })}
                      disabled={(date) => date < new Date(new Date().setHours(0, 0, 0, 0))}
                    />
                  </PopoverContent>
                </Popover>
              </div>

              <SettingsOptionRow
                className="py-3"
                title="Cupón activo"
                description={<>{form.is_active ? 'Los clientes pueden usar este cupón.' : 'No se puede usar mientras esté desactivado.'}</>}
                control={(labelProps) => (
                  <Switch {...labelProps}
                    checked={form.is_active}
                    onCheckedChange={(checked) => setForm({ ...form, is_active: checked })}
                  />
                )}
              />
            </div>
          </div>

          {/* ── Error ──────────────────────────────────────── */}
          {error && (
            <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3">
              <p className="text-sm text-red-600 font-medium">{error}</p>
            </div>
          )}
        </div>
      </Modal>

      {/* ── Modal: Confirmar eliminación ─────────────────── */}
      <Modal
        isOpen={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        title="Eliminar cupón"
        footer={
          <div className="px-6 py-4 flex items-center justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setConfirmDelete(null)}>
              Cancelar
            </Button>
            <Button
              size="sm"
              variant="destructive"
              onClick={handleDelete}
              disabled={deleting}
            >
              {deleting ? 'Eliminando…' : 'Eliminar'}
            </Button>
          </div>
        }
      >
        <div className="p-6">
          <p className="text-sm text-gray-600 leading-relaxed">
            ¿Eliminar el cupón <span className="font-bold text-gray-900">{confirmDelete?.code}</span> permanentemente?
            Los pedidos ya creados no se verán afectados.
          </p>
        </div>
      </Modal>
    </div>
  );
};

export default CouponsSection;
