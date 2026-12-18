import { useEffect, useState, useCallback } from 'react';
import { getKitchenOrders, isOrderStillSaving } from '../services/orderService';
import { supabase } from '../lib/supabase';

// Shared module-level state & subscribers
let isInitialized = false;
// Pedidos ya anunciados (o presentes al iniciar), para no repetir el aviso.
let announcedIds = new Set();
let globalPendingCount = 0;
let globalNewOrderFlag = false;
let globalLatestNewOrder = null;
const subscribers = new Set();
let timerId = null;
let realtimeChannel = null;

const notifySubscribers = () => {
  subscribers.forEach((callback) => callback());
};

export const fetchOrders = async () => {
  try {
    const data = await getKitchenOrders();

    const currentIds = new Set(data.map((o) => o.id));
    if (isInitialized) {
      // Pedidos nuevos en pending/confirmed/scheduled. Uno que todavía se está
      // guardando (sin pago y recién creado) se anuncia en la próxima lectura,
      // cuando ya tiene todos sus productos: así la alerta y la impresión
      // automática no salen con solo el primer producto.
      const added = data.filter(
        (o) => !announcedIds.has(o.id)
          && (o.status === 'confirmed' || o.status === 'pending' || o.status === 'scheduled')
          && !isOrderStillSaving(o)
      );
      added.forEach((o) => announcedIds.add(o.id));
      if (added.length > 0) {
        globalNewOrderFlag = true;
        globalLatestNewOrder = added[added.length - 1];
        setTimeout(() => {
          globalNewOrderFlag = false;
          notifySubscribers();
        }, 3000);
      }
      // Olvidar los que salieron de la lista (mismo comportamiento que antes si vuelven).
      announcedIds = new Set([...announcedIds].filter((id) => currentIds.has(id)));
    } else {
      announcedIds = currentIds;
      isInitialized = true;
    }

    globalPendingCount = data.filter((o) => o.status === 'confirmed' || o.status === 'pending').length;
    notifySubscribers();
  } catch (e) {
    console.error('Error fetching kitchen orders for badge', e);
  }
};

const startRealtime = () => {
  if (!realtimeChannel) {
    realtimeChannel = supabase
      .channel('global-kitchen-orders')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        () => {
          // Immediately fetch when any order is created or updated
          fetchOrders();
        }
      )
      // El pago se guarda al final del pedido: al llegar, el pedido ya está completo.
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'payments' }, () => fetchOrders())
      .subscribe();
  }
};

const stopRealtime = () => {
  if (subscribers.size === 0 && realtimeChannel) {
    supabase.removeChannel(realtimeChannel);
    realtimeChannel = null;
  }
};

const startGlobalTimer = () => {
  if (!timerId) {
    fetchOrders();
    timerId = setInterval(fetchOrders, 12000); // 12-second polling fallback
  }
  startRealtime();
};

const stopGlobalTimer = () => {
  if (subscribers.size === 0) {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
    stopRealtime();
    isInitialized = false;
    announcedIds = new Set();
  }
};

export const useKitchenOrders = () => {
  const [, setTick] = useState(0);

  useEffect(() => {
    const callback = () => setTick((t) => t + 1);
    subscribers.add(callback);
    startGlobalTimer();

    return () => {
      subscribers.delete(callback);
      stopGlobalTimer();
    };
  }, []);

  const clearLatestNewOrder = useCallback(() => {
    globalLatestNewOrder = null;
    notifySubscribers();
  }, []);

  return {
    pendingCount: globalPendingCount,
    newOrderFlag: globalNewOrderFlag,
    latestNewOrder: globalLatestNewOrder,
    clearLatestNewOrder,
    refetch: fetchOrders,
  };
};

