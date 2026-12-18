import { SettingsOptionRow } from '@/components/ui/SettingsOptionRow';
import { SectionLoader } from '@/components/ui/Spinner';
import { IconButton } from '@/components/ui/IconButton';
import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { User, Calendar, Shield, Loader2, Building2, MessageSquare, ExternalLink, ChevronRight, PackageOpen, Package, X, Eye, MapPin, CreditCard, ShoppingBag, MessageCircle, RefreshCw, ToggleLeft, ToggleRight, Sparkles, Globe, Store, Plus, Pencil, Tags, Copy, Trash2, KeyRound } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getStoreUrl } from '../utils/tenant';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { toast } from 'sonner';
import AIImportModal from '../components/catalog/AIImportModal';
import EditProductModal from '../components/catalog/EditProductModal';
import OrderDetailModal from '../components/pos/OrderDetailModal';
import Modal from '../components/ui/Modal';
import KlapReconciliationTab from '../components/superadmin/KlapReconciliationTab';
import OrgBrandingTab from '../components/superadmin/OrgBrandingTab';
import OrgHoursTab from '../components/superadmin/OrgHoursTab';
import OrgMarketingTab from '../components/superadmin/OrgMarketingTab';
import OrgReviewsTab from '../components/superadmin/OrgReviewsTab';
import OrganizationsOverview from '../components/superadmin/OrganizationsOverview';
import { TabIntro, EmptyState, Pill, DataTable, MobileList, MobileRow, Thumb } from '../components/superadmin/AdminList';
import { rowClass, cell, clp, shortDate } from '../components/superadmin/adminListStyles';
import { cn } from '@/lib/utils';
import { OrgDetailHeader, OrgDetailTabs } from '../components/superadmin/OrgDetailChrome';
import '../components/superadmin/superadmin.css';
import OrgFreeAccess from '../components/superadmin/OrgFreeAccess';
import OrgResumeSubscription from '../components/superadmin/OrgResumeSubscription';
import OrgFlowStatus from '../components/superadmin/OrgFlowStatus';
import ProductImageFallback from '../components/ui/ProductImageFallback';
import { getPaymentMethod } from '../utils/orderUtils';
import { getCategories, quickUpdateCategoryStatus, deleteCategory, duplicateCategory } from '../services/catalogService';

const ORDER_STATUS = {
  scheduled: 'Programado', pending: 'Pendiente', confirmed: 'Confirmado', preparing: 'Preparando', ready: 'Listo', completed: 'Completado',
};
// Mismas etiquetas que antes: cualquier otro estado se mostraba como "Cancelado".
const orderStatus = (status) => [
  ORDER_STATUS[status] || 'Cancelado',
  status === 'cancelled' ? 'red' : status === 'completed' || status === 'ready' ? 'green' : 'amber',
];

function UserInitial({ name }) {
  return (
    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#f5f5f7] text-[14px] font-semibold text-gray-600" aria-hidden="true">
      {(name || '?').charAt(0).toUpperCase()}
    </span>
  );
}

