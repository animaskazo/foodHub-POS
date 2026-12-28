import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import ProductGrid from '../components/pos/ProductGrid';
import CartPanel from '../components/pos/CartPanel';
import BottomNav from '../components/pos/BottomNav';
import PaymentModal from '../components/pos/PaymentModal';
import TransactionsView from '../components/pos/TransactionsView';
import PosFloorMap from '../components/pos/PosFloorMap';
import VariantSelectionModal from '../components/pos/VariantSelectionModal';
import CustomAmountModal from '../components/pos/CustomAmountModal';
import { createCustomCartItem, isCustomCartItem } from '../utils/customAmount';
import BundleSelectionModal from '../components/pos/BundleSelectionModal';
import Modal from '../components/ui/Modal';
import ConfirmModal from '../components/ui/ConfirmModal';
import { NAV_ITEMS, getNavItems } from '../components/pos/BottomNav';
import PrepTimeSelector from '../components/ui/PrepTimeSelector';
import TableSelectionListModal from '../components/pos/TableSelectionListModal';
import { X, LogOut, Menu, Home, ChefHat, Clock, KeyRound, Store, Lock, LifeBuoy } from 'lucide-react';
import { openSupportCenter } from '../components/support/openSupport';
import ShiftModal from '../components/shifts/ShiftModal';
import { Button } from '../components/ui/button';
import NewOrderAlert from '../components/ui/NewOrderAlert';
import { createOrder, updateOrderCustomer, getOpenOrdersForTable, appendItemsToOrder } from '../services/orderService';
import { getTableZones, getRestaurantTables, notifyTablesChanged } from '../services/tableService';
import { supabase } from '../lib/supabase';
import { useAuth } from '../components/AuthContext';
import { getShiftSettings, getCurrentShift, canManageShifts } from '../services/shiftService';
import { PosSkeleton } from '../components/ui/Skeleton';
import { defaultSelectionsForSlot, bundleHasChoices } from '../utils/bundleSelections';
import { getOutOfStockProductIds } from '../services/inventoryService';
import PrintableReceipt from '../components/pos/PrintableReceipt';
import { printReceipt, printReceiptAsPDF } from '../services/printerService';
import { getCartTotal, getCartTotalsWithTax, getCartItemUnitPrice, sumExtraIngredients } from '../utils/cartTotals';
import { calculateDiscount } from '../services/couponService';
import { couponEligibleTotal } from '../utils/discounts';
import { couponLines, priceCartItems } from '../utils/cartDiscounts';


