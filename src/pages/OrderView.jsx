import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import MenuSection from '../components/public/MenuSection';
import CartSummary from '../components/public/CartSummary';
import TableAccountView from '../components/public/TableAccountView';
import PaymentProcessingView from '../components/public/PaymentProcessingView';
import CheckoutForm from '../components/public/CheckoutForm';
import OrderConfirmation from '../components/public/OrderConfirmation';
import OrderError from '../components/public/OrderError';
import TrackOrderModal from '../components/public/TrackOrderModal';
import ProductDetailView from '../components/public/ProductDetailView';
import { ArrowLeft, Info } from 'lucide-react';
import { getOrganizationByName, getPublicCatalog, createPublicOrder, getTableByQrToken, getTableAccount, appendToTableOrder } from '../services/publicOrderService';
import { getAccessToken, createQuote, createDeliveryWithRetry } from '../services/uberDirectService';
import { geocodeAddress } from '../utils/geo';
import { sendEmail } from '../services/emailService';
import { supabase } from '../lib/supabase';
import { getTenantSlug } from '../utils/tenant';
import { EcommerceSkeleton } from '../components/ui/Skeleton';
import { getCartTotal, getCartItemUnitPrice, getCartItemListUnitPrice } from '../utils/cartTotals';
import { priceCartItems } from '../utils/cartDiscounts';
import { isAllowedScheduledDate } from '../utils/scheduling';

