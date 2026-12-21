import { SettingsOptionRow } from '@/components/ui/SettingsOptionRow';
import React, { useState, useEffect } from 'react';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import {
  getFirstOrganizationId,
  getOrganizationDetails,
  updateOrganizationDetails
} from '../services/organizationService';
import { getAccessToken, createQuote, createDelivery, getDelivery, cancelDelivery, checkMode, TEST_LOCATIONS } from '../services/uberDirectService';
import { Truck, Globe, CheckCircle2, XCircle, ExternalLink, Trash2, Plus, MousePointer2 } from 'lucide-react';
import { ButtonSpinner } from '@/components/ui/Spinner';
import { SettingsPage, SettingsSaveBar, SettingsLoading } from '@/components/settings/SettingsPrimitives';
import { saveInstantly } from '@/components/settings/settingsSave';
import DeliveryMap from '../components/admin/DeliveryMap';
import Modal from '../components/ui/Modal';
import { geocodeAddress } from '../utils/geo';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { toast } from 'sonner';

const MODES = [
  { value: 'own', label: 'Delivery propio', icon: Truck, desc: 'Tus propios repartidores gestionan las entregas.' },
  { value: 'uber_direct', label: 'Uber Direct', icon: Globe, desc: 'Usa la red de repartidores de Uber para las entregas.' },
];

// Montos en pesos: se escriben solo con dígitos ("12.490" = 12490, el punto es de miles)
// y el campo puede quedar vacío mientras se edita.
const moneyDigits = (text) => String(text).replace(/\D/g, '').replace(/^0+(?=\d)/, '');
const moneyDisplay = (value) => (value === '' || value == null ? '' : Number(value).toLocaleString('es-CL'));

const SNAPSHOT_KEYS = ['store_lat', 'store_lng', 'delivery_polygon', 'delivery_fee', 'delivery_min_order', 'uber_client_id', 'uber_client_secret', 'uber_customer_id'];

const buildSnapshot = (data, zones, info) => ({
  data: Object.fromEntries(SNAPSHOT_KEYS.map((key) => [key, data[key]])),
  zones,
  info,
});