const PosView = () => {
  const { organization, role, isSuperAdmin } = useAuth();
  const isAdmin = isSuperAdmin || ['owner', 'admin', 'manager'].includes(role);
  // La caja se abre y cierra solo desde el POS. Puede hacerlo cualquier rol con
  // permiso RLS sobre `shifts` (vendedor o admin), sin importar quién la abrió.
  const canManageShift = canManageShifts(role, isSuperAdmin);
  const taxRate = organization?.default_tax_rate ? Number(organization.default_tax_rate) / 100 : 0.19;

  const navigate = useNavigate();

  const handleLogout = async () => {
    try {
      await supabase.auth.signOut();
    } catch {
      /* noop */
    }
    navigate('/login');
  };

  const handleChangePin = () => navigate('/update-password');

  const requestChangePin = () => setConfirmAction('pin');
  const requestLogout = () => setConfirmAction('logout');
  const runConfirmAction = async () => {
    const action = confirmAction;
    setConfirmAction(null);
    if (action === 'pin') handleChangePin();
    else if (action === 'logout') await handleLogout();
  };

  // El carrito pasa siempre por priceCartItems: aplica los descuentos de producto/categoría del POS.
  const [cartItems, setCartItemsRaw] = useState([]);
  const setCartItems = useCallback(update => setCartItemsRaw(prev =>
    priceCartItems(typeof update === 'function' ? update(prev) : update, 'pos')), []);
  const [posPrintOrder, setPosPrintOrder] = useState(null);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('pago');
  const [activeTable, setActiveTable] = useState(null);
  const [activeOrders, setActiveOrders] = useState([]);
  const [selectedProductForVariant, setSelectedProductForVariant] = useState(null);
  const [editingCartItem, setEditingCartItem] = useState(null);
  const [selectedProductForBundle, setSelectedProductForBundle] = useState(null);
  const [editingBundleItem, setEditingBundleItem] = useState(null);
  // Monto libre: null = cerrado, { item: null } = nuevo, { item } = editar línea.
  const [customAmountModal, setCustomAmountModal] = useState(null);
  const [itemToDelete, setItemToDelete] = useState(null);
  const [isMobileCartOpen, setIsMobileCartOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isTableModalOpen, setIsTableModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);
  // Confirmación para acciones de sesión ('pin' | 'logout' | null)
  const [confirmAction, setConfirmAction] = useState(null);

  // ── Cupón de descuento ─────────────────────────────────
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponError, setCouponError] = useState('');
  const [couponLoading, setCouponLoading] = useState(false);
  const [isSavingOrder, setIsSavingOrder] = useState(false);
  const [outOfStockIds, setOutOfStockIds] = useState([]);

  const showToast = (message) => {
    setToastMessage(message);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const [shiftSettings, setShiftSettings] = useState(null);
  const [currentShift, setCurrentShift] = useState(null);
  const [loadingShift, setLoadingShift] = useState(true);
  const [isShiftModalOpen, setIsShiftModalOpen] = useState(false);
  const [shiftModalType, setShiftModalType] = useState('open');
  const [hasTables, setHasTables] = useState(false);
  const [tableCount, setTableCount] = useState(0);

  // Una mesa puede tener más de una orden abierta (bug histórico: cada "enviar a
  // cocina" creaba una orden nueva). La canónica es la más antigua — es a la que
  // se le agregan los ítems nuevos. `getOpenOrdersForTable` ya las ordena.
  const activeOrder = activeOrders[0] || null;

  useEffect(() => {
    const loadShiftData = async () => {
      if (!organization?.id) return;
      try {
        const settings = await getShiftSettings(organization.id);
        setShiftSettings(settings);
        if (settings?.shifts_enabled) {
          const shift = await getCurrentShift(organization.id);
          setCurrentShift(shift);
        }

        // Check if there are any tables/zones configured
        const { data: branchData } = await supabase.from('branches').select('id').eq('organization_id', organization.id).limit(1).single();
        const { data: orgData } = await supabase.from('organizations').select('dine_in_enabled').eq('id', organization.id).single();

        if (['waiter', 'owner', 'admin', 'manager'].includes(role)) {
          if (branchData?.id && orgData?.dine_in_enabled === true) {
            const loadedZones = await getTableZones(branchData.id);
            setHasTables(loadedZones && loadedZones.length > 0);
            const loadedTables = await getRestaurantTables(branchData.id);
            setTableCount(loadedTables.length);
          } else {
            setHasTables(false);
            setTableCount(0);
          }
        }
      } catch (err) {
        console.error('Error loading shift info or zones:', err);
      } finally {
        setLoadingShift(false);
      }
    };

    loadShiftData();
  }, [organization?.id]);

  const handleShiftChange = async () => {
    setIsShiftModalOpen(false);
    if (!organization?.id) return;
    try {
      const shift = await getCurrentShift(organization.id);
      setCurrentShift(shift);
    } catch (err) {
      console.error('Error refreshing shift after change:', err);
    }
  };

  useEffect(() => {
    if (!organization?.id) {
      setOutOfStockIds([]);
      return;
    }
    let cancelled = false;
    getOutOfStockProductIds(organization.id)
      .then(ids => { if (!cancelled) setOutOfStockIds(ids || []); })
      .catch(() => { if (!cancelled) setOutOfStockIds([]); });
    return () => { cancelled = true; };
  }, [organization?.id]);

  // Al entrar al punto de venta, preguntar en qué mesa se tomará la orden
  const tablePromptShownRef = useRef(false);
  useEffect(() => {
    if (tableCount > 1 && !tablePromptShownRef.current) {
      tablePromptShownRef.current = true;
      setIsTableModalOpen(true);
    }
  }, [tableCount]);

  useEffect(() => {
    if (!posPrintOrder) return;
    const pythonPrinter = localStorage.getItem('python_default_printer');
    import('sonner').then(({ toast }) => toast.info(pythonPrinter ? 'Generando ticket...' : 'Generando PDF...'));
    const doPrint = pythonPrinter
      ? printReceipt(posPrintOrder, organization, pythonPrinter)
      : printReceiptAsPDF(posPrintOrder, organization);
    doPrint
      .then(() => setPosPrintOrder(null))
      .catch(e => {
        console.error(pythonPrinter ? 'Python Print failed' : 'PDF generation failed', e);
        import('sonner').then(({ toast }) => toast.error(pythonPrinter ? 'Error imprimiendo' : 'Error generando PDF'));
        setPosPrintOrder(null);
      });
  }, [posPrintOrder, organization]);

  // Por defecto activo: solo se oculta si el dueño lo apaga en Caja y turnos.
  const allowCustomAmount = shiftSettings?.allow_custom_amount !== false;

  const handleCustomAmountConfirm = ({ amount, description }) => {
    const editing = customAmountModal?.item;
    if (editing) {
      const updated = createCustomCartItem({ amount, description });
      setCartItems(prev => prev.map(i => i.cartItemId === editing.cartItemId
        ? { ...i, name: updated.name, price: updated.price }
        : i));
    } else {
      setCartItems(prev => [...prev, createCustomCartItem({ amount, description })]);
    }
    setCustomAmountModal(null);
  };

  const isPosBlocked = !loadingShift && shiftSettings?.shifts_enabled && shiftSettings?.block_pos_when_closed && !currentShift;
  const shiftsEnabled = shiftSettings?.shifts_enabled === true;
  const openShiftModal = (type) => { setShiftModalType(type); setIsShiftModalOpen(true); };

  const addToCart = (product, variant, ingredients = []) => {
    const ingredientsIds = ingredients.map(i => i.id).sort().join(',');
    const cartItemId = `${product.id}${variant ? '-' + variant.id : ''}${ingredientsIds ? '-ing-' + ingredientsIds : ''}`;

    const basePrice = product.basePrice !== undefined ? product.basePrice : product.price;
    const originalName = product.originalName || product.name;

    const baseNet = variant ? basePrice + (variant.price_modifier || 0) : basePrice;
    const baseGross = Math.round(baseNet);
    const itemPrice = baseGross;

    const itemName = variant ? `${originalName} (${variant.name})` : originalName;

    setCartItems(prev => {
      const existing = prev.find(i => i.cartItemId === cartItemId);
      if (existing) {
        return prev.map(i =>
          i.cartItemId === cartItemId ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [...prev, {
        ...product,
        cartItemId,
        productId: product.id,
        name: itemName,
        originalName,
        basePrice,
        price: itemPrice,
        quantity: 1,
        variant: variant || null,
        selectedIngredients: ingredients
      }];
    });
  };

  const handleProductClick = (product) => {
    if (product.type === 'bundle') {
      const hasChoices = bundleHasChoices(product.bundleSlots);
      const isOptOut = (opt) =>
        (outOfStockIds || []).includes(opt?.productId) || opt?.status === 'unavailable';

      if (!hasChoices) {
        // Si la opción automática está sin stock, abrir el configurador para
        // mostrarla como "Sin stock" en vez de venderla directo.
        const hasOutDefault = (product.bundleSlots || []).some(slot =>
          defaultSelectionsForSlot(slot).some(sel => {
            const optObj = slot.options?.find(o => o.id === sel.optionId);
            return optObj && isOptOut(optObj);
          })
        );
        if (hasOutDefault) {
          setSelectedProductForBundle(product);
          return;
        }
        // Generar selecciones por defecto y agregar directamente calculando precios y variantes correctas
        const baseNet = product.price || 0;
        let totalGross = Math.round(baseNet);

        const defaultOptionsList = product.bundleSlots?.flatMap(slot => {
          return defaultSelectionsForSlot(slot).map(sel => {
            const qty = sel.quantity || 1;
            let itemGross = Math.round(sel.priceModifier || 0);
            if (sel.variant) {
              itemGross += Math.round(sel.variant.price_modifier || 0);
            }
            totalGross += itemGross * qty;

            let fullName = sel.name;
            if (sel.variant) {
              fullName += ` (${sel.variant.name})`;
            }

            const optPriceNet =
              (sel.priceModifier || 0) +
              (sel.variant?.price_modifier || 0) +
              (sel.selectedIngredients || []).reduce((s, ing) => s + Math.round(ing.price || 0), 0);

            return {
              slotId: slot.id,
              slotName: slot.name,
              optionId: sel.optionId,
              productId: sel.productId,
              name: fullName,
              originalName: sel.name,
              price: optPriceNet,
              quantity: sel.quantity || 1,
              variant: sel.variant,
              selectedIngredients: []
            };
          });
        }) || [];

        const comboTotalNet = totalGross;

        handleBundleSelect({
          ...product,
          price: comboTotalNet,
          selectedOptions: defaultOptionsList,
          editingItem: null
        });
        return;
      }

      setSelectedProductForBundle(product);
      return;
    }

    const hasVariants = product.variants && product.variants.length > 0 && product.variants.some(v => v.is_active);
    const hasExtras = product.ingredients && product.ingredients.length > 0 && product.ingredients.some(i => i.isExtra);

    if (hasVariants || hasExtras) {
      setSelectedProductForVariant(product);
      return;
    }
    addToCart(product, null, []);
  };

  const handleVariantSelect = (variant, ingredients = [], editingItem = null) => {
    if (editingItem && selectedProductForVariant) {
      const basePrice = selectedProductForVariant.basePrice !== undefined ? selectedProductForVariant.basePrice : selectedProductForVariant.price;
      const originalName = selectedProductForVariant.originalName || selectedProductForVariant.name;

      const ingredientsIds = ingredients.map(i => i.id).sort().join(',');
      const newCartItemId = `${selectedProductForVariant.productId || selectedProductForVariant.id}${variant ? '-' + variant.id : ''}${ingredientsIds ? '-ing-' + ingredientsIds : ''}`;

      const baseNet = variant ? basePrice + (variant.price_modifier || 0) : basePrice;
      const baseGross = Math.round(baseNet);
      const itemPrice = baseGross;
      const itemName = variant ? `${originalName} (${variant.name})` : originalName;

      setCartItems(prev => {
        const withoutOld = prev.filter(i => i.cartItemId !== editingItem.cartItemId);
        const existing = withoutOld.find(i => i.cartItemId === newCartItemId);

        if (existing) {
          return withoutOld.map(i =>
            i.cartItemId === newCartItemId ? { ...i, quantity: i.quantity + editingItem.quantity } : i
          );
        } else {
          return [...withoutOld, {
            ...selectedProductForVariant,
            cartItemId: newCartItemId,
            productId: selectedProductForVariant.productId || selectedProductForVariant.id,
            name: itemName,
            originalName,
            basePrice,
            price: itemPrice,
            quantity: editingItem.quantity,
            variant: variant || null,
            selectedIngredients: ingredients
          }];
        }
      });
      setSelectedProductForVariant(null);
      setEditingCartItem(null);
    } else if (selectedProductForVariant) {
      addToCart(selectedProductForVariant, variant, ingredients);
      setSelectedProductForVariant(null);
    }
  };

  const handleBundleSelect = (configuredBundle) => {
    const { editingItem } = configuredBundle;

    // Generar un cartItemId único para esta configuración específica del combo.
    const selectionsKey = configuredBundle.selectedOptions
      .map(opt => {
        const varId = opt.variant ? '-' + opt.variant.id : '';
        const ingIds = opt.selectedIngredients?.map(i => i.id).sort().join(',') || '';
        return `${opt.optionId}:${opt.productId}${varId}${ingIds ? '-ing-' + ingIds : ''}`;
      })
      .sort()
      .join('|');

    const cartItemId = `${configuredBundle.id}-bundle-${selectionsKey}`;

    if (editingItem) {
      setCartItems(prev => {
        const withoutOld = prev.filter(i => i.cartItemId !== editingItem.cartItemId);
        const existing = withoutOld.find(i => i.cartItemId === cartItemId);

        if (existing) {
          return withoutOld.map(i =>
            i.cartItemId === cartItemId ? { ...i, quantity: i.quantity + editingItem.quantity } : i
          );
        } else {
          return [...withoutOld, {
            ...configuredBundle,
            cartItemId,
            productId: configuredBundle.id,
            quantity: editingItem.quantity
          }];
        }
      });
      setSelectedProductForBundle(null);
      setEditingBundleItem(null);
    } else {
      setCartItems(prev => {
        const existing = prev.find(i => i.cartItemId === cartItemId);
        if (existing) {
          return prev.map(i =>
            i.cartItemId === cartItemId ? { ...i, quantity: i.quantity + 1 } : i
          );
        }
        return [...prev, {
          ...configuredBundle,
          cartItemId,
          productId: configuredBundle.id,
          quantity: 1
        }];
      });
      setSelectedProductForBundle(null);
    }
  };

  const handleUpdateQty = (cartItemId, newQty) => {
    if (newQty <= 0) {
      setCartItems(prev => prev.filter(i => i.cartItemId !== cartItemId));
    } else {
      setCartItems(prev =>
        prev.map(i => i.cartItemId === cartItemId ? { ...i, quantity: newQty } : i)
      );
    }
  };

  const handleRemove = (cartItemId) => {
    setItemToDelete(cartItemId);
  };

  const confirmRemove = () => {
    if (itemToDelete) {
      setCartItems(prev => prev.filter(i => i.cartItemId !== itemToDelete));
      setItemToDelete(null);
    }
  };

  const handleTableSelect = async (table) => {
    setActiveTable(table);
    setActiveTab('pago');

    try {
      // La ocupación se deriva SIEMPRE de las órdenes abiertas. Antes se gateaba
      // por `restaurant_tables.status`, una columna que el POS nunca pone en
      // 'occupied' (solo la escribe el cobro con 'free'): una mesa con pedidos
      // abiertos pero status 'free' vaciaba el carrito y anulaba `activeOrder`,
      // y el siguiente "enviar a cocina" creaba una orden duplicada.
      const orders = await getOpenOrdersForTable(table.id);

      if (!orders.length) {
        setActiveOrders([]);
        setCartItems([]);
        return;
      }

      setActiveOrders(orders);

      // Merge de los ítems de TODAS las órdenes abiertas. Antes solo se cargaba
      // la más reciente (`.limit(1)`), así que los productos de las anteriores
      // quedaban invisibles en el carrito aunque siguieran en la base.
      const parents = orders.flatMap((order) =>
        order.order_items
          .filter((i) => !i.parent_item_id)
          .map((item) => ({ item, order }))
      );

      const mappedItems = parents.map(({ item, order }) => {
        if (item.item_type === 'custom') {
          return {
            cartItemId: `saved-${item.id}`,
            orderId: order.id,
            productId: null,
            type: 'custom',
            name: item.product_name,
            price: Math.round(item.unit_price || 0),
            quantity: item.quantity,
            selectedIngredients: [],
            isSaved: true
          };
        }
        const variantInfo = item.order_item_variants?.[0];
        const variant = variantInfo ? { id: variantInfo.variant_option_id, name: variantInfo.variant_option_name, price_modifier: variantInfo.price_modifier } : null;

        const selectedIngredients = (item.order_item_ingredients || []).map(ing => ({
          id: ing.ingredient_id,
          name: ing.ingredient_name,
          price: ing.price
        }));

        // Reconstruct bundle options if any
        const children = order.order_items.filter(i => i.parent_item_id === item.id);
        const isBundle = children.length > 0;
        const selectedOptions = isBundle ? children.map(child => {
          const childVariant = child.order_item_variants?.[0];
          const childIngs = (child.order_item_ingredients || []).map(ing => ({ name: ing.ingredient_name, price: ing.price }));
          let optName = child.product_name;
          if (childVariant) optName += ` (${childVariant.variant_option_name})`;
          return {
            name: optName,
            price: child.unit_price,
            selectedIngredients: childIngs
          };
        }) : [];

        // En BD, `unit_price` ya incluye base + variante + extras.
        // `getCartItemUnitPrice` vuelve a sumar `selectedIngredients`, así que
        // hay que descontar los extras del `price` para no cobrarlos dos veces
        // (y así el recargo de variante no se pierde).
        // Los combos no tienen ese desglose: su `price` ES el total del combo.
        const unitPrice = Math.round(item.unit_price || 0);
        const basePrice = isBundle
          ? unitPrice
          : Math.max(0, unitPrice - sumExtraIngredients(selectedIngredients));

        return {
          cartItemId: `saved-${item.id}`,
          orderId: order.id, // para repartir el cobro entre varias órdenes
          productId: item.product_id,
          name: item.product_name + (variant ? ` (${variant.name})` : ''),
          image: item.products?.product_images?.[0]?.url || null,
          price: basePrice,
          quantity: item.quantity,
          variant,
          selectedIngredients,
          type: isBundle ? 'bundle' : 'standard',
          selectedOptions,
          isSaved: true
        };
      });

      setCartItems(mappedItems);

      if (orders.length > 1) {
        showToast(`Esta mesa tiene ${orders.length} pedidos abiertos. Se cargaron todos.`);
      }
    } catch (err) {
      console.error("Error loading open orders for table", err);
      setActiveOrders([]);
      setCartItems([]);
    }
  };

  const handleNewOrder = () => {
    if (hasTables) {
      setIsTableModalOpen(true);
      setIsMobileCartOpen(false);
      return;
    }
    setCartItems([]);
    setIsMobileCartOpen(false);
    setAppliedCoupon(null);
    setCouponError('');
  };

  // Vacía por completo el pedido en pantalla: carrito, mesa asignada y cupón.
  // A diferencia de "Nueva orden", no vuelve a preguntar la mesa.
  const handleResetOrder = () => {
    setCartItems([]);
    setActiveTable(null);
    setActiveOrders([]);
    setAppliedCoupon(null);
    setCouponError('');
    setIsMobileCartOpen(false);
    showToast('Pedido reseteado');
  };

  const handleApplyCoupon = async (code) => {
    if (!organization?.id) return;
    setCouponLoading(true);
    setCouponError('');
    try {
      const { applyCouponCode } = await import('../services/couponService');
      const result = await applyCouponCode(code, organization.id, getCartTotal(cartItems), couponEligibleTotal(couponLines(cartItems)));
      if (result.valid) {
        setAppliedCoupon(result.coupon);
        setCouponError('');
        showToast(`Cupón ${result.coupon.code} aplicado`);
      } else {
        setCouponError(result.error);
      }
    } catch (err) {
      setCouponError('Error al validar el cupón.');
    } finally {
      setCouponLoading(false);
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setCouponError('');
  };

  // ── Generación del ticket ──
  // Se dispara desde el modal de pago, en el botón "Guardar y Cerrar" o en
  // "Omitir", NO al cobrar. El orden importa: los datos del cliente se piden
  // después del pago, así que imprimir en handlePaymentConfirm armaba el ticket
  // con la orden todavía sin nombre ni teléfono.
  //
  // El refetch es necesario: el objeto que devuelve el pago no trae los
  // order_items, pagos ni descuento que el ticket necesita, y además garantiza
  // leer los datos del cliente ya guardados.
  const generateTicket = useCallback(async (orderId) => {
    if (!orderId) return;

    // Respeta el toggle de auto-impresión: admin y owner imprimen siempre, el
    // resto depende del ajuste. Un cajero sin impresión no debe empezar a sacar
    // papel por un cambio de orden en el flujo.
    const wantsAutoPrint = localStorage.getItem('pos_auto_print_enabled') === 'true' ||
      (typeof role === 'string' && ['owner', 'admin'].includes(role));
    if (!wantsAutoPrint) return;

    const { data: fullOrder, error } = await supabase
      .from('orders')
      .select(`
        *, discount_amount,
        payments(method, status),
        order_items(*, order_item_variants(variant_option_name), order_item_ingredients(ingredient_name))
      `)
      .eq('id', orderId)
      .single();

    if (error) {
      console.error('No se pudo leer la orden para el ticket:', error);
      import('sonner').then(({ toast }) => toast.error('No se pudo generar el ticket'));
      return;
    }

    setPosPrintOrder(fullOrder);
  }, [role]);

  const handleCharge = () => {
    setIsPaymentModalOpen(true);
  };

  const handlePaymentConfirm = async (method, orderType, deliveryInfo, orderNotes) => {
    try {
      const cartTotal = getCartTotal(cartItems);
      const deliveryFee = deliveryInfo?.deliveryFee || 0;
      const discountAmount = appliedCoupon ? calculateDiscount(appliedCoupon, couponEligibleTotal(couponLines(cartItems))) : 0;
      const total = cartTotal - discountAmount + deliveryFee;
      const subtotal = Math.round(total / (1 + taxRate));
      const tax = total - subtotal;

      let finalOrder;

      // Solo se entra al reparto multi-orden si el carrito realmente referencia
      // ítems de una orden abierta. Si no (carrito solo con ítems nuevos), se
      // cobra como orden nueva: entrar al reparto sin ítems que liquidar
      // limpiaría el carrito sin cobrar nada.
      const canSettleOpenOrders = activeOrders.length > 0 && cartItems.some((i) => !!i.orderId);

      if (canSettleOpenOrders) {
        const primary = activeOrder;
        const newItems = cartItems.filter(i => !i.isSaved);
        if (newItems.length > 0) {
          const { total: newTotal, subtotal: newSubtotal, tax: newTax } = getCartTotalsWithTax(newItems, taxRate);
          await appendItemsToOrder(primary.id, newItems, newTotal, newSubtotal, newTax);
        }

        const paidAt = new Date().toISOString();

        // ── Datos del cliente, ANTES de liquidar e imprimir ──
        // createOrder guarda nombre, teléfono y dirección en el insert, pero esa
        // rama solo corre cuando la orden es nueva. Al cobrar una mesa con
        // pedido en curso se pasaba por el update de totales de más abajo, que no
        // toca estos campos: lo que el cajero escribía en el modal se perdía y el
        // ticket impreso salía sin nombre ni teléfono.
        //
        // Se escribe en la orden canónica (la misma donde se aplican el descuento
        // y el despacho) porque es la que se imprime.
        if (deliveryInfo) {
          const { customerName, customerPhone, deliveryAddress } = deliveryInfo;

          // Mismo helper que usa el modal tras confirmar: además de escribir la
          // orden, da de alta al cliente en `customers` y deja el customer_id
          // enlazado, que es lo que después usa el historial de clientes.
          if (customerName || customerPhone) {
            try {
              await updateOrderCustomer(primary.id, customerName, customerPhone);
            } catch (err) {
              // No se corta el cobro: el pago es lo urgente. Pero el ticket
              // saldría sin el cliente, así que hay que avisar.
              console.error('No se pudieron guardar los datos del cliente:', err);
              import('sonner').then(({ toast }) => toast.warning('El cobro se registró, pero el ticket saldrá sin nombre ni teléfono.'));
            }
          }

          // La dirección no la cubre ese helper, y en reparto es lo que va impreso.
          if (deliveryAddress) {
            const { error: addressError } = await supabase
              .from('orders')
              .update({ delivery_address: deliveryAddress })
              .eq('id', primary.id);

            if (addressError) {
              console.error('No se pudo guardar la dirección de despacho:', addressError);
            }
          }
        }

        // Reparto del cobro: cada orden abierta se liquida con la suma de SUS
        // propios ítems. El descuento y el despacho se aplican a la orden
        // canónica (la más antigua) para que la suma de los pagos sea
        // exactamente lo que se le cobró al cliente.
        const totalByOrder = new Map();
        for (const it of cartItems) {
          if (!it.orderId) continue;
          const line = getCartItemUnitPrice(it) * it.quantity;
          totalByOrder.set(it.orderId, (totalByOrder.get(it.orderId) || 0) + line);
        }

        for (const ord of activeOrders) {
          const ownItems = totalByOrder.get(ord.id);
          // Una orden sin ítems visibles en el carrito no se cobra (cobrar de
          // más sería peor que dejarla pendiente y detectable).
          if (ownItems === undefined) continue;

          const isPrimary = ord.id === primary.id;
          const ordTotal = isPrimary ? total : ownItems;
          const ordSubtotal = isPrimary ? subtotal : Math.round(ownItems / (1 + taxRate));

          await supabase.from('orders').update({
            total: ordTotal,
            subtotal: ordSubtotal,
            tax_amount: ordTotal - ordSubtotal,
            discount_amount: isPrimary ? discountAmount : 0,
            coupon_id: isPrimary ? (appliedCoupon?.id || null) : null,
          }).eq('id', ord.id);

          const { data: existingPayments } = await supabase.from('payments').select('id').eq('order_id', ord.id).eq('status', 'pending');
          if (existingPayments && existingPayments.length > 0) {
            await supabase.from('payments').update({ method, status: 'paid', amount: ordTotal, paid_at: paidAt }).eq('id', existingPayments[0].id);
          } else {
            await supabase.from('payments').insert({ order_id: ord.id, method, amount: ordTotal, status: 'paid', paid_at: paidAt });
          }
        }

        if (activeTable?.id) {
          await supabase.from('restaurant_tables').update({ status: 'free' }).eq('id', activeTable.id);
        }
        finalOrder = primary;
      } else {
        finalOrder = await createOrder(cartItems, method, orderType, total, subtotal, tax, deliveryInfo, orderNotes, deliveryFee, activeTable?.id, discountAmount, appliedCoupon?.id);
      }

      setCartItems([]);
      setIsMobileCartOpen(false);
      setActiveTable(null);
      setActiveOrders([]);
      // Mapa, modal y desplegable muestran el total de las órdenes abiertas: hay
      // que recargarlos o seguirían pintando el monto ya cobrado (en rojo).
      notifyTablesChanged();

      // Incrementar uso del cupón si se aplicó
      if (appliedCoupon?.id) {
        const { incrementCouponUsage } = await import('../services/couponService');
        incrementCouponUsage(appliedCoupon.id).catch(() => {});
      }
      setAppliedCoupon(null);
      setCouponError('');

      return finalOrder;
    } catch (error) {
      console.error('Error creating order:', error);
      import('sonner').then(({ toast }) => toast.error(`Hubo un error al procesar el pago: ${error.message || 'intenta nuevamente'}`));
    }
  };

  const handleSaveOrder = async () => {
    // Guarda contra doble toque: hasta que los ítems quedan marcados como
    // guardados, un segundo toque volvería a leer los mismos ítems sin guardar
    // y los agregaría dos veces a la orden.
    if (isSavingOrder) return;
    setIsSavingOrder(true);
    try {
      const newItems = cartItems.filter(i => !i.isSaved);
      if (newItems.length === 0) return;
      if (!activeTable) {
        showToast('Selecciona una mesa antes de enviar a cocina');
        return;
      }

      const { total: newTotal, subtotal: newSubtotal, tax: newTax } = getCartTotalsWithTax(newItems, taxRate);

      // Se consulta la BD y no el estado local `activeOrders`: si otro terminal
      // ya abrió un pedido en esta mesa, hay que agregarle los ítems a ESA
      // orden, no crear una nueva (que dejaba productos invisibles y dinero
      // sin cobrar).
      const openOrders = await getOpenOrdersForTable(activeTable.id);

      if (openOrders.length > 0) {
        await appendItemsToOrder(openOrders[0].id, newItems, newTotal, newSubtotal, newTax);
      } else {
        await createOrder(newItems, 'pending', 'table', newTotal, newSubtotal, newTax, null, '', 0, activeTable.id);
      }

      // Update cart to mark items as saved locally
      setCartItems(prev => prev.map(item => ({ ...item, isSaved: true })));

      // Refrescar las órdenes abiertas (el append cambió la canónica)
      setActiveOrders(await getOpenOrdersForTable(activeTable.id));
      // El total de la mesa en el mapa y los selectores también cambió
      notifyTablesChanged();

      showToast("¡Productos enviados a cocina!");
    } catch (error) {
      console.error('Error saving order:', error);
      import('sonner').then(({ toast }) => toast.error(`Hubo un error al guardar el pedido: ${error.message || 'intenta nuevamente'}`));
    } finally {
      setIsSavingOrder(false);
    }
  };

  const totalQty = cartItems.reduce((acc, i) => acc + i.quantity, 0);
  const total = getCartTotal(cartItems);
  const subtotal = total / 1.19;

  useDocumentTitle('Punto de Venta');

  if (isPosBlocked) {
    return (
      <>
        <div className="flex h-[100dvh] flex-col items-center justify-center bg-gray-50 p-6 text-center">
          <div className="w-full max-w-sm rounded-3xl border border-gray-200 bg-white p-8 shadow-sm">
            <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-gray-100">
              <Lock className="h-7 w-7 text-gray-700" aria-hidden="true" />
            </div>
            <h2 className="text-xl font-bold text-gray-900">La caja está cerrada</h2>
            {canManageShift ? (
              <>
                <p className="mt-2 text-sm text-gray-500">Abre la caja para empezar a vender y recibir pagos.</p>
                <Button size="lg" className="mt-6 w-full" onClick={() => openShiftModal('open')}>
                  <Store className="mr-2 h-5 w-5" aria-hidden="true" />
                  Abrir caja
                </Button>
              </>
            ) : (
              <p className="mt-2 text-sm text-gray-500">Pide a un vendedor o administrador que abra la caja para empezar a vender.</p>
            )}
            <Button variant="ghost" className="mt-3 w-full" onClick={handleLogout}>
              <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />
              Cerrar sesión
            </Button>
          </div>
          {isAdmin && (
            <Button variant="link" size="sm" className="mt-4 text-gray-500" onClick={() => navigate('/')}>
              Ir al Dashboard
            </Button>
          )}
        </div>
        <ShiftModal
          isOpen={isShiftModalOpen}
          onClose={() => setIsShiftModalOpen(false)}
          type="open"
          settings={shiftSettings}
          organizationId={organization?.id}
          organization={organization}
          onSuccess={handleShiftChange}
        />
      </>
    );
  }

  if (loadingShift) return <PosSkeleton />

  return (
    <div className="h-[100dvh] w-full flex flex-col overflow-hidden">
      <NewOrderAlert />
      {/* Main Content Area */}
      <div className="flex-1 flex flex-col overflow-hidden relative min-h-0">
        {activeTab === 'pago' && (
          <div className="flex-1 flex overflow-hidden w-full">
            <div className="w-full md:w-[60%] overflow-hidden relative">
              <ProductGrid
                organizationId={organization?.id}
                onProductClick={handleProductClick}
                cartItems={cartItems}
                onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
                activeTable={activeTable}
                onChangeTable={() => setIsTableModalOpen(true)}
                role={role}
                hasTables={hasTables}
                logoUrl={organization?.logo_url}
                onAddCustomAmount={allowCustomAmount ? () => setCustomAmountModal({ item: null }) : null}
              />

              {/* Floating Cart Button for Mobile — se oculta con el carrito
                  abierto: queda en z-40 sobre el drawer (también z-40) y en la
                  misma posición, tapando los botones de Cobrar / Agregar. */}
              {cartItems.length > 0 && !isMobileCartOpen && (
                <div className="fixed bottom-6 left-4 right-4 z-40 md:hidden pb-safe">
                  <Button
                    onPointerDown={() => setIsMobileCartOpen(true)}
                    className="relative w-full h-14 shadow-2xl active:scale-[0.98]"
                  >
                    <div className="absolute left-3 bg-white text-black flex items-center justify-center h-8 w-8 rounded-full text-sm font-bold shadow-sm">
                      {totalQty}
                    </div>
                    <span className="font-bold text-[17px] tracking-wide">Ver Pedido ${total.toLocaleString('es-CL')}</span>
                  </Button>
                </div>
              )}
            </div>

            {/* Right Panel: Cart (Hidden on mobile unless open, 40% on desktop) */}
            <div className={`
              ${isMobileCartOpen ? 'fixed inset-0 z-40 bg-white' : 'hidden'}
              md:block md:relative md:w-[40%] overflow-hidden md:z-auto
            `}>
              <CartPanel
                cartItems={cartItems}
                dineInEnabled={organization?.dine_in_enabled === true}
                activeTable={activeTable}
                onClearTable={() => {
                  setActiveTable(null);
                  setActiveOrders([]);
                  setCartItems([]);
                }}
                onSaveOrder={handleSaveOrder}
                isSavingOrder={isSavingOrder}
                onTableSelect={handleTableSelect}
                onRemove={handleRemove}
                onUpdateQty={handleUpdateQty}
                onCharge={handleCharge}
                onNewOrder={handleNewOrder}
                onResetOrder={handleResetOrder}
                isMobile={true}
                onCloseMobile={() => setIsMobileCartOpen(false)}
                onChangeTableMobile={() => setIsTableModalOpen(true)}
                taxRate={taxRate}
                onItemClick={(item) => {
                  if (isCustomCartItem(item)) {
                    setCustomAmountModal({ item });
                    return;
                  }
                  if (item.type === 'bundle') {
                    setSelectedProductForBundle(item);
                    setEditingBundleItem(item);
                    return;
                  }

                  const hasVariants = item.variants && item.variants.length > 0 && item.variants.some(v => v.is_active);
                  const hasExtras = item.ingredients && item.ingredients.length > 0 && item.ingredients.some(i => i.isExtra);
                  if (hasVariants || hasExtras) {
                    setSelectedProductForVariant(item);
                    setEditingCartItem(item);
                  }
                }}
                coupon={appliedCoupon}
                onApplyCoupon={handleApplyCoupon}
                onRemoveCoupon={handleRemoveCoupon}
                couponError={couponError}
                couponLoading={couponLoading}
              />
            </div>
          </div>
        )}

        {activeTab === 'transacciones' && (
          <div className="flex-1 w-full overflow-y-auto">
            <TransactionsView onOpenMobileMenu={() => setIsMobileMenuOpen(true)} />
          </div>
        )}

        {activeTab === 'mesas' && (
          <div className="flex-1 w-full h-full flex flex-col relative">
            <PosFloorMap
              onTableSelect={handleTableSelect}
              onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
            />
          </div>
        )}

        {/* Placeholders for other tabs */}
        {activeTab !== 'pago' && activeTab !== 'transacciones' && activeTab !== 'mesas' && (
          <div className="flex flex-col items-center justify-center h-full bg-gray-50 text-gray-400">
            <p className="text-xl font-medium">Vista de {activeTab} en desarrollo</p>
          </div>
        )}
      </div>

      {/* Mobile Burger Drawer */}
      {isMobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden touch-none">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => setIsMobileMenuOpen(false)}
          />
          {/* Drawer */}
          <div className="relative w-4/5 max-w-xs bg-white h-[100dvh] shadow-2xl flex flex-col animate-in slide-in-from-left duration-200 touch-auto">
            <div className="flex items-center justify-between p-5 border-b border-gray-100">
              <h2 className="font-bold text-lg">Menú</h2>
              <Button
                variant="ghost"
                size="icon-sm"
                onPointerDown={() => setIsMobileMenuOpen(false)}
                className="text-gray-400"
              >
                <X className="size-6" />
              </Button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-scroll overscroll-y-contain touch-pan-y [-webkit-overflow-scrolling:touch]">
              <div className="px-8 py-2">
                <PrepTimeSelector menuVariant />
              </div>
              <div className="py-0">
                {getNavItems(role, organization?.dine_in_enabled === true, isAdmin).map(({ id, label, icon: Icon }) => (
                  <Button
                    key={id}
                    variant="ghost"
                    onClick={() => {
                      if (id === 'cocina') {
                        navigate('/kitchen');
                      } else if (id === 'dashboard') {
                        navigate('/');
                      } else {
                        setActiveTab(id);
                      }
                      setIsMobileMenuOpen(false);
                    }}
                    className="w-full flex items-center justify-start gap-4 px-8 h-14 transition-colors rounded-none text-gray-900 font-medium hover:bg-gray-50"
                  >
                    <Icon className="size-6 text-gray-900" />
                    <span className="text-base">{label}</span>
                  </Button>
                ))}
              </div>
              <div className="p-0">
                {shiftsEnabled && canManageShift && (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      openShiftModal(currentShift ? 'close' : 'open');
                      setIsMobileMenuOpen(false);
                    }}
                    className="w-full flex items-center justify-start gap-4 px-8 h-14 text-base text-gray-900 hover:text-gray-900 hover:bg-gray-50"
                  >
                    {currentShift ? <Lock className="size-6" /> : <Store className="size-6" />}
                    <span className="flex flex-col items-start leading-tight">
                      {currentShift ? 'Cerrar caja' : 'Abrir caja'}
                      {currentShift && (
                        <span className="text-xs font-normal text-gray-500">
                          Abierta desde las {new Date(currentShift.start_time).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      )}
                    </span>
                  </Button>
                )}
                <Button
                  variant="ghost"
                  onClick={() => { setIsMobileMenuOpen(false); openSupportCenter(); }}
                  className="w-full justify-start gap-4 px-8 h-14 text-base text-gray-900 hover:bg-gray-50"
                >
                  <LifeBuoy className="size-6" />
                  Ayuda y soporte
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => { setIsMobileMenuOpen(false); requestChangePin(); }}
                  className="w-full justify-start gap-4 px-8 h-14 text-base text-gray-900 hover:bg-gray-50"
                >
                  <KeyRound className="size-6" />
                  Cambiar mi PIN
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => { setIsMobileMenuOpen(false); requestLogout(); }}
                  className="w-full flex items-center justify-start gap-4 px-8 h-14 text-base text-gray-900 hover:text-gray-900 hover:bg-gray-50"
                >
                  <LogOut className="size-6" />
                  Cerrar Sesión
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Navigation (Hidden on mobile) */}
      <BottomNav active={activeTab} onChange={setActiveTab} role={role} dineInEnabled={organization?.dine_in_enabled === true} isAdmin={isAdmin} onLogout={requestLogout} onChangePin={requestChangePin} shiftEnabled={shiftsEnabled} currentShift={currentShift} canManageShift={canManageShift} onShiftAction={openShiftModal} />

      <ConfirmModal
        isOpen={confirmAction === 'pin'}
        onClose={() => setConfirmAction(null)}
        onConfirm={runConfirmAction}
        icon={KeyRound}
        title="¿Cambiar tu PIN?"
        description={cartItems.length > 0
          ? 'Serás redirigido para definir un nuevo PIN. Tienes productos sin cobrar en el pedido actual y se perderán.'
          : 'Serás redirigido para definir un nuevo PIN de acceso.'}
        confirmLabel="Cambiar PIN"
      />

      <ConfirmModal
        isOpen={confirmAction === 'logout'}
        onClose={() => setConfirmAction(null)}
        onConfirm={runConfirmAction}
        icon={LogOut}
        title="¿Cerrar sesión?"
        description={cartItems.length > 0
          ? 'Tienes productos sin cobrar en el pedido actual. Si cierras sesión, se perderán.'
          : 'Tendrás que volver a ingresar con tu PIN.'}
        confirmLabel="Cerrar sesión"
        confirmVariant="destructive"
      />

      <ShiftModal
        isOpen={isShiftModalOpen}
        onClose={() => setIsShiftModalOpen(false)}
        type={shiftModalType}
        settings={shiftSettings}
        organizationId={organization?.id}
        organization={organization}
        shift={currentShift}
        onSuccess={handleShiftChange}
      />

      <PaymentModal
        isOpen={isPaymentModalOpen}
        onClose={() => setIsPaymentModalOpen(false)}
        cartItems={cartItems}
        onConfirm={handlePaymentConfirm}
        taxRate={taxRate}
        onSaveCustomer={async (id, name, phone) => {
          await updateOrderCustomer(id, name, phone);
        }}
        onGenerateTicket={generateTicket}
      />

      <CustomAmountModal
        isOpen={customAmountModal !== null}
        initialItem={customAmountModal?.item || null}
        onClose={() => setCustomAmountModal(null)}
        onConfirm={handleCustomAmountConfirm}
        onDelete={(cartItemId) => {
          handleRemove(cartItemId);
          setCustomAmountModal(null);
        }}
      />

      <VariantSelectionModal
        isOpen={selectedProductForVariant !== null}
        onClose={() => {
          setSelectedProductForVariant(null);
          setEditingCartItem(null);
        }}
        product={selectedProductForVariant}
        onSelectVariant={handleVariantSelect}
        editingItem={editingCartItem}
        cartItems={cartItems}
        onDelete={(cartItemId) => {
          handleRemove(cartItemId);
          setEditingCartItem(null);
          setSelectedProductForVariant(null);
        }}
      />

      <BundleSelectionModal
        isOpen={selectedProductForBundle !== null}
        onClose={() => {
          setSelectedProductForBundle(null);
          setEditingBundleItem(null);
        }}
        product={selectedProductForBundle}
        onConfirm={handleBundleSelect}
        editingItem={editingBundleItem}
        outOfStockIds={outOfStockIds}
        onDelete={(cartItemId) => {
          handleRemove(cartItemId);
          setEditingBundleItem(null);
          setSelectedProductForBundle(null);
        }}
      />

      <Modal
        isOpen={!!itemToDelete}
        onClose={() => setItemToDelete(null)}
        title="Confirmar eliminación"
        maxWidth="max-w-sm"
      >
        <div className="p-6">
          <p className="text-gray-600 mb-6">
            ¿Estás seguro de que deseas eliminar <strong>{cartItems.find(i => i.cartItemId === itemToDelete)?.name}</strong> del pedido?
          </p>
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => setItemToDelete(null)}
              className="flex-1"
            >
              Cancelar
            </Button>
            <Button
              onClick={confirmRemove}
              variant="destructive"
              className="flex-1">
              Eliminar
            </Button>
          </div>
        </div>
      </Modal>

      {/* Table Selector Modal for Mobile */}
      <TableSelectionListModal
        isOpen={isTableModalOpen}
        onClose={() => setIsTableModalOpen(false)}
        onTableSelect={handleTableSelect}
        onClearTable={() => setActiveTable(null)}
        activeTable={activeTable}
      />

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[100] animate-in slide-in-from-top-4 fade-in duration-300">
          <div className="bg-emerald-500 text-white px-5 py-3.5 rounded-full shadow-2xl flex items-center gap-3 font-bold whitespace-nowrap text-sm sm:text-base border border-emerald-400">
            <div className="bg-white/20 rounded-full p-1.5 flex items-center justify-center">
              <ChefHat className="h-5 w-5 text-white" />
            </div>
            <span>{toastMessage}</span>
          </div>
        </div>
      )}
      <PrintableReceipt order={posPrintOrder} organization={organization} />
    </div>
  );
};

export default PosView;