const OrderView = () => {
  const { slug: pathSlug } = useParams();
  const tenantSlug = getTenantSlug();
  const slug = pathSlug || tenantSlug;
  const isTenantStore = !!tenantSlug;
  const storeRootUrl = isTenantStore ? window.location.origin : `${window.location.origin}/order/${slug}`;
  const searchParams = new URLSearchParams(window.location.search);
  
  let initialStep = 1;
  if (searchParams.get('orderId')) {
    initialStep = searchParams.get('status') === 'error' ? 5 : 4;
  }
  
  const [step, setStep] = useState(initialStep); // 1: menu, 2: cart, 3: checkout, 4: confirmation, 5: error

  // Data
  const [org, setOrg] = useState(null);
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isOpen, setIsOpen] = useState(true);

  // Cart
  // El carrito pasa siempre por priceCartItems: aplica los descuentos de producto/categoría de la tienda.
  const [cartItems, setCartItemsRaw] = useState(() => {
    try {
      const saved = localStorage.getItem(`cart_${slug}`);
      if (saved) return priceCartItems(JSON.parse(saved), 'online');
    } catch (e) {
      console.error('Error loading cart:', e);
    }
    return [];
  });
  const setCartItems = useCallback(update => setCartItemsRaw(prev =>
    priceCartItems(typeof update === 'function' ? update(prev) : update, 'online')), []);
  const [editingCartItem, setEditingCartItem] = useState(null);

  useEffect(() => {
    localStorage.setItem(`cart_${slug}`, JSON.stringify(cartItems));
  }, [cartItems, slug]);

  // Submitted order
  const [submittedOrder, setSubmittedOrder] = useState(() => {
    const orderId = searchParams.get('orderId');
    const orderNumberStr = searchParams.get('orderNumber');
    if (orderId && orderNumberStr) {
      return { id: orderId, order_number: orderNumberStr };
    }
    return null;
  });
  // "Seguir mi pedido": hoja de búsqueda y estado del pedido.
  const [trackOpen, setTrackOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Marquee del banner de cierre (mobile, solo si el texto no cabe)
  const bannerViewportRef = useRef(null);
  const bannerCopyRef = useRef(null);
  const [bannerMarquee, setBannerMarquee] = useState(false);

  // ── Mesa por QR: ?mesa=<qr_token> identifica la mesa del pedido ──
  const qrTokenParam = new URLSearchParams(window.location.search).get('mesa');
  const [qrTable, setQrTable] = useState(null);
  useEffect(() => {
    if (!org?.id || !qrTokenParam) return;
    let cancelled = false;
    getTableByQrToken(qrTokenParam, org.id).then((table) => {
      if (!cancelled) setQrTable(table);
    });
    return () => { cancelled = true; };
  }, [org?.id, qrTokenParam]);

  // ── Cuenta abierta de la mesa: se consulta y se refresca cada 15 segundos ──
  const [account, setAccount] = useState(null);
  const [showAccount, setShowAccount] = useState(true);
  const [payingAccount, setPayingAccount] = useState(false);
  // Al volver de Klap se consulta más seguido hasta conocer el resultado del cobro
  const accountPaymentParam = new URLSearchParams(window.location.search).get('accountPayment');
  useEffect(() => {
    if (!qrTable || !qrTokenParam) return;
    let active = true;
    const load = async () => {
      const data = await getTableAccount(qrTokenParam, accountPaymentParam);
      if (active) setAccount(data);
    };
    load();
    const id = setInterval(load, accountPaymentParam ? 5000 : 15000);
    return () => { active = false; clearInterval(id); };
  }, [qrTable?.id, qrTokenParam, accountPaymentParam]);

  const hasAccount = !!qrTable && !!account?.orders?.length;
  const accountReturn = accountPaymentParam;
  const accountCancelled = !!qrTokenParam && searchParams.get('status') === 'cancelled';
  const accountPaymentStatus = account?.account_payment_status || null;
  // Vista de carga: mientras se abre la pasarela o mientras Klap confirma el cobro
  const showPaymentProcessing = payingAccount || (
    !!accountReturn && (!account || (hasAccount && accountPaymentStatus !== 'paid' && accountPaymentStatus !== 'failed'))
  );
  let accountNotice = null;
  if (accountReturn && account && (accountPaymentStatus === 'paid' || (!hasAccount && accountPaymentStatus !== 'failed'))) {
    accountNotice = '¡Pago recibido! Gracias por tu visita.';
  } else if (accountReturn && accountPaymentStatus === 'failed') {
    accountNotice = 'El pago fue rechazado y no se realizó ningún cargo. Puedes intentarlo de nuevo.';
  } else if (accountCancelled) {
    accountNotice = 'El pago de la cuenta fue cancelado. Puedes intentarlo de nuevo.';
  } else if (accountReturn && account) {
    accountNotice = 'Estamos confirmando tu pago. La cuenta se actualizará en unos segundos.';
  }

  // Con cuenta abierta, los productos del carrito se suman al pedido sin pasar por pago
  const [appendNotice, setAppendNotice] = useState(null);
  const handleAppendFromCart = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      const appended = await appendToTableOrder({ organizationId: org.id, tableId: qrTable.id, cartItems });
      if (!appended) {
        setStep(3);
        return;
      }
      setCartItems([]);
      localStorage.removeItem(`cart_${slug}`);
      setShowAccount(true);
      setStep(1);
      setAppendNotice(`Productos agregados al pedido #${appended.order_number}.`);
      setTimeout(() => setAppendNotice(null), 5000);
      const data = await getTableAccount(qrTokenParam, accountPaymentParam);
      setAccount(data);
    } catch (err) {
      alert('No se pudieron agregar los productos. ' + (err.message || ''));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePayAccount = async () => {
    if (!qrTokenParam) return;
    setPayingAccount(true);
    try {
      const { data, error } = await supabase.functions.invoke('klap-create-account-payment', {
        body: { token: qrTokenParam, returnUrl: window.location.href },
      });
      if (error || !data?.success || !data?.redirect_url) {
        throw new Error(data?.error || error?.message || 'No se pudo iniciar el pago de la cuenta');
      }
      window.location.href = data.redirect_url;
    } catch (err) {
      alert(err.message);
      setPayingAccount(false);
    }
  };

  useEffect(() => {
    const handleReturn = async () => {
      const status = searchParams.get('status');

      if (status === 'error') {
        // Just clean URL for error, state is already step 5
        localStorage.removeItem(`pending_order_${slug}`);
        window.history.replaceState({}, '', storeRootUrl);
        return;
      }
    };
    handleReturn();
  }, []);



  // ── Load catalog ──────────────────────────────────────────
  // ── Load catalog and handle return ────────────────────────
  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const orgData = await getOrganizationByName(slug);
        if (!orgData) {
          setError('No encontramos este local. Verifica el enlace.');
          return;
        }
        setOrg(orgData);

        // Track visit (deduplicated by session)
        const visitKey = `visited_org_${orgData.id}`;
        if (!sessionStorage.getItem(visitKey)) {
          supabase.rpc('increment_store_visits', { p_organization_id: orgData.id })
            .then(({ error }) => {
              if (!error) sessionStorage.setItem(visitKey, 'true');
            })
            .catch(console.error);
        }

        const { categories: cats, products: prods } = await getPublicCatalog(orgData.id);
        setCategories(cats);
        setProducts(prods);
        
        // Handle Return from Klap (Requires orgData)
        const orderId = searchParams.get('orderId');
        const status = searchParams.get('status');
        const payment = searchParams.get('payment');
        
        if (status === 'error' || status === 'cancelled') {
          const pendingKey = `pending_order_${slug}`;
          localStorage.removeItem(pendingKey);
          window.history.replaceState({}, '', storeRootUrl);
          setError('El pago en Klap fue cancelado o no se completó. No se ha generado ningún pedido.');
          setLoading(false);
          return;
        }

        if (orderId && (status === 'success' || payment === 'klap' || payment === 'flow')) {
          // If there's a pending order saved locally (payment completed), verify and create it now
          const pendingRaw = localStorage.getItem(`pending_order_${slug}`);
          if (pendingRaw && !submittedOrder?.order_number) {
            try {
              const { cartItems: pendingCart, customerForm, scheduledAt, klapOrderId, flowToken, orderId: storedOrderId } = JSON.parse(pendingRaw);

              // ── Verificar pago directamente con la API de Klap antes de confirmar la orden ──
              if (flowToken) {
                const { data: flowVerify, error: flowVerifyErr } = await supabase.functions.invoke('flow-verify-payment', {
                  body: { token: flowToken, orderId: storedOrderId }
                });
                if (flowVerifyErr || !flowVerify?.isApproved) {
                  localStorage.removeItem(`pending_order_${slug}`);
                  window.history.replaceState({}, '', storeRootUrl);
                  setError('El pago en Flow no fue aprobado o fue cancelado.');
                  setLoading(false);
                  return;
                }
              } else if (klapOrderId) {
                const { data: verifyRes, error: verifyErr } = await supabase.functions.invoke('klap-verify-payment', {
                  body: { klapOrderId, orderId: storedOrderId }
                });

                if (verifyErr || !verifyRes?.isApproved) {
                  console.warn('[Klap Verification Failed]', verifyErr || verifyRes);
                  localStorage.removeItem(`pending_order_${slug}`);
                  window.history.replaceState({}, '', storeRootUrl);
                  setError('El pago en Klap no fue aprobado o fue cancelado.');
                  setLoading(false);
                  return;
                }
              }

              // Since the order was created before redirecting to Klap, we just get it
              const orderIdToUpdate = storedOrderId || orderId;
              const { getPublicOrderById } = await import('../services/publicOrderService');
              let order = await getPublicOrderById(orderIdToUpdate);
              
              if (!order) {
                throw new Error("No se encontró la orden original.");
              }

              // Update order status if still pending (webhook might have already updated it)
              if (order.status === 'pending') {
                const newStatus = scheduledAt ? 'scheduled' : 'confirmed';
                const { error: updateError } = await supabase
                  .from('orders')
                  .update({ status: newStatus })
                  .eq('id', order.id);
                if (!updateError) order.status = newStatus;
              }

              // Update payment status if still pending
              if (order.payments?.[0]?.status === 'pending') {
                const { error: payUpdateError } = await supabase
                  .from('payments')
                  .update({ status: 'paid', reference_code: klapOrderId || flowToken, method: 'online_gateway', ...(flowToken ? { payment_details: { provider: 'flow' } } : {}) })
                  .eq('order_id', order.id);
                if (!payUpdateError) order.payments[0].status = 'paid';
              }

              // Uber Direct delivery (if applicable and not already created).
              // Importante: forzamos quoteId=null porque el quote guardado en localStorage
              // expiró mientras el usuario completaba el pago en Klap (puede tomar varios minutos).
              if (!order.uber_delivery_id && wantsUberDelivery(orgData, customerForm)) {
                const freshCustomerForm = { ...customerForm, quoteId: null }
                const uberInfo = await createUberDelivery(orgData, freshCustomerForm, pendingCart, scheduledAt);
                if (uberInfo) {
                const adjustedTotal = order.total - (customerForm.deliveryFee || 0) + uberInfo.deliveryFee;
                const { error: updateError } = await supabase
                  .from('orders')
                  .update({
                    uber_delivery_id: uberInfo.deliveryId,
                    uber_tracking_url: uberInfo.trackingUrl,
                    uber_status: uberInfo.status,
                    delivery_fee: uberInfo.deliveryFee,
                    total: adjustedTotal,
                  })
                  .eq('id', order.id);
                if (!updateError) {
                  order.uber_delivery_id = uberInfo.deliveryId;
                  order.uber_tracking_url = uberInfo.trackingUrl;
                  order.uber_status = uberInfo.status;
                  order.delivery_fee = uberInfo.deliveryFee;
                  order.total = adjustedTotal;
                } else {
                  console.error('[Uber] Failed to update order with delivery info:', updateError);
                }
              }
              }

              // Send confirmation email
              if (customerForm.email) {
                const items = pendingCart.map(item => ({
                  product_name: item.name + (item.variant ? ` (${item.variant.name})` : ''),
                  quantity: item.quantity,
                  total_price: getCartItemUnitPrice(item) * item.quantity,
                  original_total_price: getCartItemListUnitPrice(item) * item.quantity,
                  image_url: item.image || item.image_url || item.imageUrl || null,
                }));
                sendEmail({
                  type: 'order_confirmed',
                  email: customerForm.email,
                  data: {
                    organization_id: org?.id,
                    order_type: order.order_type,
                    order_number: order.order_number,
                    order_id: order.id,
                    delivery_type: order.delivery_type,
                    delivery_address: order.delivery_address,
                    customer_name: order.customer_name || customerForm.name || 'Cliente',
                    total: order.total,
                    subtotal: (order.total + (order.discount_amount || 0)) - (order.delivery_fee || 0),
                    discount_amount: order.discount_amount || 0,
                    delivery_fee: order.delivery_fee || 0,
                    uber_tracking_url: order.uber_tracking_url,
                    payment_method: 'online_gateway',
                    payment_reference: klapOrderId || null,
                    scheduled_at: order.scheduled_at,
                    items,
                    branch: { name: orgData.name, address: orgData.address || '' },
                    organization: { name: orgData.name, logo_url: orgData.logo_url || null },
                  },
                });
              }

              localStorage.removeItem(`pending_order_${slug}`);
              localStorage.removeItem(`cart_${slug}`);
              setSubmittedOrder(order);
              setCartItems([]);
              setStep(4);
              window.history.replaceState({}, '', `${storeRootUrl}?orderId=${order.id}&orderNumber=${order.order_number}&status=success`);
            } catch (e) {
              console.error(e);
              localStorage.removeItem(`pending_order_${slug}`);
              window.history.replaceState({}, '', storeRootUrl);
              setError('No se pudo procesar el pedido después del pago.');
            }
          } else {
            const { getPublicOrderById } = await import('../services/publicOrderService');
            const orderData = await getPublicOrderById(orderId);
            if (orderData) {
              setSubmittedOrder(orderData);
              setCartItems([]);
              localStorage.removeItem(`cart_${slug}`);
              setStep(4);
              window.history.replaceState({}, '', storeRootUrl);
            } else {
              setError('No se pudo cargar la información del pedido.');
            }
          }
        }
        
      } catch (e) {
        console.error(e);
        setError('Error al cargar el menú. Intenta nuevamente.');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [slug]);

  // ── Availability for immediate online orders ───────────────
  // Scheduled orders remain available through pickup_hours, even when closed now.
  useEffect(() => {
    if (!org) return;

    const checkIsOpen = () => {
      const now = new Date();
      const days = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
      const todayKey = days[now.getDay()];
      const currentMinutes = now.getHours() * 60 + now.getMinutes();
      const businessHours = org.business_hours;

      if (!businessHours || Object.keys(businessHours).length === 0) {
        const pickupHours = org.pickup_hours;
        return !pickupHours || Object.keys(pickupHours).length === 0;
      }

      const day = businessHours?.[todayKey];
      if (!day || day.closed) return false;
      const parseTime = (timeStr) => {
        if (!timeStr) return 0;
        const [h, m] = String(timeStr).split(':').map(Number);
        return (h || 0) * 60 + (m || 0);
      };
      const open = parseTime(day.open);
      const close = parseTime(day.close);
      if (close < open) return currentMinutes >= open || currentMinutes <= close;
      return currentMinutes >= open && currentMinutes <= close;
    };

    setIsOpen(checkIsOpen());
    const interval = setInterval(() => setIsOpen(checkIsOpen()), 60000);
    return () => clearInterval(interval);
  }, [org]);

  // ── Marquee del banner de cierre: solo mobile y solo si el texto se corta ──
  useEffect(() => {
    const blocked = org?.force_closed === true && !searchParams.get('orderId');
    if (!blocked) {
      setBannerMarquee(false);
      return;
    }
    const check = () => {
      const copy = bannerCopyRef.current;
      const viewport = bannerViewportRef.current;
      if (!copy || !viewport) return;
      const isMobile = window.matchMedia('(max-width: 640px)').matches;
      setBannerMarquee(isMobile && copy.offsetWidth > viewport.clientWidth + 4);
    };
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, [org?.force_closed, org?.closed_message]);

  // ── Cart operations ───────────────────────────────────────
  const handleAddItem = useCallback((product) => {
    if (org?.force_closed === true) {
      alert('Tienda cerrada temporalmente. Puedes ver el menú, pero no hacer pedidos en este momento.');
      return;
    }
    setCartItems(prev => {
      // Check if same product + same variant + same extras + same combo options
      const variantId = product.variant?.id || null;
      const extraIds = (product.selectedIngredients || []).map(i => i.id).sort().join(',');
      const optionIds = (product.selectedOptions || []).map(o => `${o.optionId}-${o.variant?.id || ''}-${(o.selectedIngredients || []).map(x => x.id).sort().join(',')}`).sort().join('|');

      const existing = prev.find(i =>
        i.id === product.id &&
        (i.variant?.id || null) === variantId &&
        (i.selectedIngredients || []).map(x => x.id).sort().join(',') === extraIds &&
        (i.selectedOptions || []).map(o => `${o.optionId}-${o.variant?.id || ''}-${(o.selectedIngredients || []).map(x => x.id).sort().join(',')}`).sort().join('|') === optionIds
      );

      if (existing) {
        return prev.map(i =>
          i.cartItemId === existing.cartItemId
            ? { ...i, quantity: i.quantity + (product.quantity || 1) }
            : i
        );
      }

      return [...prev, {
        ...product,
        cartItemId: `${product.id}-${Date.now()}-${Math.random()}`,
        quantity: product.quantity || 1,
        selectedIngredients: product.selectedIngredients || [],
        variant: product.variant || null,
        selectedOptions: product.selectedOptions || null,
      }];
    });
  }, [org?.force_closed]);

  const handleUpdateQty = useCallback((cartItemId, newQty) => {
    if (newQty <= 0) {
      setCartItems(prev => prev.filter(i => i.cartItemId !== cartItemId));
    } else {
      setCartItems(prev => prev.map(i =>
        i.cartItemId === cartItemId ? { ...i, quantity: newQty } : i
      ));
    }
  }, []);

  const handleRemoveItem = useCallback((cartItemId) => {
    setCartItems(prev => prev.filter(i => i.cartItemId !== cartItemId));
  }, []);

  // ── Subtotal computation (same formula as createPublicOrder) ──
  // Nota: para combos, item.price YA incluye las opciones seleccionadas (calculateBundleTotalGross),
  // por lo que no se suman selectedOptions de nuevo.
  const computeSubtotal = (items) => getCartTotal(items);

  // ── Triple deliveryType (pickup|own|uber): ¿el pedido requiere Uber Direct? ──
  // 'uber' siempre; legacy 'delivery' solo si la org es exclusivamente uber_direct
  // (compat con pendientes guardados en localStorage antes del modo triple).
  const wantsUberDelivery = (orgData, customerForm) => {
    if (!customerForm) return false;
    if (customerForm.deliveryType === 'uber') return true;
    if (customerForm.deliveryType !== 'delivery') return false;
    const modes = Array.isArray(orgData?.delivery_modes)
      ? orgData.delivery_modes
      : [orgData?.delivery_mode || 'own'];
    return modes.length === 1 && modes[0] === 'uber_direct';
  };

  // ── Uber Direct: create delivery, returns info to apply to an order ──
  const createUberDelivery = async (orgData, customerForm, cart, scheduledAt) => {
    if (!wantsUberDelivery(orgData, customerForm) || orgData.uber_enabled === false) {
      return null;
    }
    try {
      const scheduledAtMs = scheduledAt ? new Date(scheduledAt).getTime() : null;
      const deliveryWindow = scheduledAtMs ? (() => {
        const t = scheduledAtMs;
        const now = Date.now();
        const pickupReady = Math.max(t - 30 * 60000, now + 15 * 60000);
        const pickupDeadline = Math.max(t, pickupReady + 30 * 60000);
        return {
          pickup_ready_dt: new Date(pickupReady).toISOString(),
          pickup_deadline_dt: new Date(pickupDeadline).toISOString(),
          dropoff_ready_dt: new Date(t).toISOString(),
          dropoff_deadline_dt: new Date(Math.max(t + 60 * 60000, pickupReady + 90 * 60000)).toISOString(),
        };
      })() : null;

      const tokenRes = await getAccessToken(orgData.uber_client_id, orgData.uber_client_secret)
      const token = tokenRes.access_token

      let dropoffCoords = customerForm.deliveryCoords
      if (!dropoffCoords || !dropoffCoords.address) {
        const fresh = await geocodeAddress(customerForm.deliveryAddress)
        dropoffCoords = fresh || dropoffCoords
      }

      const city = dropoffCoords?.address?.city || dropoffCoords?.address?.town || dropoffCoords?.address?.village || dropoffCoords?.address?.county || 'Santiago'
      const zip = dropoffCoords?.address?.postcode || ''
      const state = dropoffCoords?.address?.state || 'RM'

      const pickupAddr = {
        street_address: [orgData.address || 'Dirección del local'],
        state,
        city,
        zip_code: zip,
        country: 'CL',
      }
      const dropoffAddr = {
        street_address: [customerForm.deliveryAddress],
        state,
        city,
        zip_code: zip,
        country: 'CL',
      }

      let pickupLat = orgData.store_lat
      let pickupLng = orgData.store_lng
      if (!pickupLat || !pickupLng) {
        const cleanAddr = (orgData.address || '')
          .replace(/\s+(LOCAL|DEPTO|OF|DPTO|CASA|PISO)\s*\d+/gi, '')
          .replace(/^(Calle|Av\.?|Avda\.?|Pasaje|Pje\.?|Camino)\s+/i, '')
          .replace(/,?\s*\d{5,}\s*/g, ',')
          .replace(/\s*,\s*CL$/i, '')
          .replace(/,+/g, ',')
          .split(',').map(s => s.trim()).filter(Boolean).slice(0, 2).join(', ')
          .trim()
        const orgCoords = await geocodeAddress(cleanAddr ? cleanAddr + ', Chile' : 'Villa Alemana, Chile')
        if (orgCoords) {
          pickupLat = orgCoords.lat
          pickupLng = orgCoords.lng
        }
      }

      const normalizePhone = (phone) => {
        if (!phone) return ''
        let n = (phone || '').replace(/^0+/, '').replace(/[^\d+]/g, '')
        if (n.startsWith('+')) return n
        if (n.startsWith('56')) return `+${n}`
        return `+56${n}`
      }
      const normalizedPickupPhone = normalizePhone(orgData.phone)

      // Construir datos base del delivery (sin quoteId aún — se obtiene por intento)
      const baseDeliveryData = {
        external_store_id: orgData.id,
        pickup_address: JSON.stringify(pickupAddr),
        pickup_name: orgData.name,
        pickup_phone_number: normalizedPickupPhone,
        pickup_latitude: pickupLat,
        pickup_longitude: pickupLng,
        dropoff_address: JSON.stringify(dropoffAddr),
        dropoff_name: customerForm.name,
        dropoff_phone_number: normalizePhone(customerForm.phone),
        dropoff_notes: customerForm.deliveryNotes || '',
        dropoff_latitude: dropoffCoords?.lat,
        dropoff_longitude: dropoffCoords?.lng,
        manifest_items: cart.map(item => ({
          name: item.product_name || item.name || 'Producto',
          quantity: item.quantity || 1,
          value: item.price || 0,
        })),
        ...(deliveryWindow || {}),
      }

      // Parámetros para cotizar (reutilizados en cada reintento)
      const quoteParams = {
        external_store_id: orgData.id,
        pickup_address: JSON.stringify(pickupAddr),
        dropoff_address: JSON.stringify(dropoffAddr),
        pickup_latitude: pickupLat,
        pickup_longitude: pickupLng,
        dropoff_latitude: dropoffCoords?.lat,
        dropoff_longitude: dropoffCoords?.lng,
        pickup_phone_number: normalizedPickupPhone,
        dropoff_phone_number: normalizePhone(customerForm.phone),
        dropoff_notes: customerForm.deliveryNotes || '',
        manifest_items: cart.map(item => ({
          name: item.product_name || item.name || 'Producto',
          quantity: item.quantity || 1,
          value: item.price || 0,
        })),
        ...(deliveryWindow || {}),
      }

      // El quoteId del customerForm puede estar expirado (p.ej. al volver de Klap tras varios minutos).
      // Por eso pasamos una función: en el intento 1 reutilizamos el quoteId si existe y es fresco;
      // en reintentos posteriores siempre pedimos uno nuevo.
      let cachedQuoteId = scheduledAt ? null : (customerForm.quoteId || null)

      const delivery = await createDeliveryWithRetry(
        orgData.uber_customer_id,
        token,
        async (attempt) => {
          // En reintentos (o si no hay quoteId), obtener quote fresco
          if (attempt > 1 || !cachedQuoteId) {
            console.log(`[Uber Delivery] Obteniendo quote fresco (intento ${attempt})...`)
            const freshQuote = await createQuote(orgData.uber_customer_id, token, quoteParams)
            cachedQuoteId = freshQuote.id
          }
          return { quote_id: cachedQuoteId, ...baseDeliveryData }
        }
      )

      const deliveryFee = delivery.fee ? (((delivery.currency_type || delivery.currency) || '').toUpperCase() === 'CLP' ? Math.round(delivery.fee / 100) : delivery.fee / 100) : customerForm.deliveryFee

      return {
        deliveryId: delivery.id,
        trackingUrl: delivery.tracking_url,
        status: delivery.status,
        deliveryFee,
      }
    } catch (uberError) {
      console.error('[Uber Direct] Delivery creation failed definitively:', uberError)
      // Aviso al cliente: el pedido fue recibido y pagado, pero Uber no pudo asignarse ahora.
      // El admin lo gestionará manualmente desde el panel de reintentos.
      try {
        const { toast } = await import('sonner')
        toast('Tu pedido fue recibido. Estamos coordinando el despacho y te contactaremos pronto.', {
          icon: '🛵',
          duration: 8000,
        })
      } catch (_) { /* toast no disponible en este contexto */ }
      return null
    }
  }

  // ── Checkout ──────────────────────────────────────────────
  const handleCheckout = async (customerForm) => {
    setIsSubmitting(true);
    // Cierre temporal total: ni ahora ni programado
    if (org?.force_closed === true) {
      alert('Esta tienda se encuentra cerrada temporalmente. No es posible recibir pedidos en este momento.');
      setIsSubmitting(false);
      return;
    };
    const scheduledAt = !qrTable && customerForm.scheduleType === 'scheduled' && customerForm.scheduledAt ? customerForm.scheduledAt : null;
    if (scheduledAt && org?.scheduling_enabled !== true) {
      alert('La programación de pedidos no está disponible en este momento.');
      setIsSubmitting(false);
      return;
    }
    if (scheduledAt && !isAllowedScheduledDate(scheduledAt, { fromNextOpenDay: org?.settings?.schedule_from_next_open_day === true })) {
      alert('Este local no recibe pedidos para hoy. Programa tu pedido desde el próximo día disponible.');
      setIsSubmitting(false);
      return;
    }
    if (!scheduledAt && (org?.instant_enabled === false || !isOpen)) {
      alert('El local no está aceptando pedidos inmediatos en este momento. Puedes agendar para un horario disponible.');
      setIsSubmitting(false);
      return;
    }
    if (computeSubtotal(cartItems) <= 0) {
      alert('No puedes hacer una compra de $0. Agrega productos a tu pedido.');
      setIsSubmitting(false);
      return;
    }
    // Un QR inválido no debe convertirse en pedido para delivery o mostrador
    if (qrTokenParam && !qrTable) {
      alert('Este código QR de mesa no es válido o la mesa ya no está disponible.');
      setIsSubmitting(false);
      return;
    }
    try {
      if (customerForm.paymentMethod === 'online') {
        const pendingKey = `pending_order_${slug}`;
        
        // ── Create the order immediately in the database as 'pending' ──
        const order = await createPublicOrder({
          organizationId: org.id,
          cartItems,
          customer: {
            name: customerForm.name,
            phone: customerForm.phone,
            email: customerForm.email,
          },
          notes: customerForm.notes,
          paymentMethod: 'online_gateway',
          paymentStatus: 'pending', // IMPORTANT: pending until Klap confirms
          deliveryType: qrTable ? 'pickup' : customerForm.deliveryType,
          deliveryAddress: customerForm.deliveryAddress,
          deliveryNotes: customerForm.deliveryNotes,
          deliveryFee: customerForm.deliveryFee,
          scheduledAt,
          status: 'pending', // The order itself is pending payment
          couponCode: customerForm.couponCode || null, tableId: qrTable?.id || null,
        });

        const pendingData = {
          orderId: order.id,
          orderNumber: order.order_number,
          cartItems,
          customerForm,
          scheduledAt,
          totalAmount: order.total,
        };
        localStorage.setItem(pendingKey, JSON.stringify(pendingData));

        if (customerForm.onlineProvider === 'flow') {
          const flowReturnUrl = `${storeRootUrl}?orderId=${order.id}&payment=flow`;
          const { data: flowData, error: flowError } = await supabase.functions.invoke('flow-create-payment', {
            body: { orderId: order.id, email: customerForm.email, returnUrl: flowReturnUrl }
          });
          if (flowError || !flowData?.redirect_url) {
            localStorage.removeItem(pendingKey);
            let functionMessage = null;
            if (flowError) {
              try {
                const body = await flowError.context?.json?.();
                functionMessage = body?.error || null;
              } catch {
                // La respuesta no trae JSON: usamos el mensaje genérico.
              }
            }
            throw new Error(functionMessage || flowData?.error || flowError?.message || 'Flow no retornó una URL de pago válida');
          }
          localStorage.setItem(pendingKey, JSON.stringify({ ...pendingData, flowToken: flowData.token || null }));
          window.location.href = flowData.redirect_url;
          return;
        }

        const returnUrl = `${storeRootUrl}?orderId=${order.id}&payment=klap`;

        const { data, error } = await supabase.functions.invoke('klap-create-payment', {
          body: { orderId: order.id, amount: order.total, returnUrl }
        });

        if (error || !data?.success) {
          const klapDetails = data?.details ? JSON.stringify(data.details) : '';
          const errMsg = `${data?.error || error?.message || 'Error desconocido'}${klapDetails ? ` | Klap: ${klapDetails}` : ''}`;
          console.error('[Klap Debug] Full error:', errMsg);
          localStorage.removeItem(pendingKey);
          // If klap fails to initialize, the order stays pending in the db. 
          // We throw an error so the UI shows the problem.
          throw new Error(errMsg);
        }

        // Store the Klap payment order id so we can link the transaction later
        localStorage.setItem(pendingKey, JSON.stringify({
          ...pendingData,
          klapOrderId: data?.klap_order_id || null,
        }));

        if (data.redirect_url) {
          window.location.href = data.redirect_url;
        } else {
          localStorage.removeItem(pendingKey);
          throw new Error('Klap no retornó una URL de pago válida');
        }
        return;
      }

      // Offline (cash) flow: en mesa, los productos se agregan al pedido abierto si existe
      const appendedOrder = qrTable
        ? await appendToTableOrder({ organizationId: org.id, tableId: qrTable.id, cartItems })
        : null;
      const order = appendedOrder || await createPublicOrder({
        organizationId: org.id,
        cartItems,
        customer: {
          name: customerForm.name,
          phone: customerForm.phone,
          email: customerForm.email,
        },
        notes: customerForm.notes,
        paymentMethod: 'cash',
        paymentStatus: 'pending',
        deliveryType: qrTable ? 'pickup' : customerForm.deliveryType,
        deliveryAddress: customerForm.deliveryAddress,
        deliveryNotes: customerForm.deliveryNotes,
        deliveryFee: customerForm.deliveryFee,
        scheduledAt,
        couponCode: customerForm.couponCode || null, tableId: qrTable?.id || null,
      });

      // ── Uber Direct: create delivery if mode is uber_direct (immediate or scheduled) ──
      const uberInfo = await createUberDelivery(org, customerForm, cartItems, scheduledAt);
      if (uberInfo) {
        const adjustedTotal = order.total - (customerForm.deliveryFee || 0) + uberInfo.deliveryFee;
        const { error: updateError } = await supabase
          .from('orders')
          .update({
            uber_delivery_id: uberInfo.deliveryId,
            uber_tracking_url: uberInfo.trackingUrl,
            uber_status: uberInfo.status,
            delivery_fee: uberInfo.deliveryFee,
            total: adjustedTotal,
          })
          .eq('id', order.id)

        if (!updateError) {
          order.uber_delivery_id = uberInfo.deliveryId
          order.uber_tracking_url = uberInfo.trackingUrl
          order.uber_status = uberInfo.status
          order.delivery_fee = uberInfo.deliveryFee
          order.total = adjustedTotal
        } else {
          console.error('[Uber] Failed to update order with delivery info:', updateError)
        }
      }

      // Sync the recorded payment amount with the final total (Uber fee may differ from the estimate)
      if (order.id) {
        const { error: payUpdateError } = await supabase
          .from('payments')
          .update({ amount: order.total })
          .eq('order_id', order.id)
        if (payUpdateError) {
          console.error('[Payments] Failed to update amount to final total:', payUpdateError)
        }
      }

      const finalDeliveryFee = order.delivery_fee || customerForm.deliveryFee || 0

      // Send confirmation email (offline flow only)
      if (customerForm.email) {
        const items = cartItems.map(item => ({
          product_name: item.name + (item.variant ? ` (${item.variant.name})` : ''),
          description: item.description || item.product?.description || null,
          quantity: item.quantity,
          total_price: getCartItemUnitPrice(item) * item.quantity,
          original_total_price: getCartItemListUnitPrice(item) * item.quantity,
          image_url: item.image || item.image_url || item.imageUrl || null,
        }))
        sendEmail({
          type: 'order_confirmed',
          email: customerForm.email,
          data: {
            organization_id: org?.id,
            order_type: order.order_type,
            order_number: order.order_number,
            order_id: order.id,
            // Triple modo: el template espera delivery_type legacy (pickup|delivery)
            delivery_type: customerForm.deliveryType === 'pickup' ? 'pickup' : 'delivery',
            delivery_address: customerForm.deliveryAddress,
            customer_name: customerForm.name || 'Cliente',
            total: order.total,
            subtotal: (order.total + (order.discount_amount || 0)) - finalDeliveryFee,
            discount_amount: order.discount_amount || 0,
            delivery_fee: finalDeliveryFee,
            uber_tracking_url: order.uber_tracking_url,
            payment_method: 'cash',
            scheduled_at: order.scheduled_at,
            items,
            branch: { name: org.name, address: org.address || '' },
            organization: { name: org.name, logo_url: org.logo_url || null },
          },
        })
      }

      // Send WhatsApp with tracking link (offline flow only)
      if (order.uber_tracking_url && customerForm.phone) {
        try {
          const { sendWhatsApp } = await import('../services/whatsappService')
          const greeting = customerForm.name ? `¡Hola, ${customerForm.name.split(' ')[0]}! 👋` : '¡Hola! 👋'
          await sendWhatsApp({
            organizationId: org.id,
            phone: customerForm.phone,
            fromNumber: org.whatsapp_phone_number_id,
            message: `${greeting}\n\nTu pedido *${order.order_number}* en *${org.name}* fue recibido y está siendo preparado. 🎉\n\n🛵 *Sigue tu delivery en vivo:*\n${order.uber_tracking_url}`
          })
        } catch (wpErr) {
          console.error('WhatsApp notification failed:', wpErr)
        }
      }

      setSubmittedOrder(order);
      setCartItems([]);
      localStorage.removeItem(`cart_${slug}`);
      setStep(4);
    } catch (e) {
      console.error(e);
      if (e.message && e.message.includes('violates foreign key constraint')) {
        alert('Lo sentimos, uno o más productos de tu carrito ya no están disponibles. Tu carrito ha sido actualizado.');
        setCartItems([]);
        localStorage.removeItem(`cart_${slug}`);
        setStep(1);
      } else {
        alert('Error al enviar el pedido. Intenta nuevamente. ' + (e.message || ''));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── Navigation ────────────────────────────────────────────

  // ── Render ────────────────────────────────────────────────
  if (loading) {
    return <EcommerceSkeleton />;
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-6">
        <div className="text-center max-w-sm">
          <div className="text-5xl mb-4">😕</div>
          <h1 className="text-xl font-bold text-gray-900 mb-2">Página no encontrada</h1>
          <p className="text-gray-500 text-sm">{error}</p>
        </div>
      </div>
    );
  }

  const totalAmount = getCartTotal(cartItems);

  // Cierre temporal total de la tienda: bloquea navegación y pedido,
  // pero siempre permite ver la confirmación de un pago en curso (retorno con orderId).
  const storeForceClosed = org?.force_closed === true && !searchParams.get('orderId');
  const showScheduleClosedBanner = org?.settings?.show_closed_banner !== false;
  const closureText = org?.closed_message || 'No hay horarios disponibles ni pedidos para ahora.';
  const marqueeDuration = Math.min(22, Math.max(8, closureText.length * 0.28));

  return (
    <div className="min-h-[100dvh] bg-gray-200/40 flex flex-col justify-start items-center">
      <Helmet>
        <title>{org?.name ? `${org.name} · Pedidos` : 'Pedir en línea'}</title>
        {org && (
          <>
            <meta name="description" content={org.description || `Pide online en ${org.name}`} />
            <link rel="canonical" href={`https://${slug}.foodhub.work/`} />
            <meta property="og:title" content={org.name} />
            <meta property="og:description" content={org.description || `Pide online en ${org.name}`} />
            <meta property="og:image" content={org.logo_url || org.cover_url} />
            <meta property="og:url" content={`https://${slug}.foodhub.work/`} />
            <meta property="og:type" content="website" />
            <meta name="twitter:card" content="summary_large_image" />
            <meta name="twitter:title" content={org.name} />
            <meta name="twitter:description" content={org.description || `Pide online en ${org.name}`} />
            <meta name="twitter:image" content={org.logo_url || org.cover_url} />
            <script type="application/ld+json">
              {JSON.stringify({
                "@context": "https://schema.org",
                "@type": "Restaurant",
                "name": org.name,
                "description": org.description || `Pide online en ${org.name}`,
                "image": org.logo_url || org.cover_url,
                "url": `https://${slug}.foodhub.work`,
                "telephone": org.phone || undefined,
                "address": org.address ? {
                  "@type": "PostalAddress",
                  "streetAddress": org.address
                } : undefined,
                "priceRange": "$$",
                "hasMenu": `https://${slug}.foodhub.work/#menu`
              })}
            </script>
          </>
        )}
      </Helmet>

      {/* Centered Mobile App Frame for Desktop */}
      <div className="w-full max-w-3xl mx-auto flex-1 flex flex-col bg-white md:shadow-[0_0_60px_rgba(0,0,0,0.05)] md:min-h-[100dvh] relative">

      <div className="flex-1 flex flex-col min-h-0">
        {storeForceClosed ? (
          <div className="sticky top-0 z-40 bg-blue-600 text-white w-full h-8 flex items-center justify-center gap-1.5 px-4">
            <Info className="h-3.5 w-3.5 shrink-0" />
            <div ref={bannerViewportRef} className="relative flex-1 min-w-0 h-full overflow-hidden">
              <p ref={bannerCopyRef} aria-hidden="true" className="absolute top-0 left-0 invisible whitespace-nowrap text-[12px]">
                <span className="font-bold">Tienda cerrada temporalmente</span>
                <span className="font-normal"> · {closureText}</span>
              </p>
              {!bannerMarquee ? (
                <p className="h-full flex items-center justify-center text-[12px] tracking-wide whitespace-nowrap overflow-hidden text-ellipsis">
                  <span className="font-bold">Tienda cerrada temporalmente</span>
                  <span className="font-normal"> · {closureText}</span>
                </p>
              ) : (
                <div className="h-full flex items-center overflow-hidden">
                  <div className="store-banner-marquee text-[12px] tracking-wide" style={{ animationDuration: `${marqueeDuration}s` }}>
                    <span><span className="font-bold">Tienda cerrada temporalmente</span><span className="font-normal"> · {closureText}</span></span>
                    <span aria-hidden="true"><span className="font-bold">Tienda cerrada temporalmente</span><span className="font-normal"> · {closureText}</span></span>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          !isOpen && showScheduleClosedBanner && (
            <div className="sticky top-0 z-40 bg-red-500 text-white text-[13px] font-bold text-center py-1.5 px-4 w-full tracking-wide">
              En este momento el local se encuentra cerrado
            </div>
          )
        )}
        {(step === 2 || step === 3) && (
          <div className="w-full max-w-3xl mx-auto px-4 pt-6 pb-0 flex items-center gap-3">
            <button
              onClick={() => setStep(s => Math.max(1, s - 1))}
              className="w-10 h-10 rounded-full bg-gray-100 hover:bg-gray-200 flex items-center justify-center transition-colors shrink-0"
              aria-label="Volver"
            >
              <ArrowLeft className="h-5 w-5 text-gray-700" />
            </button>
            <h1 className="font-black text-2xl text-gray-900">{step === 2 ? 'Mi pedido' : 'Checkout'}</h1>
          </div>
        )}
        {step === 1 && showPaymentProcessing && (
          <PaymentProcessingView
            title={payingAccount ? 'Abriendo pago seguro' : 'Confirmando tu pago'}
            message={payingAccount
              ? 'Te llevamos a la pasarela de pago…'
              : 'Esto puede tardar unos segundos. No cierres esta pantalla.'}
          />
        )}
        {step === 1 && !showPaymentProcessing && hasAccount && showAccount && (
          <TableAccountView
            tableName={account.table_name || qrTable?.name}
            orders={account.orders}
            total={account.total}
            canPay={!!account.can_pay_account}
            notice={appendNotice || accountNotice}
            paying={payingAccount}
            onAddProducts={() => setShowAccount(false)}
            onPay={handlePayAccount}
          />
        )}
        {step === 1 && !hasAccount && accountNotice && (
          <div className="mx-4 mt-4 rounded-2xl bg-gray-50 border border-gray-200 px-4 py-3 text-sm text-gray-800">
            {accountNotice}
          </div>
        )}
        {step === 1 && !showPaymentProcessing && !(hasAccount && showAccount) && (
          <MenuSection
            org={org}
            categories={categories}
            products={products}
            cartItems={cartItems}
            onAddItem={handleAddItem}
            onUpdateQty={handleUpdateQty}
            onRemoveItem={handleRemoveItem}
            onViewCart={() => setStep(2)}
            isOpen={isOpen}
            orderingBlocked={storeForceClosed}
            onTrackOrder={qrTable || org?.settings?.order_tracking_enabled !== true ? undefined : () => setTrackOpen(true)}
          />
        )}
        {step === 1 && hasAccount && !showAccount && (
          <div className="fixed bottom-24 left-0 right-0 flex justify-center z-40 pointer-events-none">
            <button
              type="button"
              onClick={() => setShowAccount(true)}
              className="pointer-events-auto rounded-full bg-black text-white font-bold px-5 h-11 shadow-xl"
            >
              Ver mi cuenta · ${Math.round(account.total || 0).toLocaleString('es-CL')}
            </button>
          </div>
        )}
        {step === 2 && (
          <CartSummary
            cartItems={cartItems}
            onUpdateQty={handleUpdateQty}
            onRemove={handleRemoveItem}
            onEditItem={(item) => setEditingCartItem(item)}
            ctaLabel={qrTable && hasAccount ? 'Agregar a mi pedido' : undefined}
            submitting={isSubmitting}
            onCheckout={() => {
              if (storeForceClosed) {
                alert('Tienda cerrada temporalmente. No es posible hacer pedidos en este momento.');
                return;
              }
              if (qrTable && hasAccount) {
                handleAppendFromCart();
                return;
              }
              setStep(3);
            }}
            logoUrl={org?.logo_url}
            isOpen={isOpen}
            orderingBlocked={storeForceClosed}
          />
        )}
        {step === 3 && (
          <CheckoutForm
            onSubmit={handleCheckout}
            isSubmitting={isSubmitting}
            totalAmount={totalAmount}
            acceptsOnlinePayments={org?.accepts_online_payments !== false && !(qrTable && hasAccount)}
            acceptsFlowPayments={org?.flow_payments_enabled === true && !(qrTable && hasAccount)}
            acceptsLocalPayments={org?.accepts_local_payments !== false}
            organizationId={org?.id}
            isOpen={isOpen}
            org={org}
            cartItems={cartItems}
            tableName={qrTable?.name || null}
          />
        )}
        {step === 4 && (
          <OrderConfirmation
            order={submittedOrder}
            org={org}
          />
        )}
        {step === 5 && (
          <OrderError 
            onRetry={() => {
              window.history.replaceState({}, '', storeRootUrl);
              setStep(2);
            }} 
          />
        )}
      </div>

      {editingCartItem && (
        <ProductDetailView
          product={editingCartItem}
          initialVariant={editingCartItem.variant}
          initialExtras={editingCartItem.selectedIngredients}
          initialQuantity={editingCartItem.quantity}
          onAdd={(updatedFields) => {
            setCartItems(prev => prev.map(item => 
              item.cartItemId === editingCartItem.cartItemId 
                ? { 
                    ...item, 
                    price: updatedFields.price, 
                    variant: updatedFields.variant, 
                    selectedIngredients: updatedFields.selectedIngredients, 
                    selectedOptions: updatedFields.selectedOptions || item.selectedOptions,
                    quantity: updatedFields.quantity 
                  }
                : item
            ));
            setEditingCartItem(null);
          }}
          onBack={() => setEditingCartItem(null)}
        />
      )}
      <TrackOrderModal isOpen={trackOpen} onClose={() => setTrackOpen(false)} org={org} />
      </div>
    </div>
  );
};

export default OrderView;