const DeliverySettingsView = () => {
  useDocumentTitle('Delivery');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [orgId, setOrgId] = useState(null);
  // Borrador: lo que se guarda con la barra «Guardar cambios». Los switches se guardan al instante.
  const [savedSnapshot, setSavedSnapshot] = useState(null);

  const [generalAddress, setGeneralAddress] = useState('');

  const [uberEnabled, setUberEnabled] = useState(true);

  // Navegación por método: 'own' | 'uber_direct'
  const [activeTab, setActiveTab] = useState('own');

  const [deliveryData, setDeliveryData] = useState({
    delivery_enabled: false,
    delivery_mode: 'own',
    delivery_modes: ['own'],
    store_lat: null,
    store_lng: null,
    delivery_polygon: [],
    delivery_fee: 0,
    delivery_min_order: 0,
    uber_client_id: '',
    uber_client_secret: '',
    uber_customer_id: '',
  });

  const [deliveryInfo, setDeliveryInfo] = useState('');

  const [deliveryZones, setDeliveryZones] = useState([]);
  const [showZoneModal, setShowZoneModal] = useState(false);
  const [editingZone, setEditingZone] = useState(null);
  const [drawingZoneId, setDrawingZoneId] = useState(null);

  const [testResult, setTestResult] = useState(null);
  const [testing, setTesting] = useState(false);

  const [modeInfo, setModeInfo] = useState(null);
  const [modeChecking, setModeChecking] = useState(false);

  const [deliveryResult, setDeliveryResult] = useState(null);
  const [creatingDelivery, setCreatingDelivery] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const id = await getFirstOrganizationId();
      if (id) {
        setOrgId(id);
        const orgData = await getOrganizationDetails(id);

        setGeneralAddress(orgData.address || '');

        let initialLat = orgData.store_lat || null;
        let initialLng = orgData.store_lng || null;
        let didAutoCenter = false;

        if (!initialLat && orgData.address) {
          const coords = await geocodeAddress(orgData.address);
          if (coords) {
            initialLat = coords.lat;
            initialLng = coords.lng;
            didAutoCenter = true;
          }
        }

        const rawSettings = orgData.settings || {};
        const uberAllowed = orgData.uber_enabled !== false;
        setUberEnabled(uberAllowed);
        setDeliveryInfo(rawSettings.delivery_info || '');

        // Triple modo: delivery_modes es la fuente de verdad; fallback legacy delivery_mode
        // solo cuando la columna aún no existe (undefined). Un arreglo vacío [] significa
        // ambos métodos apagados y se respeta. Si Uber está bloqueado por super-admin,
        // se excluye 'uber_direct' de los modos iniciales.
        const initialModes = (() => {
          if (Array.isArray(orgData.delivery_modes)) {
            const allowed = orgData.delivery_modes.filter(m => m === 'own' || m === 'uber_direct');
            return uberAllowed ? allowed : allowed.filter(m => m !== 'uber_direct');
          }
          return [(!uberAllowed && orgData.delivery_mode === 'uber_direct' ? 'own' : (orgData.delivery_mode || 'own'))];
        })();

        setDeliveryData({
          delivery_enabled: orgData.delivery_enabled || false,
          delivery_mode: !uberAllowed && orgData.delivery_mode === 'uber_direct' ? 'own' : (orgData.delivery_mode || 'own'),
          delivery_modes: initialModes,
          store_lat: initialLat,
          store_lng: initialLng,
          delivery_polygon: orgData.delivery_polygon || [],
          delivery_fee: orgData.delivery_fee || 0,
          delivery_min_order: orgData.delivery_min_order || 0,
          raw_settings: rawSettings,
          uber_client_id: orgData.uber_client_id || '',
          uber_client_secret: orgData.uber_client_secret || '',
          uber_customer_id: orgData.uber_customer_id || '',
        });
        // Pestaña inicial: Uber solo si es el único modo activo; si no, propio
        setActiveTab(initialModes.length === 1 && initialModes[0] === 'uber_direct' && uberAllowed ? 'uber_direct' : 'own');

        let loadedZones = (orgData.delivery_zones?.length ? orgData.delivery_zones : rawSettings.delivery_zones) || [];
        // Si el usuario ya tenía una zona/polígono o tarifa configurada previamente, migrarlo como Zona 1
        if (loadedZones.length === 0 && (orgData.delivery_polygon?.length > 0 || orgData.delivery_fee > 0)) {
          loadedZones = [{
            id: 'zone-legacy-1',
            name: 'Zona 1 - Principal',
            fee: orgData.delivery_fee || 0,
            min_order: orgData.delivery_min_order || 0,
            color: '#10B981',
            type: orgData.delivery_polygon?.length >= 3 ? 'polygon' : 'radius',
            radius_km: 5,
            polygon: orgData.delivery_polygon || [],
            is_active: true
          }];
        }
        setDeliveryZones(loadedZones);

        setSavedSnapshot(buildSnapshot({
          store_lat: didAutoCenter ? (orgData.store_lat || null) : initialLat,
          store_lng: didAutoCenter ? (orgData.store_lng || null) : initialLng,
          delivery_polygon: orgData.delivery_polygon || [],
          delivery_fee: orgData.delivery_fee || 0,
          delivery_min_order: orgData.delivery_min_order || 0,
          uber_client_id: orgData.uber_client_id || '',
          uber_client_secret: orgData.uber_client_secret || '',
          uber_customer_id: orgData.uber_customer_id || '',
        }, loadedZones, rawSettings.delivery_info || ''));
      }
    } catch (error) {
      console.error('Error loading settings:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveDelivery = async () => {
    if (!orgId) return;
    setSaving(true);
    try {
      const updatedSettings = {
        ...(deliveryData.raw_settings || {}),
        delivery_zones: deliveryZones,
        delivery_info: deliveryInfo,
      };

      // Se permite arreglo vacío: ambos métodos apagados (solo retiro en checkout).
      // delivery_mode legacy se conserva por compatibilidad.
      // delivery_enabled deriva de los switches por método (sin switch maestro).
      const modesToSave = (deliveryData.delivery_modes || [])
        .filter(m => m === 'own' || m === 'uber_direct');

      const basePayload = {
        delivery_enabled: modesToSave.length > 0,
        delivery_mode: modesToSave[0] || deliveryData.delivery_mode || 'own',
        store_lat: deliveryData.store_lat,
        store_lng: deliveryData.store_lng,
        delivery_polygon: deliveryData.delivery_polygon,
        delivery_fee: deliveryData.delivery_fee,
        delivery_min_order: deliveryData.delivery_min_order,
        settings: updatedSettings,
        uber_client_id: deliveryData.uber_client_id,
        uber_client_secret: deliveryData.uber_client_secret,
        uber_customer_id: deliveryData.uber_customer_id,
      };

      try {
        await updateOrganizationDetails(orgId, { ...basePayload, delivery_modes: modesToSave, delivery_zones: deliveryZones });
      } catch (colErr) {
        const msg = colErr?.message || '';
        if (/delivery_modes/i.test(msg)) {
          // Fallback: columna delivery_modes aún no existe (pre-migración 058)
          try {
            await updateOrganizationDetails(orgId, { ...basePayload, delivery_zones: deliveryZones });
          } catch {
            // Fallback: Si la columna delivery_zones aún no existe en DB, guardar en la columna settings
            await updateOrganizationDetails(orgId, basePayload);
          }
        } else {
          // Fallback: Si la columna delivery_zones aún no existe en DB, guardar en la columna settings
          await updateOrganizationDetails(orgId, basePayload);
        }
      }

      toast.success('Cambios guardados');
      setSavedSnapshot(currentSnapshot);
      setTestResult(null);
    } catch (error) {
      console.error('Error al guardar:', error);
      toast.error(`Error al guardar: ${error.message || error}`);
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    setModeInfo(null);
    try {
      const tokenRes = await getAccessToken(deliveryData.uber_client_id, deliveryData.uber_client_secret);
      const token = tokenRes.access_token;
      const cid = deliveryData.uber_customer_id;

      const quoteRes = await createQuote(cid, token, {
        pickup_address: JSON.stringify(TEST_LOCATIONS.pickup.address),
        dropoff_address: JSON.stringify(TEST_LOCATIONS.dropoff.address),
        pickup_latitude: TEST_LOCATIONS.pickup.lat,
        pickup_longitude: TEST_LOCATIONS.pickup.lng,
        dropoff_latitude: TEST_LOCATIONS.dropoff.lat,
        dropoff_longitude: TEST_LOCATIONS.dropoff.lng,
        pickup_phone_number: TEST_LOCATIONS.pickup.phone,
        dropoff_phone_number: TEST_LOCATIONS.dropoff.phone,
      });

      setTestResult({ success: true, fee: quoteRes.fee, currency: quoteRes.currency, token, cid });
    } catch (err) {
      setTestResult({ success: false, error: err.message });
    } finally {
      setTesting(false);
    }
  };

  const handleCheckMode = async () => {
    if (!testResult?.token) return;
    setModeChecking(true);
    setModeInfo(null);
    try {
      const result = await checkMode(testResult.cid, testResult.token);
      setModeInfo(result);
    } catch (err) {
      setModeInfo({ error: err.message });
    } finally {
      setModeChecking(false);
    }
  };

  const handleCreateTestDelivery = async () => {
    setCreatingDelivery(true);
    setDeliveryResult(null);
    try {
      const tokenRes = await getAccessToken(deliveryData.uber_client_id, deliveryData.uber_client_secret);
      const token = tokenRes.access_token;
      const cid = deliveryData.uber_customer_id;

      const p = TEST_LOCATIONS.pickup;
      const d = TEST_LOCATIONS.dropoff;

      const quoteRes = await createQuote(cid, token, {
        pickup_address: JSON.stringify(p.address),
        dropoff_address: JSON.stringify(d.address),
        pickup_latitude: p.lat,
        pickup_longitude: p.lng,
        dropoff_latitude: d.lat,
        dropoff_longitude: d.lng,
        pickup_phone_number: p.phone,
        dropoff_phone_number: d.phone,
      });

      const deliveryRes = await createDelivery(cid, token, {
        quote_id: quoteRes.id,
        pickup_address: JSON.stringify(p.address),
        pickup_name: p.name,
        pickup_phone_number: p.phone,
        pickup_latitude: p.lat,
        pickup_longitude: p.lng,
        dropoff_address: JSON.stringify(d.address),
        dropoff_name: d.name,
        dropoff_phone_number: d.phone,
        dropoff_latitude: d.lat,
        dropoff_longitude: d.lng,
        manifest_items: [
          { name: 'Caja de prueba', quantity: 1, weight: 10 },
        ],
      });

      setDeliveryResult({ delivery: deliveryRes, token, cid });
    } catch (err) {
      setDeliveryResult({ error: err.message });
    } finally {
      setCreatingDelivery(false);
    }
  };

  const handleCheckStatus = async () => {
    if (!deliveryResult?.delivery?.id) return;
    setCheckingStatus(true);
    try {
      const res = await getDelivery(deliveryResult.cid, deliveryResult.token, deliveryResult.delivery.id);
      setDeliveryResult(prev => ({ ...prev, delivery: res }));
    } catch (err) {
      toast.error('Error al obtener estado: ' + err.message);
    } finally {
      setCheckingStatus(false);
    }
  };

  const handleCancelDelivery = async () => {
    if (!deliveryResult?.delivery?.id) return;
    setCancelling(true);
    try {
      await cancelDelivery(deliveryResult.cid, deliveryResult.token, deliveryResult.delivery.id);
      const res = await getDelivery(deliveryResult.cid, deliveryResult.token, deliveryResult.delivery.id);
      setDeliveryResult(prev => ({ ...prev, delivery: res }));
    } catch (err) {
      toast.error('Error al cancelar: ' + err.message);
    } finally {
      setCancelling(false);
    }
  };

  // ── Navegación por método + encendido/apagado por sección ──
  const activeModes = deliveryData.delivery_modes || [];
  const isOwnActive = activeModes.includes('own');
  const isUberActive = activeModes.includes('uber_direct');
  const lockedUber = !uberEnabled;

  const toggleMode = (mode, enabled) => {
    if (mode === 'uber_direct' && lockedUber && enabled) return;
    const previous = deliveryData;
    const next = enabled
      ? [...new Set([...activeModes, mode])]
      : activeModes.filter(m => m !== mode);
    const patch = { delivery_modes: next, delivery_mode: next[0] || deliveryData.delivery_mode || 'own' };
    setDeliveryData((prev) => ({ ...prev, ...patch }));
    if (mode === 'uber_direct' && !enabled) setTestResult(null);
    saveInstantly(async () => {
      try {
        await updateOrganizationDetails(orgId, { ...patch, delivery_enabled: next.length > 0 });
      } catch (error) {
        // Fallback pre-migración 058: la columna delivery_modes aún no existe.
        if (!/delivery_modes/i.test(error?.message || '')) throw error;
        await updateOrganizationDetails(orgId, { delivery_mode: patch.delivery_mode, delivery_enabled: next.length > 0 });
      }
    }, {
      successMessage: `${mode === 'own' ? 'Delivery propio' : 'Uber Direct'} ${enabled ? 'activado' : 'desactivado'}`,
      onError: () => setDeliveryData(previous),
    });
  };

  // Switch de zona: se guarda al instante sobre las zonas ya guardadas (no publica ediciones pendientes).
  const toggleZoneActive = (zoneId, checked) => {
    setDeliveryZones((zones) => zones.map(z => z.id === zoneId ? { ...z, is_active: checked } : z));
    const isSaved = savedSnapshot?.zones.some(z => z.id === zoneId);
    if (!isSaved) return;
    const savedZones = savedSnapshot.zones.map(z => z.id === zoneId ? { ...z, is_active: checked } : z);
    saveInstantly(async () => {
      const settings = { ...(deliveryData.raw_settings || {}), delivery_zones: savedZones, delivery_info: savedSnapshot.info };
      try {
        await updateOrganizationDetails(orgId, { delivery_zones: savedZones, settings });
      } catch {
        await updateOrganizationDetails(orgId, { settings });
      }
      setSavedSnapshot((prev) => ({ ...prev, zones: savedZones }));
    }, {
      successMessage: checked ? 'Zona activada' : 'Zona desactivada',
      onError: () => setDeliveryZones((zones) => zones.map(z => z.id === zoneId ? { ...z, is_active: !checked } : z)),
    });
  };

  const currentSnapshot = buildSnapshot(deliveryData, deliveryZones, deliveryInfo);
  const dirty = !!savedSnapshot && JSON.stringify(currentSnapshot) !== JSON.stringify(savedSnapshot);

  const handleDiscard = () => {
    if (!savedSnapshot) return;
    setDeliveryData((prev) => ({ ...prev, ...savedSnapshot.data }));
    setDeliveryZones(savedSnapshot.zones);
    setDeliveryInfo(savedSnapshot.info);
    setDrawingZoneId(null);
  };

  if (loading) {
    return (
      <SettingsLoading />
    );
  }

  return (
    <SettingsPage
      title="Delivery"
      description="Activa Delivery propio o Uber Direct. El cliente elige el método en el checkout."
    >
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6 md:p-8 space-y-6">

              <div className="grid grid-cols-2 gap-1 p-1 bg-gray-100 rounded-full" role="tablist" aria-label="Método de delivery">
                {MODES.map((mode) => {
                  const Icon = mode.icon;
                  const isUber = mode.value === 'uber_direct';
                  const locked = isUber && lockedUber;
                  const selected = activeTab === mode.value;
                  const enabled = isUber ? isUberActive : isOwnActive;
                  return (
                    <button
                      key={mode.value}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      disabled={locked}
                      onClick={() => setActiveTab(mode.value)}
                      title={locked ? 'Disponible solo con permiso del super admin' : mode.label}
                      className={`flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-full font-bold text-sm transition-all cursor-pointer ${
                        locked
                          ? 'text-gray-400 cursor-not-allowed'
                          : selected
                            ? 'bg-white text-gray-900 shadow-sm'
                            : 'text-gray-500 hover:text-gray-800'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{mode.label}</span>
                      <span className={`flex items-center gap-1.5 text-xs font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                        locked
                          ? 'bg-gray-200 text-gray-500'
                          : enabled
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-gray-200 text-gray-500'
                      }`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${locked ? 'bg-gray-400' : enabled ? 'bg-emerald-500' : 'bg-gray-400'}`} />
                        {locked ? 'Bloqueado' : enabled ? 'Activado' : 'Apagado'}
                      </span>
                    </button>
                  );
                })}
              </div>

                          {activeTab === 'own' && (
                <div className="pt-4 border-t border-gray-100">
<SettingsOptionRow
  className="pb-6 mb-6 border-b border-gray-100"
  title={<>Delivery propio <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${isOwnActive ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-200 text-gray-500'}`}>
                          {isOwnActive ? 'Activado' : 'Desactivado'}
                        </span></>}
  description="Tus propios repartidores gestionan las entregas. Apágalo para ofrecer solo Uber Direct o retiro."
  icon={Truck}
  control={(labelProps) => (
    <Switch {...labelProps}
      checked={isOwnActive}
      onCheckedChange={(checked) => toggleMode('own', checked)}
    />
  )}
/>
                  {isOwnActive ? (
                  <>
                  {/* Información que verán los clientes en checkout */}
                  <div className="space-y-2 mb-6">
                    <div>
                      <h3 className="text-sm font-semibold text-gray-900">Información del despacho</h3>
                      <p className="text-xs text-gray-500 mt-0.5">Este mensaje lo verán todos tus clientes al seleccionar Delivery.</p>
                    </div>
                    <textarea
                      rows={3}
                      value={deliveryInfo}
                      onChange={(e) => { setDeliveryInfo(e.target.value); }}
                      placeholder="Ej: Tu pedido llega en 30-45 minutos. Recíbelo en portería."
                      aria-label="Información del despacho"
                      className="w-full resize-y rounded-xl border border-gray-300 bg-white px-4 py-3 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-black"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-6">
                    
                    {/* Columna Izquierda: Listado de Zonas y Controles (col-span-5) */}
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-3 pb-3 border-b border-gray-100">
                        <div>
                          <h3 className="text-sm font-semibold text-gray-900">Zonas de delivery</h3>
                          <p className="text-xs text-gray-500 mt-0.5">
                            Configura tus tarifas por radio (km) o trazado.
                          </p>
                        </div>
                        <Button
                          type="button"
                          onClick={() => {
                            const colors = ['#10B981', '#3B82F6', '#F59E0B', '#8B5CF6', '#EC4899', '#EF4444'];
                            const nextColor = colors[deliveryZones.length % colors.length];
                            setEditingZone({
                              id: 'zone-' + Date.now(),
                              name: `Zona ${deliveryZones.length + 1}`,
                              fee: 1500,
                              min_order: 0,
                              color: nextColor,
                              type: 'radius',
                              radius_km: 3,
                              polygon: [],
                              is_active: true
                            });
                            setShowZoneModal(true);
                          }}
                          className="shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          Nueva zona
                        </Button>
                      </div>

                      {/* Tarjetas de Zonas */}
                      {deliveryZones.length === 0 ? (
                        <div className="p-6 text-center bg-gray-50 rounded-2xl border border-dashed border-gray-200">
                          <p className="text-sm font-semibold text-gray-600">Sin zonas de envío creadas.</p>
                          <p className="text-xs text-gray-400 mt-1">Usa «Nueva zona» para agregar tu primer sector de reparto.</p>
                        </div>
                      ) : (
                        <div className="divide-y divide-gray-100">
                          {deliveryZones.map((zone) => (
                            <div
                              key={zone.id}
                              className={`flex flex-wrap items-center justify-between gap-3 py-4 ${zone.is_active ? '' : 'opacity-60'}`}
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                <span
                                  className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/10"
                                  style={{ backgroundColor: zone.color || '#3b82f6' }}
                                />
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-semibold text-gray-900">{zone.name}</p>
                                  <p className="text-xs text-gray-500">Envío ${Number(zone.fee || 0).toLocaleString('es-CL')}</p>
                                </div>
                              </div>

                              <div className="flex shrink-0 items-center gap-2">
                                <Switch
                                  aria-label={`Zona ${zone.name} activa`}
                                  checked={zone.is_active !== false}
                                  onCheckedChange={(checked) => toggleZoneActive(zone.id, checked)}
                                />
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    if (drawingZoneId === zone.id) setDrawingZoneId(null);
                                    setDeliveryZones(deliveryZones.filter(z => z.id !== zone.id));
                                  }}
                                >
                                  Eliminar
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => {
                                    setEditingZone({ ...zone });
                                    setShowZoneModal(true);
                                  }}
                                >
                                  Editar
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Columna Derecha: Mapa Interactivo (col-span-7) */}
                    <div id="delivery-map-section" className="space-y-3 border-t border-gray-100 pt-6">
                      <div>
                        <h3 className="text-sm font-semibold text-gray-900">Mapa de cobertura</h3>
                        <p className="text-xs text-gray-500 mt-0.5">
                          Visualización interactiva de las zonas y trazado de polígonos.
                        </p>
                      </div>

                      {/* Banner de dibujo interactivo */}
                      {drawingZoneId && (() => {
                        const activeZone = deliveryZones.find(z => z.id === drawingZoneId);
                        if (!activeZone) return null;
                        return (
                          <div className="p-3.5 bg-amber-400 text-black rounded-2xl border border-amber-300 flex flex-wrap items-center justify-between gap-3 animate-in fade-in">
                            <div className="flex items-center gap-2 font-black text-sm">
                              <span className="w-3.5 h-3.5 rounded-full border border-black/30 shrink-0" style={{ backgroundColor: activeZone.color || '#3b82f6' }} />
                              <span>Modo dibujo: "{activeZone.name}" ({activeZone.polygon?.length || 0} ptos)</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setDeliveryZones(deliveryZones.map(z => z.id === drawingZoneId ? { ...z, polygon: [] } : z));
                                }}
                              >
                                <Trash2  aria-hidden="true" />
                                Limpiar
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => setDrawingZoneId(null)}
                              >
                                <CheckCircle2  aria-hidden="true" />
                                Finalizar
                              </Button>
                            </div>
                          </div>
                        );
                      })()}

                      <DeliveryMap
                        lat={deliveryData.store_lat}
                        lng={deliveryData.store_lng}
                        storeAddress={generalAddress}
                        polygon={drawingZoneId ? (deliveryZones.find(z => z.id === drawingZoneId)?.polygon || []) : (editingZone?.type === 'polygon' ? editingZone.polygon : [])}
                        zones={deliveryZones}
                        activeZoneId={drawingZoneId || editingZone?.id}
                        activeZoneColor={drawingZoneId ? deliveryZones.find(z => z.id === drawingZoneId)?.color : (editingZone?.color || null)}
                        isDrawingMode={!!drawingZoneId}
                        onLocationChange={(lat, lng) => {
                          setDeliveryData({ ...deliveryData, store_lat: lat, store_lng: lng });
                        }}
                        onPolygonChange={(polygon) => {
                          if (drawingZoneId) {
                            setDeliveryZones(deliveryZones.map(z => z.id === drawingZoneId ? { ...z, polygon } : z));
                          } else if (editingZone && editingZone.type === 'polygon') {
                            setEditingZone({ ...editingZone, polygon });
                          }
                        }}
                      />
                    </div>

                  </div>
                
                {/* Modal de Creación / Edición de Zona */}
                <Modal
                  isOpen={showZoneModal && !!editingZone}
                  onClose={() => {
                    setShowZoneModal(false);
                    setEditingZone(null);
                  }}
                  title={editingZone?.id?.startsWith('zone-') ? 'Nueva zona de delivery' : 'Editar zona de delivery'}
                  maxWidth="max-w-lg"
                  footer={
                    <div className="px-6 py-4 flex items-center justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setShowZoneModal(false);
                          setEditingZone(null);
                        }}
                      >
                        Cancelar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          if (!editingZone.name?.trim()) {
                            toast.error('Por favor ingresa un nombre para la zona.');
                            return;
                          }
                          // Los campos se editan como texto (para poder borrarlos); se guardan como número.
                          const zone = {
                            ...editingZone,
                            fee: Number(editingZone.fee) || 0,
                            min_order: Number(editingZone.min_order) || 0,
                            radius_km: Number(editingZone.radius_km) || 0,
                          };
                          if (zone.type === 'radius' && zone.radius_km <= 0) {
                            toast.error('Ingresa la distancia máxima de la zona.');
                            return;
                          }
                          const exists = deliveryZones.some(z => z.id === zone.id);
                          if (exists) {
                            setDeliveryZones(deliveryZones.map(z => z.id === zone.id ? zone : z));
                          } else {
                            setDeliveryZones([...deliveryZones, zone]);
                          }
                          setShowZoneModal(false);
                          setEditingZone(null);
                        }}
                      >
                        Aplicar zona
                      </Button>
                    </div>
                  }
                >
                  {editingZone && (
                  <div className="p-6 space-y-5">
                        <div>
                          <label className="mb-2 block text-sm font-medium text-gray-900">Nombre de la zona</label>
                          <input
                            type="text"
                            value={editingZone.name}
                            onChange={(e) => setEditingZone({ ...editingZone, name: e.target.value })}
                            className="h-11 w-full rounded-xl border border-gray-300 bg-white px-4 text-sm outline-none focus:ring-2 focus:ring-black"
                            placeholder="Ej: Zona 1 - Centro / Cercana"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="mb-2 block text-sm font-medium text-gray-900">Costo de envío ($)</label>
                            <input
                              type="text"
                              inputMode="numeric"
                              autoComplete="off"
                              value={moneyDisplay(editingZone.fee)}
                              onChange={(e) => setEditingZone({ ...editingZone, fee: moneyDigits(e.target.value) })}
                              className="h-11 w-full rounded-xl border border-gray-300 bg-white px-4 text-sm outline-none focus:ring-2 focus:ring-black"
                              placeholder="Ej: 1500"
                            />
                          </div>
                          <div>
                            <label className="mb-2 block text-sm font-medium text-gray-900">Monto mínimo ($)</label>
                            <input
                              type="text"
                              inputMode="numeric"
                              autoComplete="off"
                              value={moneyDisplay(editingZone.min_order)}
                              onChange={(e) => setEditingZone({ ...editingZone, min_order: moneyDigits(e.target.value) })}
                              className="h-11 w-full rounded-xl border border-gray-300 bg-white px-4 text-sm outline-none focus:ring-2 focus:ring-black"
                              placeholder="Ej: 5000"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="mb-2 block text-sm font-medium text-gray-900">Tipo de cobertura</label>
                          <div className="grid grid-cols-2 gap-1 p-1 bg-gray-100 rounded-full">
                            <button
                              type="button"
                              onClick={() => setEditingZone({ ...editingZone, type: 'radius' })}
                              className={`py-2.5 rounded-full font-bold text-xs transition-all ${
                                editingZone.type === 'radius' ? 'bg-black text-white shadow-sm' : 'text-gray-500 hover:text-black'
                              }`}
                            >
                              Radio en KM
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingZone({ ...editingZone, type: 'polygon' })}
                              className={`py-2.5 rounded-full font-bold text-xs transition-all ${
                                editingZone.type === 'polygon' ? 'bg-black text-white shadow-sm' : 'text-gray-500 hover:text-black'
                              }`}
                            >
                              Polígono Dibujado
                            </button>
                          </div>
                        </div>

                        {editingZone.type === 'radius' && (
                          <div>
                            <label className="mb-2 block text-sm font-medium text-gray-900">Distancia máxima (km)</label>
                            <input
                              type="number"
                              step="0.5"
                              min="0.5"
                              value={editingZone.radius_km}
                              onChange={(e) => setEditingZone({ ...editingZone, radius_km: e.target.value })}
                              className="h-11 w-full rounded-xl border border-gray-300 bg-white px-4 text-sm outline-none focus:ring-2 focus:ring-black"
                              placeholder="Ej: 3.5"
                            />
                            <span className="text-[11px] text-gray-400 mt-1 block">Aplica a cualquier dirección dentro de este radio desde tu local.</span>
                          </div>
                        )}

                        {editingZone.type === 'polygon' && (
                          <div className="p-4 bg-blue-50 border border-blue-100 rounded-2xl space-y-2">
                            <p className="text-xs font-bold text-blue-900">Trazado de Polígono en el Mapa</p>
                            <p className="text-xs text-blue-700 leading-relaxed">
                              Puntos marcados actualmente: <strong>{editingZone.polygon?.length || 0}</strong>.
                            </p>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => {
                                const exists = deliveryZones.some(z => z.id === editingZone.id);
                                if (exists) {
                                  setDeliveryZones(deliveryZones.map(z => z.id === editingZone.id ? editingZone : z));
                                } else {
                                  setDeliveryZones([...deliveryZones, editingZone]);
                                }
                                setDrawingZoneId(editingZone.id);
                                setShowZoneModal(false);
                                document.getElementById('delivery-map-section')?.scrollIntoView({ behavior: 'smooth' });
                              }}
                              className="w-full mt-1"
                            >
                              <MousePointer2  aria-hidden="true" />
                              Ir al mapa para dibujar
                            </Button>
                          </div>
                        )}

                        <div>
                          <label className="mb-2 block text-sm font-medium text-gray-900">Color identificador</label>
                          <div className="flex items-center gap-2">
                            {['#10B981', '#3B82F6', '#F59E0B', '#8B5CF6', '#EC4899', '#EF4444', '#6366F1'].map((c) => (
                              <button
                                key={c}
                                type="button"
                                onClick={() => setEditingZone({ ...editingZone, color: c })}
                                className={`w-7 h-7 rounded-full transition-transform ${editingZone.color === c ? 'ring-2 ring-black scale-110' : 'hover:scale-105'}`}
                                style={{ backgroundColor: c }}
                              />
                            ))}
                          </div>
                        </div>
                  </div>
                  )}
                </Modal>
                  </>
                  ) : (
                    <div className="p-6 text-center bg-gray-50 rounded-2xl border border-dashed border-gray-200">
                      <p className="text-sm font-semibold text-gray-600">Delivery propio desactivado.</p>
                      <p className="text-xs text-gray-400 mt-1">Actívalo con el interruptor para ofrecerlo en el checkout. Tu configuración de zonas se conserva.</p>
                    </div>
                  )}
                </div>
              )}
              {activeTab === 'uber_direct' && (
                <div className="space-y-5 pt-4 border-t border-gray-100">
                  <SettingsOptionRow
                    className="pb-4 border-b border-gray-100"
                    title={<>Uber Direct <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${lockedUber ? 'bg-gray-200 text-gray-500' : isUberActive ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-200 text-gray-500'}`}>
                                            {lockedUber ? 'Bloqueado' : isUberActive ? 'Activado' : 'Desactivado'}
                                          </span></>}
                    description={<>{lockedUber
                                            ? 'Disponible solo con permiso del super admin.'
                                            : 'Usa la red de repartidores de Uber para las entregas. Apágalo para ofrecer solo delivery propio o retiro.'}</>}
                    icon={Globe}
                    control={(labelProps) => (
                      <Switch {...labelProps}
                        checked={isUberActive}
                        disabled={lockedUber}
                        onCheckedChange={(checked) => toggleMode('uber_direct', checked)}
                      />
                    )}
                  />
                  {(!isUberActive || lockedUber) ? (
                    <div className="p-6 text-center bg-gray-50 rounded-2xl border border-dashed border-gray-200">
                      <p className="text-sm font-semibold text-gray-600">
                        {lockedUber ? 'Uber Direct bloqueado.' : 'Uber Direct desactivado.'}
                      </p>
                      <p className="text-xs text-gray-400 mt-1">
                        {lockedUber
                          ? 'Pide al super admin que habilite Uber Direct para tu local.'
                          : 'Actívalo con el interruptor para ofrecerlo en el checkout. Tus credenciales se conservan.'}
                      </p>
                    </div>
                  ) : (
                  <div className="space-y-5">
                  <div>
                    <h3 className="text-sm font-semibold text-gray-900 mb-1">Credenciales de Uber Direct</h3>
                    <p className="text-xs text-gray-500 mb-4">
                      Ingresa las credenciales de tu aplicación Uber Direct desde el{' '}
                      <a href="https://direct.uber.com" target="_blank" rel="noopener noreferrer"
                        className="text-blue-600 underline">Dashboard de Uber Direct</a>.
                    </p>
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-medium text-gray-900">Client ID</label>
                    <div className="form-field flex items-center px-4">
                      <input
                        type="text"
                        value={deliveryData.uber_client_id}
                        onChange={(e) => {
                          setDeliveryData({ ...deliveryData, uber_client_id: e.target.value });
                        }}
                        className="flex-1 h-12 bg-transparent outline-none text-[15px] font-mono"
                        placeholder="Tu Client ID de Uber"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-medium text-gray-900">Client Secret</label>
                    <div className="form-field flex items-center px-4">
                      <input
                        type="password"
                        value={deliveryData.uber_client_secret}
                        onChange={(e) => {
                          setDeliveryData({ ...deliveryData, uber_client_secret: e.target.value });
                        }}
                        className="flex-1 h-12 bg-transparent outline-none text-[15px] font-mono"
                        placeholder="Tu Client Secret de Uber"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-medium text-gray-900">Customer ID</label>
                    <div className="form-field flex items-center px-4">
                      <input
                        type="text"
                        value={deliveryData.uber_customer_id}
                        onChange={(e) => {
                          setDeliveryData({ ...deliveryData, uber_customer_id: e.target.value });
                        }}
                        className="flex-1 h-12 bg-transparent outline-none text-[15px] font-mono"
                        placeholder="Tu Customer ID de Uber"
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <Button
                      size="sm"
                      onClick={handleTestConnection}
                      disabled={testing || !deliveryData.uber_client_id || !deliveryData.uber_client_secret || !deliveryData.uber_customer_id}
                    >
                      {testing ? <ButtonSpinner size="sm" /> : <Globe className="h-4 w-4" />}
                      {testing ? 'Probando…' : 'Probar conexión'}
                    </Button>

                    {testResult && (
                      <div className={`flex items-center gap-2 text-sm font-semibold ${
                        testResult.success ? 'text-green-600' : 'text-red-600'
                      }`}>
                        {testResult.success ? (
                          <>
                            <CheckCircle2 className="h-4 w-4" />
                            Conexión exitosa — Cotización: {testResult.fee / 100} {testResult.currency?.toUpperCase()}
                          </>
                        ) : (
                          <>
                            <XCircle className="h-4 w-4" />
                            Error: {testResult.error}
                          </>
                        )}
                      </div>
                    )}

                    {testResult?.success && !modeInfo && (
                      <div className="flex items-center gap-3">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handleCheckMode}
                          disabled={modeChecking}
                        >
                          {modeChecking ? <ButtonSpinner size="sm" /> : null}
                          {modeChecking ? 'Verificando...' : 'Verificar modo (Sandbox / Producción)'}
                        </Button>
                        <span className="text-xs text-gray-500">
                          Crea y cancela un delivery automáticamente para detectar el modo.
                        </span>
                      </div>
                    )}

                    {modeInfo && (
                      <div className={`flex items-start gap-3 p-4 rounded-2xl border ${
                        modeInfo.live_mode
                          ? 'bg-red-50 border-red-200'
                          : 'bg-green-50 border-green-200'
                      }`}>
                        {modeInfo.live_mode
                          ? <XCircle className="h-5 w-5 shrink-0 mt-0.5" />
                          : <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" />
                        }
                        <div className="flex-1 min-w-0">
                          <h4 className={`text-sm font-bold ${
                            modeInfo.live_mode ? 'text-red-800' : 'text-green-800'
                          }`}>
                            {modeInfo.live_mode
                              ? 'MODO PRODUCCIÓN — Las credenciales son reales'
                              : 'MODO SANDBOX — Ambiente de pruebas seguro'
                            }
                          </h4>
                          <p className={`text-xs mt-0.5 ${
                            modeInfo.live_mode ? 'text-red-600' : 'text-green-600'
                          }`}>
                            {modeInfo.live_mode
                              ? 'Estas credenciales generan cobros reales. No puedes crear deliveries de prueba desde aquí. Usa las credenciales de test mode (banner azul) en el dashboard de Uber Direct.'
                              : 'Puedes crear deliveries de prueba sin riesgo de cargos reales.'
                            }
                          </p>
                          {modeInfo.delivery_id && (
                            <div className="mt-2 text-xs text-gray-500 flex items-center gap-3 flex-wrap">
                              <span>Delivery: <span className="font-mono">{modeInfo.delivery_id}</span></span>
                              <span>Estado: <span className={`font-semibold ${
                                modeInfo.status === 'canceled' ? 'text-red-500' :
                                modeInfo.status === 'dropoff' ? 'text-green-500' : 'text-blue-500'
                              }`}>{modeInfo.status}</span></span>
                              <span>{modeInfo.cancelled ? '✓ Cancelado' : 'Auto-completado (no requiere cancelación)'}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {testResult?.success && modeInfo && !modeInfo.live_mode && (
                    <div className="pt-4 border-t border-gray-100 space-y-4">
                      <div>
                        <h3 className="text-sm font-semibold text-gray-900">Probar delivery completo</h3>
                        <p className="text-xs text-gray-500">Crea un delivery de prueba con datos fijos de Nueva York y cancélalo.</p>
                      </div>

                      <Button
                        size="sm"
                        onClick={handleCreateTestDelivery}
                        disabled={creatingDelivery}
                      >
                        {creatingDelivery ? <ButtonSpinner size="sm" /> : <Truck className="h-4 w-4" />}
                        {creatingDelivery ? 'Creando...' : 'Crear Delivery de Prueba'}
                      </Button>

                      {deliveryResult?.error && (
                        <div className="flex items-center gap-2 text-sm font-semibold text-red-600">
                          <XCircle className="h-4 w-4" />
                          Error: {deliveryResult.error}
                        </div>
                      )}

                      {deliveryResult?.delivery && (
                        <div className="bg-gray-50 rounded-2xl border border-gray-200 p-5 space-y-3">
                          <div className={`px-3 py-2 rounded-lg text-xs font-bold text-center mb-2 ${
                            deliveryResult.delivery.live_mode
                              ? 'bg-red-100 text-red-700 border border-red-300'
                              : 'bg-emerald-50 text-emerald-700 border border-green-300'
                          }`}>
                            {deliveryResult.delivery.live_mode ? 'MODO PRODUCCIÓN — Cargo real' : 'MODO SANDBOX — Solo prueba'}
                          </div>

                          <div className="grid grid-cols-2 gap-3 text-sm">
                            <div>
                              <span className="text-gray-500">ID:</span>
                              <p className="font-mono text-xs mt-0.5 break-all">{deliveryResult.delivery.id}</p>
                            </div>
                            <div>
                              <span className="text-gray-500">Estado:</span>
                              <p className={`font-bold mt-0.5 ${
                                deliveryResult.delivery.status === 'canceled' ? 'text-red-600' :
                                deliveryResult.delivery.status === 'dropoff' ? 'text-green-600' :
                                'text-blue-600'
                              }`}>
                                {deliveryResult.delivery.status}
                              </p>
                            </div>
                            <div>
                              <span className="text-gray-500">Fee:</span>
                              <p className="font-bold mt-0.5">${(deliveryResult.delivery.fee / 100).toFixed(2)} {deliveryResult.delivery.currency}</p>
                            </div>
                            <div>
                              <span className="text-gray-500">Completado:</span>
                              <p className="mt-0.5">{deliveryResult.delivery.complete ? 'Sí' : 'No'}</p>
                            </div>
                          </div>

                          {deliveryResult.delivery.tracking_url && (
                            <div>
                              <span className="text-sm text-gray-500">Tracking URL:</span>
                              <a
                                href={deliveryResult.delivery.tracking_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-1.5 text-sm text-blue-600 underline mt-0.5 break-all"
                              >
                                {deliveryResult.delivery.tracking_url}
                                <ExternalLink className="h-3 w-3 shrink-0" />
                              </a>
                            </div>
                          )}

                          <div className="flex items-center gap-2 pt-2">
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={handleCheckStatus}
                              disabled={checkingStatus}
                            >
                              {checkingStatus ? <ButtonSpinner size="sm" /> : null}
                              Ver estado
                            </Button>
                            <Button
                              variant="destructive"
                              size="sm"
                              onClick={handleCancelDelivery}
                              disabled={cancelling || deliveryResult.delivery.status === 'canceled'}
                            >
                              {cancelling ? <ButtonSpinner size="sm" /> : null}
                              Cancelar delivery
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                  </div>
                  )}
                </div>
              )}

        </div>

      <SettingsSaveBar dirty={dirty} saving={saving} onSave={handleSaveDelivery} onDiscard={handleDiscard} />
    </SettingsPage>
  );
};

export default DeliverySettingsView;