const SuperAdminView = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedOrganization, setSelectedOrganization] = useState(null);
  const [detailTab, setDetailTab] = useState('overview');
  
  const [users, setUsers] = useState([]);
  const [organizations, setOrganizations] = useState([]);
  const [feedbacks, setFeedbacks] = useState([]);
  const [products, setProducts] = useState([]);
  const [orgCategories, setOrgCategories] = useState([]);
  const [loadingCategories, setLoadingCategories] = useState(false);
  
  const [orgOrders, setOrgOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState(null);
  
  const [loading, setLoading] = useState(true);
  const [globalMetrics, setGlobalMetrics] = useState({ salesAllTime: 0, salesToday: 0, ordersToday: 0, activeStores: 0, averageTicketToday: 0, topStoresToday: [] });
  const [metricsError, setMetricsError] = useState(null);
  const [error, setError] = useState(null);
  const [isAIImportOpen, setIsAIImportOpen] = useState(false);
  const [editingProductId, setEditingProductId] = useState(null);

  // ── Gestión de personal (solo Super Admin) ──
  const [supremos, setSupremos] = useState([]);
  const [staffBusy, setStaffBusy] = useState(null);
  const [showCreateSeller, setShowCreateSeller] = useState(false);
  const [newSellerName, setNewSellerName] = useState('');
  const [newSellerEmail, setNewSellerEmail] = useState('');
  const [createdPin, setCreatedPin] = useState(null);

  const ROLE_LABELS = { owner: 'Administrador', admin: 'Administrador', manager: 'Encargado', cashier: 'Vendedor', kitchen: 'Cocina', waiter: 'Mesero' };

  const callStaffFn = async (payload) => {
    const { data, error } = await supabase.functions.invoke('create-staff', { body: payload });
    if (error) {
      try {
        const ctx = error.context;
        if (ctx && typeof ctx.json === 'function') {
          const clone = ctx.clone ? ctx.clone() : ctx;
          const bodyErr = await clone.json().catch(() => null);
          if (bodyErr?.error) throw new Error(bodyErr.error);
        }
      } catch (parseErr) {
        if (parseErr instanceof Error && parseErr.message && !parseErr.message.includes('Failed to send')) throw parseErr;
      }
      throw error;
    }
    if (data?.error) throw new Error(data.error);
    return data;
  };

  const fetchSupremos = async () => {
    const { data } = await supabase.from('super_admins').select('user_id');
    setSupremos((data || []).map(r => r.user_id));
  };

  const handleCreateSeller = async () => {
    if (!selectedOrganization || !newSellerEmail.trim()) return;
    setStaffBusy('create');
    setCreatedPin(null);
    try {
      const data = await callStaffFn({
        action: 'create',
        email: newSellerEmail.trim(),
        full_name: newSellerName.trim(),
        organization_id: selectedOrganization.id,
      });
      setCreatedPin({ email: newSellerEmail.trim(), pin: data.pin });
      setNewSellerEmail('');
      setNewSellerName('');
      await fetchUsers();
      toast.success('Vendedor creado');
    } catch (e) {
      console.error(e);
      toast.error(e.message || 'No se pudo crear el vendedor');
    } finally {
      setStaffBusy(null);
    }
  };

  const handleResetPin = async (userId) => {
    setStaffBusy(userId);
    try {
      const data = await callStaffFn({ action: 'reset-pin', user_id: userId });
      setCreatedPin({ email: null, pin: data.pin });
      toast.success('Nuevo PIN generado');
    } catch (e) {
      console.error(e);
      toast.error(e.message || 'No se pudo generar el PIN');
    } finally {
      setStaffBusy(null);
    }
  };

  const handleToggleActive = async (user) => {
    setStaffBusy(user.id);
    try {
      await callStaffFn({ action: 'set-active', user_id: user.id, is_active: user.isActive === false });
      await fetchUsers();
      toast.success(user.isActive === false ? 'Cuenta activada' : 'Cuenta desactivada');
    } catch (e) {
      console.error(e);
      toast.error(e.message || 'No se pudo actualizar');
    } finally {
      setStaffBusy(null);
    }
  };

  const handleToggleSupremo = async (user) => {
    const isSup = supremos.includes(user.id);
    setStaffBusy(user.id);
    try {
      await callStaffFn({ action: 'set-supremo', user_id: user.id, value: !isSup });
      await fetchSupremos();
      toast.success(!isSup ? 'Super Admin otorgado' : 'Super Admin revocado');
    } catch (e) {
      console.error(e);
      toast.error(e.message || 'No se pudo actualizar');
    } finally {
      setStaffBusy(null);
    }
  };

  // Abre la interfaz completa de edición (igual que la tienda) para un producto
  const openFullProductEditor = (productId) => {
    if (!selectedOrganization?.id) return;
    const params = new URLSearchParams({
      org: selectedOrganization.id,
      from: 'superadmin',
      orgName: selectedOrganization.name || '',
    });
    navigate(`/products/${productId}?${params.toString()}`);
  };

  const openNewProductEditor = () => {
    if (!selectedOrganization?.id) return;
    const params = new URLSearchParams({
      org: selectedOrganization.id,
      from: 'superadmin',
      orgName: selectedOrganization.name || '',
    });
    navigate(`/products/new?${params.toString()}`);
  };

  // Abre la interfaz completa de edición para una categoría del negocio
  const openFullCategoryEditor = (categoryId) => {
    if (!selectedOrganization?.id) return;
    const params = new URLSearchParams({
      org: selectedOrganization.id,
      from: 'superadmin',
      orgName: selectedOrganization.name || '',
    });
    navigate(`/categories/${categoryId}?${params.toString()}`);
  };

  const openNewCategoryEditor = () => {
    if (!selectedOrganization?.id) return;
    const params = new URLSearchParams({
      org: selectedOrganization.id,
      from: 'superadmin',
      orgName: selectedOrganization.name || '',
    });
    navigate(`/categories/new?${params.toString()}`);
  };

  const selectOrganization = (org, tab = 'overview') => {
    setSelectedOrganization(org);
    setDetailTab(tab);
    setSearchParams(org ? { org: org.id } : {});
    if (org) {
      fetchOrgOrders(org.id);
      fetchOrgCategories(org.id);
    }
  };

  const clearSelectedOrganization = () => {
    setSelectedOrganization(null);
    setSearchParams({});
  };

  // Reenvío manual del email de bienvenida al dueño del negocio.
  // La edge function resuelve el email con el organization_id.
  // Se pide confirmación antes de enviar.
  const [welcomeTarget, setWelcomeTarget] = useState(null);
  const [sendingWelcomeId, setSendingWelcomeId] = useState(null);
  const handleSendWelcome = async (org) => {
    if (!org?.id || sendingWelcomeId) return;
    setWelcomeTarget(null);
    const toastId = toast.loading(`Enviando bienvenida a ${org.name}...`);
    setSendingWelcomeId(org.id);
    try {
      const { error } = await supabase.functions.invoke('send-email', {
        body: {
          type: 'welcome',
          organization_id: org.id,
          data: { organization_id: org.id, app_url: window.location.origin },
        },
      });
      if (error) throw error;
      toast.success('Email de bienvenida enviado', { id: toastId });
    } catch (e) {
      console.error('Error enviando bienvenida:', e);
      toast.error('No se pudo enviar el email', { id: toastId });
    } finally {
      setSendingWelcomeId(null);
    }
  };

  const fetchOrgOrders = async (orgId) => {
    setLoadingOrders(true);
    try {
      const { data, error: fetchError } = await supabase
        .from('orders')
        .select(`
          id,
          order_number,
          order_type,
          delivery_type,
          delivery_address,
          customer_name,
          customer_phone,
          status,
          total,
          subtotal,
          tax_amount,
          discount_amount,
          delivery_fee,
          delivery_notes,
          notes,
          created_at,
          scheduled_at,
          uber_delivery_id,
          uber_tracking_url,
          uber_status,
          is_klap_reconciled,
          payments ( id, method, status, reference_code, payment_details ),
          order_items (
            *,
            products(description, product_images(url)),
            order_item_variants(variant_option_name),
            order_item_ingredients(ingredient_name, price)
          )
        `)
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false });

      if (fetchError) throw fetchError;
      
      setOrgOrders(data || []);
    } catch (err) {
      console.error('Error fetching org orders:', err);
    } finally {
      setLoadingOrders(false);
    }
  };

  const fetchOrgCategories = async (orgId) => {
    setLoadingCategories(true);
    try {
      const data = await getCategories(orgId);
      setOrgCategories(data || []);
    } catch (err) {
      console.error('Error fetching org categories:', err);
      setOrgCategories([]);
    } finally {
      setLoadingCategories(false);
    }
  };

  useEffect(() => {
    const handleReload = () => {
      if (selectedOrganization?.id) {
        fetchOrgOrders(selectedOrganization.id);
        fetchOrgCategories(selectedOrganization.id);
      }
    };
    window.addEventListener('reload-orders', handleReload);
    return () => window.removeEventListener('reload-orders', handleReload);
  }, [selectedOrganization]);

  useEffect(() => {
    fetchData();
  }, []);

  // Restaura el negocio seleccionado al volver del editor completo
  // (/products/:id?org=<id>&from=superadmin → /superadmin?org=<id>)
  // (/categories/:id?org=<id>&from=superadmin → /superadmin?org=<id>)
  useEffect(() => {
    const orgIdFromUrl = searchParams.get('org');
    if (orgIdFromUrl && organizations.length > 0 && !selectedOrganization) {
      const match = organizations.find((o) => o.id === orgIdFromUrl);
      if (match) {
        setSelectedOrganization(match);
        setDetailTab('products');
        fetchOrgOrders(match.id);
        fetchOrgCategories(match.id);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [organizations]);

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      await Promise.all([
        fetchUsers(),
        fetchSupremos(),
        fetchOrganizations(),
        fetchGlobalMetrics(),
        fetchFeedbacks(),
        fetchProducts()
      ]);
    } catch (err) {
      console.error('Error fetching dashboard data:', err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const fetchGlobalMetrics = async () => {
    setMetricsError(null);
    try {
      const { data: activeStores, error: storesError } = await supabase
        .from('organizations')
        .select('id, name')
        .eq('is_active', true);
      if (storesError) throw storesError;

      const stores = activeStores || [];
      if (stores.length === 0) {
        setGlobalMetrics({ salesAllTime: 0, salesToday: 0, ordersToday: 0, activeStores: 0, averageTicketToday: 0, topStoresToday: [] });
        return;
      }

      const storesById = new Map(stores.map((store) => [store.id, store.name]));
      const salesByStoreToday = new Map(stores.map((store) => [store.id, { id: store.id, name: store.name, orders: 0, sales: 0 }]));
      const santiagoDateFormatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit',
      });
      const todayInSantiago = santiagoDateFormatter.format(new Date());
      let salesAllTime = 0;
      let salesToday = 0;
      let ordersToday = 0;
      const pageSize = 1000;

      for (let offset = 0; ; offset += pageSize) {
        const { data: orders, error: ordersError } = await supabase
          .from('orders')
          .select('id, organization_id, total, status, created_at, payments(status)')
          .in('organization_id', stores.map((store) => store.id))
          .order('created_at', { ascending: false })
          .order('id', { ascending: true })
          .range(offset, offset + pageSize - 1);
        if (ordersError) throw ordersError;

        const rows = orders || [];
        rows.forEach((order) => {
          const isPaidSale = order.status !== 'cancelled'
            && order.status !== 'refunded'
            && (order.payments || []).some((payment) => payment.status === 'paid');
          if (!isPaidSale || !storesById.has(order.organization_id)) return;

          const total = Number(order.total || 0);
          salesAllTime += total;
          const orderDateInSantiago = santiagoDateFormatter.format(new Date(order.created_at));
          if (orderDateInSantiago === todayInSantiago) {
            salesToday += total;
            ordersToday += 1;
            const storeToday = salesByStoreToday.get(order.organization_id);
            storeToday.orders += 1;
            storeToday.sales += total;
          }
        });
        if (rows.length < pageSize) break;
      }

      setGlobalMetrics({
        salesAllTime,
        salesToday,
        ordersToday,
        activeStores: stores.length,
        averageTicketToday: ordersToday ? salesToday / ordersToday : 0,
        topStoresToday: [...salesByStoreToday.values()].filter((store) => store.orders > 0)
          .sort((a, b) => b.orders - a.orders || b.sales - a.sales || a.name.localeCompare(b.name))
          .slice(0, 5),
      });
    } catch (err) {
      console.error('Error fetching super admin metrics:', err);
      setMetricsError('No se pudieron cargar los indicadores globales.');
    }
  };

  const fetchUsers = async () => {
    const { data, error: fetchError } = await supabase
      .from('staff')
      .select(`
        id,
        full_name,
        role,
        is_active,
        created_at,
        organization_id,
        uber_direct_enabled,
        whatsapp_enabled,
        organizations ( name )
      `)
      .order('created_at', { ascending: false });

    if (fetchError) throw fetchError;
    
    const formattedUsers = data.map(staff => ({
      id: staff.id,
      name: staff.full_name || 'Sin Nombre',
      email: 'N/A (Auth hidden)',
      organizationId: staff.organization_id,
      organizationName: staff.organizations?.name || 'Unknown',
      rawRole: staff.role,
      role: ROLE_LABELS[staff.role] || staff.role,
      isActive: staff.is_active !== false,
      createdAt: staff.created_at,
      uberDirectEnabled: staff.uber_direct_enabled || false,
      whatsappEnabled: staff.whatsapp_enabled || false,
    }));
    setUsers(formattedUsers);
  };

  const fetchOrganizations = async () => {
    const { data, error: fetchError } = await supabase
      .from('organizations')
      .select('id, name, slug, logo_url, cover_url, cover_is_video, description, force_closed, closed_message, created_at, whatsapp_phone_number_id, whatsapp_inbox_url, whatsapp_inbox_enabled, uber_enabled, delivery_mode, delivery_modes, uber_client_id, uber_customer_id, dine_in_enabled, orders(total)')
      .order('created_at', { ascending: false });

    if (fetchError) throw fetchError;

    // Visitas de los últimos 30 días por tienda (una sola consulta)
    const since = new Date();
    since.setDate(since.getDate() - 29);
    const sinceStr = since.toISOString().split('T')[0];
    let visitsByOrg = {};
    try {
      const { data: visitsData, error: visitsError } = await supabase
        .from('store_visits')
        .select('organization_id, visit_count')
        .gte('date', sinceStr);
      if (visitsError) throw visitsError;
      visitsByOrg = (visitsData || []).reduce((acc, v) => {
        acc[v.organization_id] = (acc[v.organization_id] || 0) + (v.visit_count || 0);
        return acc;
      }, {});
    } catch (visitsErr) {
      console.warn('Visits table error:', visitsErr);
    }

    const formattedOrgs = data.map(org => {
      const ordersArray = org.orders || [];
      const totalSales = ordersArray.reduce((sum, order) => sum + Number(order.total || 0), 0);
      return {
        id: org.id,
        name: org.name,
        slug: org.slug,
        logoUrl: org.logo_url || null,
        coverUrl: org.cover_url || null,
        coverIsVideo: org.cover_is_video === true,
        description: org.description || '',
        forceClosed: org.force_closed === true,
        closedMessage: org.closed_message || '',
        createdAt: org.created_at,
        whatsappPhoneNumberId: org.whatsapp_phone_number_id,
        whatsappInboxUrl: org.whatsapp_inbox_url,
        whatsappInboxEnabled: org.whatsapp_inbox_enabled,
        uberEnabled: org.uber_enabled || false,
        dineInEnabled: org.dine_in_enabled === true, // default to false
        deliveryMode: org.delivery_mode || 'own',
        deliveryModes: org.delivery_modes || null,
        uberClientId: org.uber_client_id || '',
        uberCustomerId: org.uber_customer_id || '',
        orderCount: ordersArray.length,
        totalSales: totalSales,
        visits30d: visitsByOrg[org.id] || 0,
      };
    });
    setOrganizations(formattedOrgs);
  };

  const fetchFeedbacks = async () => {
    const { data, error: fetchError } = await supabase
      .from('app_feedback')
      .select(`
        id,
        description,
        image_url,
        created_at,
        organization_id,
        organizations(name)
      `)
      .order('created_at', { ascending: false });

    if (fetchError) {
      console.warn('Feedback table error:', fetchError);
      setFeedbacks([]);
      return;
    }

    const formattedFeedbacks = data.map(fb => ({
      id: fb.id,
      description: fb.description,
      imageUrl: fb.image_url,
      organizationId: fb.organization_id,
      organizationName: fb.organizations?.name || 'Desconocido',
      createdAt: fb.created_at
    }));
    setFeedbacks(formattedFeedbacks);
  };

  const fetchProducts = async () => {
    const { data, error } = await supabase
      .from('products')
      .select('id, name, sku, base_price, status, organization_id, product_images(url)')
      .order('name');
    if (!error && data) setProducts(data);
  };

  useDocumentTitle('Super Admin');

  // Derived state for the selected organization
  const orgUsers = users.filter(u => u.organizationId === selectedOrganization?.id);
  const orgFeedbacks = feedbacks.filter(f => f.organizationId === selectedOrganization?.id);
  const orgProducts = products.filter(p => p.organization_id === selectedOrganization?.id);

  const toggleOrgCategory = async (cat, checked) => {
    const toastId = toast.loading(checked ? 'Activando categoría...' : 'Desactivando categoría...');
    try {
      await quickUpdateCategoryStatus(cat.id, checked);
      setOrgCategories((prev) => prev.map((c) => c.id === cat.id ? { ...c, is_active: checked } : c));
      toast.success(checked ? 'Categoría activada' : 'Categoría desactivada', { id: toastId });
    } catch (err) {
      console.error(err);
      toast.error('Error al actualizar estado', { id: toastId });
    }
  };

  const duplicateOrgCategory = async (cat) => {
    const toastId = toast.loading('Duplicando categoría...');
    try {
      await duplicateCategory(cat.id);
      await fetchOrgCategories(selectedOrganization.id);
      toast.success('Categoría duplicada', { id: toastId });
    } catch (err) {
      console.error(err);
      toast.error('Error al duplicar', { id: toastId });
    }
  };

  const deleteOrgCategory = async (cat) => {
    if (!confirm(`¿Eliminar la categoría "${cat.name}"? Sus artículos quedarán sin categoría.`)) return;
    const toastId = toast.loading('Eliminando categoría...');
    try {
      await deleteCategory(cat.id);
      setOrgCategories((prev) => prev.filter((c) => c.id !== cat.id));
      toast.success('Categoría eliminada', { id: toastId });
    } catch (err) {
      console.error(err);
      toast.error('Error al eliminar', { id: toastId });
    }
  };

  return (
    <div className="min-h-full bg-[#f5f5f7]">
      {/* Header: material translúcido; el contenido pasa por debajo */}
      <header className="sa-header sticky top-0 z-10 flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.06] px-4 py-4 md:px-8 md:py-5">
        <div className="min-w-0">
          <h1 className="truncate text-[22px] font-bold leading-tight tracking-[-0.02em] text-gray-950 md:text-[28px]">Super Admin Dashboard</h1>
          <p className="mt-0.5 text-[13px] text-gray-500">Gestión individualizada de negocios</p>
        </div>
        <button type="button" onClick={() => navigate('/subscription-plans')}
          className="sa-pressable inline-flex h-9 shrink-0 items-center gap-2 rounded-full bg-white px-3.5 text-[13px] font-semibold text-gray-900 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/[0.06] hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-black">
          <CreditCard className="size-4" aria-hidden="true" /><span className="hidden sm:inline">Planes y precios</span><span className="sm:hidden">Planes</span>
        </button>
      </header>

      {/* Content */}
      <div className="p-4 md:p-8">
        
        {error && (
          <div className="p-4 mb-6 bg-red-50 text-red-700 text-sm   border">
            {error}
          </div>
        )}

        {loading ? (
          <SectionLoader size="lg" className="min-h-[50vh]" />
        ) : !selectedOrganization ? (
          <OrganizationsOverview
            organizations={organizations}
            globalMetrics={globalMetrics}
            metricsError={metricsError}
            onRefreshMetrics={fetchGlobalMetrics}
            onSelect={(org) => selectOrganization(org, 'overview')}
            sendingWelcomeId={sendingWelcomeId}
            onWelcome={setWelcomeTarget}
          />
        ) : (
          /* =========================================================
             DETAIL VIEW: Specific Organization
             ========================================================= */
          <div className="sa-detail-in space-y-5">
            <OrgDetailHeader
              org={selectedOrganization}
              storeUrl={getStoreUrl(selectedOrganization.slug) || `/order/${encodeURIComponent(selectedOrganization.name)}`}
              onBack={clearSelectedOrganization}
              sendingWelcome={sendingWelcomeId === selectedOrganization.id}
              onWelcome={() => setWelcomeTarget(selectedOrganization)}
            />

            <OrgDetailTabs
              value={detailTab}
              onChange={setDetailTab}
              counts={{ orders: orgOrders.length, users: orgUsers.length, products: orgProducts.length, categories: orgCategories.length, reports: orgFeedbacks.length }}
            />

            {/* Detail Tab Contents */}
            <div role="tabpanel" aria-label="Contenido de la sección" className="min-h-[300px] rounded-2xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/[0.05] md:p-6 [&_button]:rounded-full">
              


              {/* Orders */}
              {detailTab === 'orders' && (
                <div>
                  {loadingOrders ? (
                    <div className="flex justify-center py-14"><Loader2 className="size-6 animate-spin text-gray-400" aria-label="Cargando pedidos" /></div>
                  ) : orgOrders.length === 0 ? (
                    <EmptyState icon={ShoppingBag}>Este negocio no tiene pedidos registrados.</EmptyState>
                  ) : (
                    <>
                    <MobileList className="-my-4">
                      {orgOrders.map((order, index) => {
                        const [statusLabel, statusTone] = orderStatus(order.status);
                        const orderDate = new Date(order.created_at).toLocaleString('es-CL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
                        return (
                          <MobileRow key={order.id} first={index === 0} onClick={() => setSelectedOrder(order)} label={`Ver pedido ${order.order_number}`}
                            trailing={(
                              <div className="flex shrink-0 items-center gap-1">
                                <div className="text-right">
                                  <p className="text-[15px] font-semibold tabular-nums text-gray-950">{clp(order.total)}</p>
                                  <p className="mt-0.5 text-[11px] text-gray-500">{getPaymentMethod(order)}</p>
                                </div>
                                <ChevronRight className="size-5 text-gray-300" aria-hidden="true" />
                              </div>
                            )}>
                            <div className="flex items-center gap-2">
                              <span className="text-[15px] font-semibold text-gray-950">#{order.order_number}</span>
                              <Pill tone={statusTone}>{statusLabel}</Pill>
                            </div>
                            <p className="mt-0.5 text-[12px] leading-4 text-gray-500">
                              {order.customer_name || 'Cliente'} · <span className="capitalize">{order.order_type}</span>{order.delivery_type === 'delivery' ? ' · Despacho' : ' · Retiro'} · {orderDate}
                            </p>
                          </MobileRow>
                        );
                      })}
                    </MobileList>
                    <DataTable className="-mt-6" columns={[{ label: 'Número' }, { label: 'Cliente' }, { label: 'Origen / Entrega' }, { label: 'Fecha' }, { label: 'Total', align: 'right' }, { label: 'Estado' }, { label: 'Acción', srOnly: true }]}>
                      {orgOrders.map((order) => {
                        const [statusLabel, statusTone] = orderStatus(order.status);
                        const klapReference = order.payments?.find((p) => p.reference_code)?.reference_code;
                        const orderDate = new Date(order.created_at).toLocaleString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
                        return (
                          <tr key={order.id} onClick={() => setSelectedOrder(order)} className={cn(rowClass, 'cursor-pointer')}>
                            <td className={cn(cell('first'), 'font-semibold text-gray-950')}>#{order.order_number}</td>
                            <td className={cn(cell(), 'text-gray-700')}>{order.customer_name || 'Cliente'}</td>
                            <td className={cn(cell(), 'text-gray-500')}>
                              <span className="capitalize">{order.order_type}</span> · {order.delivery_type === 'delivery' ? 'Despacho' : 'Retiro'}
                            </td>
                            <td className={cn(cell(), 'text-[13px] tabular-nums text-gray-500')}>{orderDate}</td>
                            <td className={cell(null, 'right')}>
                              <div className="font-semibold tabular-nums text-gray-950">{clp(order.total)}</div>
                              <div className="mt-0.5 text-[12px] text-gray-500" title={klapReference ? `Klap ID: ${klapReference}` : undefined}>{getPaymentMethod(order)}</div>
                            </td>
                            <td className={cell()}><Pill tone={statusTone}>{statusLabel}</Pill></td>
                            <td className={cell('last', 'right')}>
                              <IconButton type="button" onClick={(e) => { e.stopPropagation(); setSelectedOrder(order); }} label={`Ver pedido ${order.order_number}`} className="text-gray-950">
                                <Eye className="size-4" aria-hidden="true" />
                              </IconButton>
                            </td>
                          </tr>
                        );
                      })}
                    </DataTable>
                    </>
                  )}
                </div>
              )}

              {/* Overview */}
              {detailTab === 'overview' && (
                <div className="space-y-6">
                  <div>
                    <h3 className="text-[20px] font-semibold tracking-[-0.01em] text-gray-950">Resumen del negocio</h3>
                    <p className="mt-0.5 text-[13px] text-gray-500">Actividad acumulada y estado de acceso de {selectedOrganization.name}.</p>
                  </div>

                  <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {[
                      { label: 'Ventas totales', value: `$${Math.round(selectedOrganization.totalSales || 0).toLocaleString('es-CL')}` },
                      { label: 'Órdenes', value: Number(selectedOrganization.orderCount || 0).toLocaleString('es-CL') },
                      { label: 'Visitas últimos 30 días', value: (selectedOrganization.visits30d || 0).toLocaleString('es-CL') },
                    ].map((metric) => (
                      <div key={metric.label} className="rounded-2xl bg-[#f5f5f7] p-4 sm:p-5">
                        <dt className="text-[13px] font-medium text-gray-500">{metric.label}</dt>
                        <dd className="mt-2 truncate text-[26px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-gray-950 md:text-[30px]">{metric.value}</dd>
                      </div>
                    ))}
                  </dl>

                  <OrgFreeAccess key={selectedOrganization.id} organizationId={selectedOrganization.id} />
                  <OrgResumeSubscription key={`resume-${selectedOrganization.id}`} organizationId={selectedOrganization.id} />
                  <OrgFlowStatus key={`flow-${selectedOrganization.id}`} organizationId={selectedOrganization.id} />
                </div>
              )}

              {/* Branding */}
              {detailTab === 'branding' && (
                <OrgBrandingTab
                  organizationId={selectedOrganization.id}
                  onSaved={(updated) => {
                    setSelectedOrganization((prev) => ({
                      ...prev,
                      name: updated.name,
                      slug: updated.slug,
                      logoUrl: updated.logo_url || null,
                      coverUrl: updated.cover_url || null,
                      coverIsVideo: updated.cover_is_video === true,
                      description: updated.description || '',
                      forceClosed: updated.force_closed === true,
                      closedMessage: updated.closed_message || '',
                    }));
                    setOrganizations((prev) => prev.map((o) => o.id === selectedOrganization.id
                      ? {
                        ...o,
                        name: updated.name,
                        slug: updated.slug,
                        logoUrl: updated.logo_url || null,
                        coverUrl: updated.cover_url || null,
                        coverIsVideo: updated.cover_is_video === true,
                        description: updated.description || '',
                        forceClosed: updated.force_closed === true,
                        closedMessage: updated.closed_message || '',
                      }
                      : o));
                  }}
                />
              )}

              {/* Hours */}
              {detailTab === 'hours' && (
                <OrgHoursTab organizationId={selectedOrganization.id} />
              )}

              {/* Users */}
              {detailTab === 'users' && (
                <div className="space-y-4">
                  {/* Crear vendedor con PIN */}
                  {!showCreateSeller ? (
                    <Button size="sm" onClick={() => { setShowCreateSeller(true); setCreatedPin(null); }}>
                      <Plus className="size-4" aria-hidden="true" /> Crear vendedor (PIN)
                    </Button>
                  ) : (
                    <div className="space-y-3 rounded-2xl bg-[#f5f5f7] p-4 md:p-5">
                      <p className="text-[15px] font-semibold text-gray-950">Nuevo vendedor para {selectedOrganization.name}</p>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <input
                          value={newSellerName}
                          onChange={(e) => setNewSellerName(e.target.value)}
                          placeholder="Nombre (ej: María)"
                          aria-label="Nombre del vendedor"
                          className="h-11 rounded-xl bg-white px-4 text-[15px] outline-none ring-1 ring-black/[0.08] focus:ring-2 focus:ring-black"
                        />
                        <input
                          value={newSellerEmail}
                          onChange={(e) => setNewSellerEmail(e.target.value)}
                          placeholder="Email (ej: maria@local.cl)"
                          aria-label="Email del vendedor"
                          type="email"
                          className="h-11 rounded-xl bg-white px-4 text-[15px] outline-none ring-1 ring-black/[0.08] focus:ring-2 focus:ring-black"
                        />
                      </div>
                      <div className="flex gap-2">
                        <Button size="sm" onClick={handleCreateSeller} disabled={staffBusy === 'create' || !newSellerEmail.trim()}>
                          {staffBusy === 'create' ? 'Creando…' : 'Crear y generar PIN'}
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setShowCreateSeller(false)}>
                          Cancelar
                        </Button>
                      </div>
                    </div>
                  )}
                  {createdPin && (
                    <div className="flex flex-col justify-between gap-2 rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-200 sm:flex-row sm:items-center">
                      <p className="text-sm text-amber-900">
                        <span className="font-semibold">PIN de un solo uso{createdPin.email ? ` para ${createdPin.email}` : ''}:</span>{' '}
                        <span className="text-2xl font-black tabular-nums tracking-[0.3em]">{createdPin.pin}</span>
                        <span className="mt-1 block text-xs">Entrégalo ahora: no se volverá a mostrar. El vendedor deberá cambiarlo al ingresar.</span>
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => { navigator.clipboard.writeText(createdPin.pin); toast.success('PIN copiado'); }}
                      >
                        <Copy className="size-4" aria-hidden="true" /> Copiar
                      </Button>
                    </div>
                  )}

                  {orgUsers.length === 0 && <EmptyState icon={User}>No hay usuarios en esta organización.</EmptyState>}

                  <MobileList className="-mb-4">
                    {orgUsers.map((user, index) => {
                      const isSup = supremos.includes(user.id);
                      const busy = staffBusy === user.id;
                      return (
                        <MobileRow key={user.id} first={index === 0} dimmed={!user.isActive} leading={<UserInitial name={user.name} />}>
                          <p className="flex items-center gap-1.5 truncate text-[15px] font-semibold text-gray-950">{user.name} {isSup && <Shield className="size-3.5" aria-label="Super Admin" />}</p>
                          <p className="mt-0.5 text-[12px] text-gray-500">
                            {isSup ? 'Super Admin' : user.role} · {user.isActive ? 'Activo' : 'Desactivado'} · {shortDate(user.createdAt)}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            {!isSup && !['owner', 'admin'].includes(user.rawRole) && (
                              <Button variant="outline" size="sm" onClick={() => handleResetPin(user.id)} disabled={busy}>
                                <KeyRound className="size-4" aria-hidden="true" />
                                Resetear PIN
                              </Button>
                            )}
                            <Button variant="outline" size="sm" onClick={() => handleToggleActive(user)} disabled={busy}>{user.isActive ? 'Desactivar' : 'Activar'}</Button>
                            <Button variant="ghost" size="sm" onClick={() => handleToggleSupremo(user)} disabled={busy}>{isSup ? 'Quitar Supremo' : 'Hacer Supremo'}</Button>
                          </div>
                        </MobileRow>
                      );
                    })}
                  </MobileList>

                  {orgUsers.length > 0 && (
                    <DataTable columns={[{ label: 'Usuario' }, { label: 'Rol' }, { label: 'Estado' }, { label: 'Registro' }, { label: 'Acciones', align: 'right' }]}>
                      {orgUsers.map((user) => {
                        const isSup = supremos.includes(user.id);
                        const busy = staffBusy === user.id;
                        return (
                          <tr key={user.id} className={cn(rowClass, !user.isActive && 'opacity-60')}>
                            <td className={cell('first')}>
                              <div className="flex items-center gap-3">
                                <UserInitial name={user.name} />
                                <span className="flex items-center gap-1.5 font-semibold text-gray-950">{user.name} {isSup && <Shield className="size-4" aria-label="Super Admin" />}</span>
                              </div>
                            </td>
                            <td className={cell()}>
                              <Pill tone={isSup ? 'purple' : user.rawRole === 'cashier' ? 'green' : 'blue'}>{isSup ? 'Super Admin' : user.role}</Pill>
                            </td>
                            <td className={cell()}>
                              <Pill tone={user.isActive ? 'green' : 'gray'}>{user.isActive ? 'Activo' : 'Desactivado'}</Pill>
                            </td>
                            <td className={cn(cell(), 'text-[13px] tabular-nums text-gray-500')}>{shortDate(user.createdAt)}</td>
                            <td className={cell('last')}>
                              <div className="flex items-center justify-end gap-1">
                                {!isSup && !['owner', 'admin'].includes(user.rawRole) && (
                                  <Button variant="outline" size="sm" onClick={() => handleResetPin(user.id)} disabled={busy} title="Resetear PIN">
                                    <KeyRound className="size-4" aria-hidden="true" />
                                    Resetear PIN
                                  </Button>
                                )}
                                <IconButton onClick={() => handleToggleActive(user)} disabled={busy} label={user.isActive ? 'Desactivar cuenta' : 'Activar cuenta'} className="text-gray-950 [&_svg]:size-5">
                                  {user.isActive ? <ToggleRight className="size-5" aria-hidden="true" /> : <ToggleLeft className="size-5" aria-hidden="true" />}
                                </IconButton>
                                <IconButton onClick={() => handleToggleSupremo(user)} disabled={busy} label={isSup ? 'Quitar Super Admin' : 'Otorgar Super Admin'} className="text-gray-950 [&_svg]:size-5">
                                  <Shield className="size-5" aria-hidden="true" />
                                </IconButton>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </DataTable>
                  )}
                </div>
              )}

              {/* Email marketing (solo lectura) */}
              {detailTab === 'marketing' && (
                <OrgMarketingTab organizationId={selectedOrganization.id} />
              )}

              {/* Reseñas (solo lectura) */}
              {detailTab === 'reviews' && (
                <OrgReviewsTab organizationId={selectedOrganization.id} organizationName={selectedOrganization.name} />
              )}

              {/* Klap Reconciliation Tab */}
              {detailTab === 'klap' && (
                <div className="animate-in fade-in">
                  <KlapReconciliationTab orders={orgOrders} onReconciled={() => fetchOrgOrders(selectedOrganization.id)} />
                </div>
              )}

              {/* Reports */}
              {detailTab === 'reports' && (
                <div>
                  {orgFeedbacks.length === 0 ? (
                    <EmptyState icon={MessageSquare}>Este negocio no tiene reportes de problemas.</EmptyState>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                      {orgFeedbacks.map((fb) => (
                        <article key={fb.id} className="flex flex-col overflow-hidden rounded-2xl bg-[#f5f5f7]">
                          {fb.imageUrl ? (
                            <a href={fb.imageUrl} target="_blank" rel="noreferrer" aria-label="Abrir la captura en otra pestaña"
                              className="group relative block aspect-[16/10] bg-gray-200 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-black">
                              <img src={fb.imageUrl} alt="Captura del reporte" className="size-full object-cover" />
                              <span className="absolute right-2 top-2 inline-flex items-center gap-1.5 rounded-full bg-white/90 px-2.5 py-1 text-[12px] font-semibold text-gray-950 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                                <ExternalLink className="size-3.5" aria-hidden="true" /> Abrir
                              </span>
                            </a>
                          ) : (
                            <p className="px-4 pt-4 text-[12px] font-medium text-gray-400">Sin captura</p>
                          )}
                          <div className="flex flex-1 flex-col p-4">
                            <span className="flex items-center gap-1.5 text-[12px] text-gray-500">
                              <Calendar className="size-3.5" aria-hidden="true" />
                              {shortDate(fb.createdAt)}
                            </span>
                            <p className="mt-2 text-[14px] leading-5 text-gray-800">{fb.description}</p>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Integrations */}
              {detailTab === 'integrations' && (
                <div className="space-y-4">
                  {/* WhatsApp Integration */}
                  <div className="overflow-hidden rounded-2xl bg-[#f5f5f7]">
                    <SettingsOptionRow
                      className="p-4 md:p-5"
                      title="WhatsApp"
                      description="Inbox de conversaciones"
                      icon={MessageCircle}
                      stackControl
                      control={(labelProps) => (<label className="flex items-center justify-between sm:justify-end gap-3 cursor-pointer select-none w-full sm:w-auto">
                                            <span className={`text-sm font-semibold ${selectedOrganization.whatsappInboxEnabled ? 'text-gray-900' : 'text-gray-400'}`}>
                                              Visible en el menú
                                            </span>
                                            <Switch {...labelProps}
                                              checked={selectedOrganization.whatsappInboxEnabled}
                                              onCheckedChange={async (checked) => {
                                                const toastId = toast.loading(checked ? 'Habilitando WhatsApp...' : 'Deshabilitando WhatsApp...');
                                                try {
                                                  const res = await supabase.functions.invoke('manage-inbox', {
                                                    body: { action: 'toggle', organization_id: selectedOrganization.id, enabled: checked }
                                                  });
                                                  if (res.error) throw res.error;
                                                  setSelectedOrganization(prev => ({ ...prev, whatsappInboxEnabled: checked }));
                                                  setOrganizations(prev => prev.map(o => o.id === selectedOrganization.id ? { ...o, whatsappInboxEnabled: checked } : o));
                                                  toast.success(checked ? 'WhatsApp habilitado' : 'WhatsApp deshabilitado', { id: toastId });
                                                } catch (err) {
                                                  console.error(err);
                                                  toast.error('Error al cambiar estado', { id: toastId });
                                                }
                                              }}
                                            />
                                          </label>)}
                    />
                    <div className="mx-4 flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] py-3 md:mx-5">
                      <div className="flex items-center gap-2 text-sm">
                        {selectedOrganization.whatsappInboxUrl ? (
                          <Pill tone="green">Inbox generado</Pill>
                        ) : (
                          <Pill tone="gray">Inbox no generado</Pill>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {!selectedOrganization.whatsappInboxUrl ? (
                          <Button
                            size="sm"
                            onClick={async () => {
                              const toastId = toast.loading('Generando inbox...');
                              try {
                                const res = await supabase.functions.invoke('manage-inbox', {
                                  body: { action: 'create', organization_id: selectedOrganization.id }
                                });
                                if (res.error) throw new Error(res.error.message || 'Error');
                                const embedUrl = res.data?.embed_url;
                                if (!embedUrl) throw new Error('No se recibió la URL');
                                setSelectedOrganization(prev => ({ ...prev, whatsappInboxUrl: embedUrl, whatsappInboxEnabled: true }));
                                setOrganizations(prev => prev.map(o => o.id === selectedOrganization.id ? { ...o, whatsappInboxUrl: embedUrl, whatsappInboxEnabled: true } : o));
                                toast.success('Inbox generado', { id: toastId });
                              } catch (err) {
                                toast.error(err.message, { id: toastId });
                              }
                            }}
                          >
                            Generar Inbox
                          </Button>
                        ) : (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={async () => {
                              if (!confirm('¿Revocar acceso al Inbox?')) return;
                              const toastId = toast.loading('Revocando inbox...');
                              try {
                                const res = await supabase.functions.invoke('manage-inbox', {
                                  body: { action: 'revoke', organization_id: selectedOrganization.id }
                                });
                                if (res.error) throw res.error;
                                setSelectedOrganization(prev => ({ ...prev, whatsappInboxUrl: null, whatsappInboxEnabled: false }));
                                setOrganizations(prev => prev.map(o => o.id === selectedOrganization.id ? { ...o, whatsappInboxUrl: null, whatsappInboxEnabled: false } : o));
                                toast.success('Inbox revocado', { id: toastId });
                              } catch (err) {
                                toast.error('Error al revocar', { id: toastId });
                              }
                            }}
                            className="border-red-200 bg-white text-red-600 hover:bg-red-50"
                          >
                            Revocar
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Uber Direct Integration */}
                  <div className="overflow-hidden rounded-2xl bg-[#f5f5f7]">
                    <SettingsOptionRow
                      className="p-4 md:p-5"
                      title="Uber Direct"
                      description="Delivery a través de Uber"
                      icon={Globe}
                      stackControl
                      control={(labelProps) => (<label className="flex items-center justify-between sm:justify-end gap-3 cursor-pointer select-none w-full sm:w-auto">
                                            <span className={`text-sm font-semibold ${selectedOrganization.uberEnabled ? 'text-gray-900' : 'text-gray-400'}`}>
                                              Visible en el menú
                                            </span>
                                            <Switch {...labelProps}
                                              checked={selectedOrganization.uberEnabled}
                                              onCheckedChange={async (checked) => {
                                                const toastId = toast.loading(checked ? 'Habilitando Uber Direct...' : 'Deshabilitando Uber Direct...');
                                                try {
                                                  const { error } = await supabase
                                                    .from('organizations')
                                                    .update({ uber_enabled: checked })
                                                    .eq('id', selectedOrganization.id);
                                                  if (error) throw error;
                                                  setSelectedOrganization(prev => ({ ...prev, uberEnabled: checked }));
                                                  setOrganizations(prev => prev.map(o => o.id === selectedOrganization.id ? { ...o, uberEnabled: checked } : o));
                                                  toast.success(checked ? 'Uber Direct habilitado' : 'Uber Direct deshabilitado', { id: toastId });
                                                } catch (err) {
                                                  console.error(err);
                                                  toast.error('Error al actualizar', { id: toastId });
                                                }
                                              }}
                                            />
                                          </label>)}
                    />
                    <div className="mx-4 flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] py-3 md:mx-5">
                      <div className="flex items-center gap-2 text-sm">
                        {selectedOrganization.uberClientId && selectedOrganization.uberCustomerId ? (
                          <Pill tone="green">Conectado</Pill>
                        ) : (
                          <Pill tone="amber">Sin conexión</Pill>
                        )}
                      </div>
                      <div className="text-xs text-gray-500">
                        {selectedOrganization.uberClientId ? (
                          <>Client ID: <span className="font-mono">{selectedOrganization.uberClientId}</span></>
                        ) : (
                          'Credenciales no configuradas'
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Dine-In Mode Integration */}
                  <div className="overflow-hidden rounded-2xl bg-[#f5f5f7]">
                    <SettingsOptionRow
                      className="p-4 md:p-5"
                      title="Modo Salón (Mesas)"
                      description="Permite gestionar mesas y sectores en el POS"
                      icon={Store}
                      stackControl
                      control={(labelProps) => (<label className="flex items-center justify-between sm:justify-end gap-3 cursor-pointer select-none w-full sm:w-auto">
                                            <span className={`text-sm font-semibold ${selectedOrganization.dineInEnabled ? 'text-gray-900' : 'text-gray-400'}`}>
                                              Habilitado
                                            </span>
                                            <Switch {...labelProps}
                                              checked={selectedOrganization.dineInEnabled}
                                              onCheckedChange={async (checked) => {
                                                const toastId = toast.loading(checked ? 'Habilitando modo mesas...' : 'Deshabilitando modo mesas...');
                                                try {
                                                  const { error } = await supabase
                                                    .from('organizations')
                                                    .update({ dine_in_enabled: checked })
                                                    .eq('id', selectedOrganization.id);
                                                  if (error) throw error;
                                                  setSelectedOrganization(prev => ({ ...prev, dineInEnabled: checked }));
                                                  setOrganizations(prev => prev.map(o => o.id === selectedOrganization.id ? { ...o, dineInEnabled: checked } : o));
                                                  toast.success(checked ? 'Modo mesas habilitado' : 'Modo mesas deshabilitado', { id: toastId });
                                                } catch (err) {
                                                  console.error(err);
                                                  toast.error('Error al actualizar', { id: toastId });
                                                }
                                              }}
                                            />
                                          </label>)}
                    />
                  </div>
                </div>
              )}

              {/* Products */}
              {detailTab === 'products' && (
                <div className="space-y-4">
                  <TabIntro
                    title="Productos del catálogo"
                    description="Abre el editor completo de cada producto, con la misma interfaz que usa la tienda."
                    actions={(
                      <>
                        <Button variant="outline" onClick={() => setIsAIImportOpen(true)}>
                          <Sparkles className="size-4" aria-hidden="true" /> Importar menú con IA
                        </Button>
                        <Button onClick={openNewProductEditor}>
                          <Plus className="size-4" aria-hidden="true" /> Nuevo artículo
                        </Button>
                      </>
                    )}
                  />

                  {orgProducts.length === 0 && <EmptyState icon={PackageOpen}>No hay productos registrados en este negocio.</EmptyState>}

                  <MobileList className="-mb-4">
                    {orgProducts.map((prod, index) => (
                      <MobileRow key={prod.id} first={index === 0}
                        leading={<Thumb src={prod.product_images?.[0]?.url} alt={prod.name} fallback={<ProductImageFallback logoUrl={selectedOrganization?.logoUrl} alt={prod.name} className="size-11 shrink-0 rounded-xl" />} />}>
                        <div className="flex items-center gap-2">
                          <p className="min-w-0 truncate text-[15px] font-semibold text-gray-950">{prod.name}</p>
                          <Pill tone={prod.status === 'available' ? 'green' : 'gray'}>{prod.status === 'available' ? 'Disponible' : prod.status}</Pill>
                        </div>
                        <p className="mt-0.5 text-[12px] tabular-nums text-gray-500">{prod.sku || 'Sin SKU'} · {clp(prod.base_price)}</p>
                        <div className="mt-2 flex gap-1.5">
                          <Button variant="outline" size="sm" onClick={() => openFullProductEditor(prod.id)}>
                            <Pencil className="size-4" aria-hidden="true" /> Editar
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => setEditingProductId(prod.id)}>Rápido</Button>
                        </div>
                      </MobileRow>
                    ))}
                  </MobileList>

                  {orgProducts.length > 0 && (
                    <DataTable columns={[{ label: 'Producto' }, { label: 'SKU' }, { label: 'Precio base', align: 'right' }, { label: 'Estado' }, { label: 'Acción', srOnly: true }]}>
                      {orgProducts.map((prod) => (
                        <tr key={prod.id} className={rowClass}>
                          <td className={cell('first')}>
                            <div className="flex items-center gap-3">
                              <Thumb src={prod.product_images?.[0]?.url} alt={prod.name} className="size-10"
                                fallback={<ProductImageFallback logoUrl={selectedOrganization?.logoUrl} alt={prod.name} className="size-10 shrink-0 rounded-xl" />} />
                              <span className="font-semibold text-gray-950">{prod.name}</span>
                            </div>
                          </td>
                          <td className={cn(cell(), 'text-[13px] text-gray-500')}>{prod.sku || '—'}</td>
                          <td className={cn(cell(null, 'right'), 'font-medium tabular-nums text-gray-950')}>{clp(prod.base_price)}</td>
                          <td className={cell()}><Pill tone={prod.status === 'available' ? 'green' : 'gray'}>{prod.status === 'available' ? 'Disponible' : prod.status}</Pill></td>
                          <td className={cell('last')}>
                            <div className="flex items-center justify-end gap-1">
                              <Button variant="outline" size="sm" onClick={() => openFullProductEditor(prod.id)}
                                title="Abrir el editor completo, igual que la tienda (variantes, ingredientes, imagen, combos, receta)">
                                <Pencil className="size-4" aria-hidden="true" /> Editar
                              </Button>
                              <Button variant="ghost" size="sm" onClick={() => setEditingProductId(prod.id)}
                                title="Edición rápida (nombre, precio, SKU, categoría y estado)">
                                Rápido
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </DataTable>
                  )}
                </div>
              )}

              {/* Categories */}
              {detailTab === 'categories' && (
                <div className="space-y-4">
                  <TabIntro
                    title="Categorías del negocio"
                    description="Abre el editor completo de cada categoría, con la misma interfaz que usa la tienda."
                    actions={(
                      <>
                        <Button variant="outline" onClick={() => selectedOrganization?.id && fetchOrgCategories(selectedOrganization.id)} disabled={loadingCategories}>
                          <RefreshCw className={cn('size-4', loadingCategories && 'animate-spin motion-reduce:animate-none')} aria-hidden="true" /> Recargar
                        </Button>
                        <Button onClick={openNewCategoryEditor}>
                          <Plus className="size-4" aria-hidden="true" /> Nueva categoría
                        </Button>
                      </>
                    )}
                  />
                  {loadingCategories ? (
                    <div className="flex justify-center py-14"><Loader2 className="size-6 animate-spin text-gray-400" aria-label="Cargando categorías" /></div>
                  ) : (
                    <>
                    {orgCategories.length === 0 && <EmptyState icon={Tags}>No hay categorías registradas en este negocio.</EmptyState>}

                    <MobileList className="-mb-4">
                      {orgCategories.map((cat, index) => (
                        <MobileRow key={cat.id} first={index === 0} dimmed={!cat.is_active}
                          leading={<Thumb src={cat.image_url} alt={cat.name} fallback={<span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[#f5f5f7]"><Tags className="size-5 text-gray-950" aria-hidden="true" /></span>} />}>
                          <div className="flex items-center justify-between gap-3">
                            <p className="min-w-0 truncate text-[15px] font-semibold text-gray-950">{cat.name}</p>
                            <Switch aria-label={`Categoría ${cat.name} activa`} checked={cat.is_active} onCheckedChange={(checked) => toggleOrgCategory(cat, checked)} />
                          </div>
                          <p className="mt-0.5 text-[12px] text-gray-500">
                            <span className="font-semibold tabular-nums text-gray-950">{cat.product_count || 0}</span>{' '}
                            {(cat.product_count || 0) === 1 ? 'artículo' : 'artículos'} · {cat.is_active ? 'Activa' : 'Inactiva'}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            <Button variant="outline" size="sm" onClick={() => openFullCategoryEditor(cat.id)}>
                              <Pencil className="size-4" aria-hidden="true" /> Editar
                            </Button>
                            <Button variant="ghost" size="sm" onClick={() => duplicateOrgCategory(cat)}>
                              <Copy className="size-4" aria-hidden="true" /> Duplicar
                            </Button>
                            <IconButton onClick={() => deleteOrgCategory(cat)} label={`Eliminar ${cat.name}`} className="ml-auto text-red-600 hover:bg-red-50">
                              <Trash2 className="size-4" aria-hidden="true" />
                            </IconButton>
                          </div>
                        </MobileRow>
                      ))}
                    </MobileList>

                    {orgCategories.length > 0 && (
                      <DataTable columns={[{ label: 'Categoría' }, { label: 'Artículos', align: 'right' }, { label: 'Estado' }, { label: 'Acción', srOnly: true }]}>
                        {orgCategories.map((cat) => (
                          <tr key={cat.id} className={rowClass}>
                            <td className={cell('first')}>
                              <div className="flex items-center gap-3">
                                <Thumb src={cat.image_url} alt={cat.name} className="size-10"
                                  fallback={<span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#f5f5f7]"><Tags className="size-4 text-gray-950" aria-hidden="true" /></span>} />
                                <span className="font-semibold text-gray-950">{cat.name}</span>
                              </div>
                            </td>
                            <td className={cn(cell(null, 'right'), 'text-gray-500')}>
                              <span className="font-semibold tabular-nums text-gray-950">{cat.product_count || 0}</span>{' '}
                              {(cat.product_count || 0) === 1 ? 'artículo' : 'artículos'}
                            </td>
                            <td className={cell()}>
                              <div className="flex items-center gap-2">
                                <Switch aria-label={`Categoría ${cat.name} activa`} checked={cat.is_active} onCheckedChange={(checked) => toggleOrgCategory(cat, checked)} />
                                <Pill tone={cat.is_active ? 'green' : 'gray'}>{cat.is_active ? 'Activa' : 'Inactiva'}</Pill>
                              </div>
                            </td>
                            <td className={cell('last')}>
                              <div className="flex items-center justify-end gap-1">
                                <Button variant="outline" size="sm" onClick={() => openFullCategoryEditor(cat.id)}
                                  title="Abrir el editor completo, igual que la tienda (nombre, artículos, canales)">
                                  <Pencil className="size-4" aria-hidden="true" /> Editar
                                </Button>
                                <Button variant="ghost" size="sm" onClick={() => duplicateOrgCategory(cat)} title="Duplicar categoría">
                                  <Copy className="size-4" aria-hidden="true" /> Duplicar
                                </Button>
                                <Button variant="destructive" size="sm" onClick={() => deleteOrgCategory(cat)} title="Eliminar categoría">
                                  <Trash2 className="size-4" aria-hidden="true" /> Eliminar
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </DataTable>
                    )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <AIImportModal 
        isOpen={isAIImportOpen} 
        onClose={() => setIsAIImportOpen(false)} 
        onSuccess={() => {
          if (selectedOrganization) fetchProducts();
        }}
        organizationId={selectedOrganization?.id}
      />

      <EditProductModal
        isOpen={!!editingProductId}
        onClose={() => setEditingProductId(null)}
        onSuccess={() => {
          if (selectedOrganization) fetchProducts();
        }}
        productId={editingProductId}
        organizationId={selectedOrganization?.id}
      />

      {/* Order Detail Modal */}
      <OrderDetailModal
        isOpen={!!selectedOrder}
        onClose={() => setSelectedOrder(null)}
        order={selectedOrder}
        organization={selectedOrganization}
        canCancel={false}
        userRole="superadmin"
      />

      {/* Confirmación de envío de bienvenida */}
      <Modal
        isOpen={!!welcomeTarget}
        onClose={() => setWelcomeTarget(null)}
        title="Enviar email de bienvenida"
        maxWidth="max-w-md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setWelcomeTarget(null)}>
              Cancelar
            </Button>
            <Button
              disabled={sendingWelcomeId === welcomeTarget?.id}
              onClick={() => handleSendWelcome(welcomeTarget)}
            >
              {sendingWelcomeId === welcomeTarget?.id ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                'Enviar'
              )}
            </Button>
          </div>
        }
      >
        <p className="text-sm text-gray-600 leading-relaxed">
          Se enviará el email de bienvenida al dueño de{' '}
          <span className="font-bold text-gray-900">{welcomeTarget?.name}</span>{' '}
          con los primeros pasos para poner su tienda en marcha. ¿Continuar?
        </p>
      </Modal>
    </div>
  );
};

export default SuperAdminView;
