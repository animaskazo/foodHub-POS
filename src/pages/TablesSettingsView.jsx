import { IconButton } from '@/components/ui/IconButton';
import React, { useState, useEffect, useRef } from 'react';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { SettingsPage, SettingsSaveBar, SettingsLoading } from '@/components/settings/SettingsPrimitives';
import { supabase } from '../lib/supabase';
import { getFirstOrganizationId } from '../services/organizationService';
import { 
  getTableZones, createTableZone, updateTableZone, deleteTableZone, 
  getRestaurantTables, createRestaurantTable, updateRestaurantTable, deleteRestaurantTable, updateTablesBatch 
} from '../services/tableService';
import { Plus, Trash2, Pencil as Edit2, Save, X, Users, QrCode, Printer, Download } from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import { getStoreUrl } from '../utils/tenant';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import Modal from '../components/ui/Modal';

const TablesSettingsView = () => {
  useDocumentTitle('Zonas y mesas');

  const [loading, setLoading] = useState(true);
  const [branchId, setBranchId] = useState(null);
  
  const [zones, setZones] = useState([]);
  const [tables, setTables] = useState([]);
  // Posiciones guardadas del plano: mover mesas es un borrador que se guarda con la barra.
  const [savedPositions, setSavedPositions] = useState({});
  const [savingMap, setSavingMap] = useState(false);
  const positionOf = (t) => `${t.pos_x},${t.pos_y}`;
  const rememberPositions = (list) => setSavedPositions((prev) => ({
    ...prev, ...Object.fromEntries(list.map((t) => [t.id, positionOf(t)])),
  }));
  const [activeZoneId, setActiveZoneId] = useState(null);

  // Forms state
  const [editingZone, setEditingZone] = useState(null);
  const [newZoneName, setNewZoneName] = useState('');
  
  const [editingTable, setEditingTable] = useState(null);
  const [newTable, setNewTable] = useState({ name: '', capacity: 2, shape: 'square' });
  const [confirmDeleteZone, setConfirmDeleteZone] = useState(null);
  const [confirmDeleteTable, setConfirmDeleteTable] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [orgSlug, setOrgSlug] = useState(null);
  const [qrTableView, setQrTableView] = useState(null);

  // Drag state
  const [draggingTable, setDraggingTable] = useState(null);
  const containerRef = useRef(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      setLoading(true);
      const orgId = await getFirstOrganizationId();
      if (!orgId) return;

      const { data: orgData } = await supabase
        .from('organizations')
        .select('slug')
        .eq('id', orgId)
        .maybeSingle();
      setOrgSlug(orgData?.slug || null);

      const { data: branchData } = await supabase
        .from('branches')
        .select('id')
        .eq('organization_id', orgId)
        .limit(1)
        .single();
      
      if (!branchData) return;
      setBranchId(branchData.id);

      const [loadedZones, loadedTables] = await Promise.all([
        getTableZones(branchData.id),
        getRestaurantTables(branchData.id)
      ]);

      setZones(loadedZones);
      setTables(loadedTables);
      rememberPositions(loadedTables);
      
      if (loadedZones.length > 0) {
        setActiveZoneId(loadedZones[0].id);
      }
    } catch (error) {
      console.error(error);
      toast.error('Error al cargar zonas y mesas');
    } finally {
      setLoading(false);
    }
  };

  // ── ZONES ────────────────────────────────────────────────
  const handleSaveZone = async () => {
    if (!newZoneName.trim() || !branchId) return;
    try {
      if (editingZone) {
        const updated = await updateTableZone(editingZone.id, { name: newZoneName });
        setZones(zones.map(z => z.id === updated.id ? updated : z));
        toast.success('Zona actualizada');
      } else {
        const created = await createTableZone({ branch_id: branchId, name: newZoneName, sort_order: zones.length });
        setZones([...zones, created]);
        if (!activeZoneId) setActiveZoneId(created.id);
        toast.success('Zona creada');
      }
      setNewZoneName('');
      setEditingZone(null);
    } catch (error) {
      toast.error('Error al guardar zona');
    }
  };

  const handleDeleteZone = async () => {
    if (!confirmDeleteZone) return;
    setDeleting(true);
    try {
      await deleteTableZone(confirmDeleteZone.id);
      setZones(zones.filter(z => z.id !== confirmDeleteZone.id));
      setTables(tables.filter(t => t.zone_id !== confirmDeleteZone.id));
      if (activeZoneId === confirmDeleteZone.id) setActiveZoneId(zones[0]?.id || null);
      setConfirmDeleteZone(null);
      toast.success('Zona eliminada');
    } catch (error) {
      toast.error('Error al eliminar zona');
    } finally {
      setDeleting(false);
    }
  };

  // ── TABLES ───────────────────────────────────────────────
  const handleSaveTable = async () => {
    if (!newTable.name.trim() || !branchId || !activeZoneId) return;
    try {
      if (editingTable) {
        const updated = await updateRestaurantTable(editingTable.id, { 
          name: newTable.name, 
          capacity: newTable.capacity, 
          shape: newTable.shape 
        });
        setTables(tables.map(t => t.id === updated.id ? { ...t, ...updated } : t));
        if (updated.pos_x != null) rememberPositions([updated]);
        toast.success('Mesa actualizada');
      } else {
        const created = await createRestaurantTable({ 
          branch_id: branchId, 
          zone_id: activeZoneId,
          name: newTable.name, 
          capacity: newTable.capacity, 
          shape: newTable.shape,
          pos_x: 50,
          pos_y: 50,
          width: 80,
          height: 80
        });
        setTables([...tables, created]);
        rememberPositions([created]);
        toast.success('Mesa creada');
      }
      setNewTable({ name: '', capacity: 2, shape: 'square' });
      setEditingTable(null);
    } catch (error) {
      console.error("Error saving table:", error);
      toast.error('Error al guardar mesa');
    }
  };

  const handleDeleteTable = async () => {
    if (!confirmDeleteTable) return;
    setDeleting(true);
    try {
      await deleteRestaurantTable(confirmDeleteTable.id);
      setTables(tables.filter(t => t.id !== confirmDeleteTable.id));
      setConfirmDeleteTable(null);
      toast.success('Mesa eliminada');
    } catch (error) {
      toast.error('Error al eliminar mesa');
    } finally {
      setDeleting(false);
    }
  };

  // ── DRAG & DROP ──────────────────────────────────────────
  // ── QR DE MESA ────────────────────────────────────────────
  const qrUrl = qrTableView?.qr_token && orgSlug
    ? `${getStoreUrl(orgSlug)}?mesa=${qrTableView.qr_token}`
    : null;

  const getQrDataUrl = () => document.getElementById('table-qr-canvas')?.toDataURL('image/png');

  const handleDownloadQr = () => {
    const dataUrl = getQrDataUrl();
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `qr-${qrTableView.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`;
    a.click();
  };

  const handlePrintQr = () => {
    const dataUrl = getQrDataUrl();
    if (!dataUrl) return;
    const w = window.open('', '_blank');
    if (!w) {
      toast.error('Permite las ventanas emergentes para imprimir');
      return;
    }
    const esc = (v) => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    w.document.write(`<!doctype html><html><head><title>QR ${esc(qrTableView.name)}</title></head><body style="font-family:sans-serif;text-align:center;padding:40px"><h1>${esc(qrTableView.name)}</h1><img src="${dataUrl}" style="width:320px;height:320px" /><p style="font-size:18px">Escanea el código para pedir desde tu mesa</p><script>window.onload=function(){window.print();}</script></body></html>`);
    w.document.close();
  };

  const activeTables = tables.filter(t => t.zone_id === activeZoneId);

  const handleMouseDown = (e, table) => {
    if (e.target.tagName.toLowerCase() === 'button' || e.target.closest('button')) return; // Ignore buttons
    
    e.preventDefault(); // Prevent text selection
    const rect = containerRef.current.getBoundingClientRect();
    
    setDraggingTable({
      ...table,
      offsetX: e.clientX - rect.left - table.pos_x,
      offsetY: e.clientY - rect.top - table.pos_y
    });
  };

  const handleMouseMove = (e) => {
    if (!draggingTable || !containerRef.current) return;
    
    const rect = containerRef.current.getBoundingClientRect();
    let newX = e.clientX - rect.left - draggingTable.offsetX;
    let newY = e.clientY - rect.top - draggingTable.offsetY;
    
    // Snap to grid (20px) and bound to container
    newX = Math.max(0, Math.min(newX, rect.width - draggingTable.width));
    newY = Math.max(0, Math.min(newY, rect.height - draggingTable.height));
    
    newX = Math.round(newX / 20) * 20;
    newY = Math.round(newY / 20) * 20;

    setTables(prev => prev.map(t => 
      t.id === draggingTable.id ? { ...t, pos_x: newX, pos_y: newY } : t
    ));
  };

  const handleMouseUp = () => {
    if (draggingTable) {
      setDraggingTable(null);
    }
  };

  const movedTables = tables.filter((t) => savedPositions[t.id] && savedPositions[t.id] !== positionOf(t));
  const mapDirty = movedTables.length > 0;

  const handleSaveMap = async () => {
    setSavingMap(true);
    try {
      await updateTablesBatch(movedTables.map(t => ({ id: t.id, pos_x: t.pos_x, pos_y: t.pos_y, zone_id: t.zone_id })));
      rememberPositions(movedTables);
      toast.success('Plano guardado');
    } catch {
      toast.error('No se pudo guardar el plano');
    } finally {
      setSavingMap(false);
    }
  };

  const handleDiscardMap = () => {
    setTables((prev) => prev.map((t) => {
      const saved = savedPositions[t.id];
      if (!saved) return t;
      const [x, y] = saved.split(',').map(Number);
      return { ...t, pos_x: x, pos_y: y };
    }));
  };


  if (loading) {
    return (
      <SettingsLoading />
    );
  }

  return (
    <SettingsPage
      title="Zonas y mesas"
      description="Crea sectores, agrega mesas y ordénalas en el plano. Arrastra las mesas y guarda los cambios."
    >
        <div className="flex flex-col gap-6">
          
          {/* LEFT PANEL: Forms and Lists */}
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 md:items-start">
            
            {/* Zones Section */}
            <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Zonas</h2>
              
              <div className="flex gap-2 mb-4">
                <input 
                  type="text" 
                  placeholder="Ej. Terraza, Salón..."
                  className="flex-1 bg-white border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-black"
                  value={newZoneName}
                  onChange={e => setNewZoneName(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') handleSaveZone(); }}
                />
                <Button size="icon-sm" onClick={handleSaveZone} title={editingZone ? 'Guardar zona' : 'Crear zona'}>
                  {editingZone ? <Save /> : <Plus />}
                </Button>
                {editingZone && (
                  <IconButton
                    variant="ghost"
                    size="icon"
                    onClick={() => { setEditingZone(null); setNewZoneName(''); }}
                    title="Cancelar"
                   label="Cancelar">
                    <X  aria-hidden="true" />
                  </IconButton>
                )}
              </div>

              <div className="space-y-2 max-h-48 overflow-y-auto">
                {zones.map(z => (
                  <div 
                    key={z.id}
                    onClick={() => setActiveZoneId(z.id)}
                    className={`flex items-center justify-between px-3 py-2.5 rounded-xl cursor-pointer transition ${activeZoneId === z.id ? 'bg-gray-100' : 'hover:bg-gray-50'}`}
                  >
                    <span className={`font-semibold text-sm ${activeZoneId === z.id ? 'text-black' : 'text-gray-700'}`}>{z.name}</span>
                    <div className="flex items-center gap-1">
                      <IconButton
                        variant="ghost"
                        size="icon"
                        onClick={(e) => { e.stopPropagation(); setEditingZone(z); setNewZoneName(z.name); }}
                        title="Editar zona"
                       label="Editar zona">
                        <Edit2  aria-hidden="true" />
                      </IconButton>
                      <IconButton
                        variant="destructive"
                        size="icon"
                        onClick={(e) => { e.stopPropagation(); setConfirmDeleteZone(z); }}
                        title="Eliminar zona"
                        className=""
                       label="Eliminar zona">
                        <Trash2  aria-hidden="true" />
                      </IconButton>
                    </div>
                  </div>
                ))}
                {zones.length === 0 && (
                  <p className="text-sm text-gray-500 text-center py-4">No hay zonas creadas.</p>
                )}
              </div>
            </div>

            {/* Tables Section */}
            {activeZoneId && (
              <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm flex-1 flex flex-col">
                <h2 className="text-lg font-semibold text-gray-900 mb-4">Mesas en {zones.find(z => z.id === activeZoneId)?.name}</h2>
                
                <div className="space-y-3 mb-4">
                  <input 
                    type="text" 
                    placeholder="Nombre (ej. Mesa 1)"
                    className="w-full bg-white border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-black"
                    value={newTable.name}
                    onChange={e => setNewTable({...newTable, name: e.target.value})}
                    onKeyDown={e => { if (e.key === 'Enter') handleSaveTable(); }}
                  />
                  <div className="flex gap-3">
                    <div className="relative w-32">
                      <Users className="absolute inset-y-0 left-0 pointer-events-none h-3.5 w-3.5" />
                      <input 
                        type="number" 
                        min="1"
                        placeholder="Personas"
                        className="w-full bg-white border border-gray-200 rounded-xl pl-9 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-black"
                        value={newTable.capacity}
                        onChange={e => setNewTable({...newTable, capacity: Math.max(1, Number(e.target.value) || 1)})}
                        title="Capacidad de personas en la mesa"
                      />
                    </div>
                    <select 
                      className="flex-1 bg-white border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-black"
                      value={newTable.shape}
                      onChange={e => setNewTable({...newTable, shape: e.target.value})}
                    >
                      <option value="square">Forma: Cuadrada</option>
                      <option value="rectangle">Forma: Rectangular</option>
                      <option value="round">Forma: Redonda</option>
                    </select>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      onClick={handleSaveTable}
                      className="flex-1"
                    >
                      {editingTable ? 'Guardar cambios' : 'Agregar mesa'}
                    </Button>
                    {editingTable && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => { setEditingTable(null); setNewTable({ name: '', capacity: 2, shape: 'square' }); }}
                      >
                        Cancelar
                      </Button>
                    )}
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto min-h-[150px]">
                  {activeTables.map(t => (
                    <div key={t.id} className="flex items-center justify-between py-3 border-b border-gray-100 last:border-b-0">
                      <div>
                        <span className="font-semibold text-sm text-gray-800 block">{t.name}</span>
                        <span className="text-xs text-gray-500">{t.capacity} personas · {t.shape === 'round' ? 'Redonda' : t.shape === 'rectangle' ? 'Rectangular' : 'Cuadrada'}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <IconButton
                          variant="ghost"
                          size="icon"
                          onClick={() => setQrTableView(t)}
                          title="Ver código QR"
                         label="Ver código QR">
                          <QrCode aria-hidden="true" />
                        </IconButton>
                        <IconButton
                          variant="ghost"
                          size="icon"
                          onClick={() => { setEditingTable(t); setNewTable({ name: t.name, capacity: t.capacity, shape: t.shape }); }}
                          title="Editar mesa"
                         label="Editar mesa">
                          <Edit2  aria-hidden="true" />
                        </IconButton>
                        <IconButton
                          variant="destructive"
                          size="icon"
                          onClick={() => setConfirmDeleteTable(t)}
                          title="Eliminar mesa"
                          className=""
                         label="Eliminar mesa">
                          <Trash2  aria-hidden="true" />
                        </IconButton>
                      </div>
                    </div>
                  ))}
                  {activeTables.length === 0 && (
                    <p className="text-sm text-gray-500 text-center py-4">No hay mesas en este sector.</p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* RIGHT PANEL: Canvas */}
          <div className="h-[560px] bg-white rounded-2xl border border-gray-200 shadow-sm flex flex-col overflow-hidden relative">
            
            {/* Toolbar */}
            <div className="h-14 border-b border-gray-100 flex items-center justify-between px-6 bg-white">
              <h2 className="text-lg font-semibold text-gray-900">Plano del sector</h2>
              {mapDirty && <span className="text-xs text-gray-500">{movedTables.length} {movedTables.length === 1 ? 'mesa movida' : 'mesas movidas'}</span>}
            </div>

            {/* Canvas */}
            <div 
              className="flex-1 relative overflow-auto bg-gray-100"
              style={{
                backgroundImage: 'radial-gradient(#d1d5db 1px, transparent 1px)',
                backgroundSize: '20px 20px'
              }}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
            >
              {/* Inner fixed size canvas to allow scrolling if needed, or just let it be container size */}
              <div ref={containerRef} className="absolute top-0 left-0 w-[1200px] h-[800px] origin-top-left">
                {!activeZoneId && (
                  <div className="absolute inset-0 flex items-center justify-center text-gray-400 font-medium">
                    Selecciona o crea un sector para comenzar
                  </div>
                )}
                {activeTables.map(t => (
                  <div
                    key={t.id}
                    onMouseDown={(e) => handleMouseDown(e, t)}
                    className={`absolute flex flex-col items-center justify-center border-2 shadow-sm transition-shadow cursor-move ${draggingTable?.id === t.id ? 'z-50 opacity-90 shadow-xl border-black bg-gray-50' : 'z-10 border-gray-300 bg-white hover:border-gray-500 hover:shadow-md'} ${t.shape === 'round' ? 'rounded-full' : t.shape === 'rectangle' ? 'rounded-lg' : 'rounded-xl'}`}
                    style={{
                      left: t.pos_x,
                      top: t.pos_y,
                      width: t.shape === 'rectangle' ? t.width * 1.5 : t.width,
                      height: t.height
                    }}
                  >
                    <span className="font-bold text-gray-800 pointer-events-none select-none text-center px-1">{t.name}</span>
                    <span className="text-[10px] text-gray-500 font-medium pointer-events-none select-none flex items-center gap-1 mt-0.5">
                      <Users className="h-3 w-3" /> {t.capacity}
                    </span>
                  </div>
                ))}
              </div>
            </div>

          </div>

        </div>

      {/* ── Modal: Código QR de la mesa ──────────────────── */}
      <Modal
        isOpen={!!qrTableView}
        onClose={() => setQrTableView(null)}
        title={`Código QR · ${qrTableView?.name || ''}`}
        footer={
          <div className="px-6 py-4 flex items-center justify-end gap-2">
            <Button variant="outline" size="sm" onClick={handleDownloadQr} disabled={!qrUrl}>
              <Download className="h-4 w-4" /> Descargar PNG
            </Button>
            <Button size="sm" onClick={handlePrintQr} disabled={!qrUrl}>
              <Printer className="h-4 w-4" /> Imprimir
            </Button>
          </div>
        }
      >
        <div className="p-6 flex flex-col items-center gap-4">
          {qrUrl ? (
            <>
              <QRCodeCanvas id="table-qr-canvas" value={qrUrl} size={256} level="M" includeMargin />
              <p className="text-xs text-gray-500 break-all text-center">{qrUrl}</p>
            </>
          ) : (
            <p className="text-sm text-gray-500 text-center">Configura el slug de tu tienda en Ajustes para generar los códigos QR.</p>
          )}
        </div>
      </Modal>

      {/* ── Modal: Eliminar zona ─────────────────────────── */}
      <Modal
        isOpen={!!confirmDeleteZone}
        onClose={() => setConfirmDeleteZone(null)}
        title="Eliminar zona"
        footer={
          <div className="px-6 py-4 flex items-center justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setConfirmDeleteZone(null)}>
              Cancelar
            </Button>
            <Button size="sm" variant="destructive" onClick={handleDeleteZone} disabled={deleting}>
              {deleting ? 'Eliminando…' : 'Eliminar'}
            </Button>
          </div>
        }
      >
        <div className="p-6">
          <p className="text-sm text-gray-600 leading-relaxed">
            ¿Eliminar la zona <span className="font-bold text-gray-900">{confirmDeleteZone?.name}</span> y
            todas sus mesas? Esta acción no se puede deshacer.
          </p>
        </div>
      </Modal>

      {/* ── Modal: Eliminar mesa ─────────────────────────── */}
      <Modal
        isOpen={!!confirmDeleteTable}
        onClose={() => setConfirmDeleteTable(null)}
        title="Eliminar mesa"
        footer={
          <div className="px-6 py-4 flex items-center justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setConfirmDeleteTable(null)}>
              Cancelar
            </Button>
            <Button size="sm" variant="destructive" onClick={handleDeleteTable} disabled={deleting}>
              {deleting ? 'Eliminando…' : 'Eliminar'}
            </Button>
          </div>
        }
      >
        <div className="p-6">
          <p className="text-sm text-gray-600 leading-relaxed">
            ¿Eliminar la mesa <span className="font-bold text-gray-900">{confirmDeleteTable?.name}</span>?
            Esta acción no se puede deshacer.
          </p>
        </div>
      </Modal>

      <SettingsSaveBar dirty={mapDirty} saving={savingMap} onSave={handleSaveMap} onDiscard={handleDiscardMap} saveLabel="Guardar plano" />
    </SettingsPage>
  );
};

export default TablesSettingsView;
