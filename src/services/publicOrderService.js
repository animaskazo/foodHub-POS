import { supabase } from '../lib/supabase';
import { parseBundleLimits } from './catalogService';
import { checkInventoryStock, deductInventoryForOrder } from './inventoryService';
import { findCustomerByPhone, upsertCustomerForOrder } from './customerService';
import { getCartItemUnitPrice, getCartItemListUnitPrice, getBundleOptionUnitPrice, getCartTotal } from '../utils/cartTotals';
import { DISCOUNT_COLUMNS } from '../utils/discounts';
import { catalogDiscountFields, orderItemDiscountColumns, couponLines } from '../utils/cartDiscounts';
import { couponEligibleTotal } from '../utils/discounts';
import { normalizeCode, validateCoupon, calculateDiscount } from './couponService';
import { appendItemsToOrder, PAID_PAYMENT_STATUSES } from './orderService';

// ── Get organization by its name (used as public identifier) ──
const ORG_PUBLIC_SELECT = 'id, name, slug, logo_url, cover_url, cover_is_video, description, primary_color, phone, email, address, default_tax_rate, currency, accepts_online_payments, flow_payments_enabled, online_payments_allowed, accepts_local_payments, business_hours, pickup_hours, instant_enabled, scheduling_enabled, delivery_enabled, store_lat, store_lng, delivery_radius_km, delivery_polygon, delivery_fee, delivery_min_order, delivery_mode, delivery_modes, uber_enabled, uber_client_id, uber_client_secret, uber_customer_id, whatsapp_phone_number_id, prep_time, delivery_zones, settings, force_closed, closed_message';
const ORG_PUBLIC_SELECT_LEGACY = ORG_PUBLIC_SELECT.replace(', delivery_modes,', ',');

const isMissingColumnError = (err) =>
  err?.code === 'PGRST204' || /delivery_modes|column .* does not exist/i.test(err?.message || '');

export const getOrganizationByName = async (orgName) => {
  const decoded = decodeURIComponent(orgName).toLowerCase();
  const queryOrg = async (field, value, withModes) => {
    const { data, error } = await supabase
      .from('organizations')
      .select(withModes ? ORG_PUBLIC_SELECT : ORG_PUBLIC_SELECT_LEGACY)
      .ilike(field, value)
      .eq('is_active', true)
      .maybeSingle();
    if (error && withModes && isMissingColumnError(error)) {
      // Fallback pre-migración 058: la columna delivery_modes aún no existe
      return queryOrg(field, value, false);
    }
    if (error) throw error;
    return data;
  };

  const byName = await queryOrg('name', decoded, true);
  if (byName) return byName;
  // Try by slug as fallback
  return queryOrg('slug', decoded, true);
};

// ── Get public catalog (categories + products) ──
export const getPublicCatalog = async (organizationId) => {
  const [categoriesResult, productsResult] = await Promise.all([
    supabase
      .from('categories')
      .select('id, name, image_url, sort_order, parent_id, is_active, show_online')
      .eq('organization_id', organizationId)
      .eq('is_active', true)
      .eq('show_online', true)
      .order('sort_order')
      .order('name'),
    supabase
      .from('products')
      .select(`
        id,
        name,
        base_price,
        description,
        status,
        type,
        sort_order,
        is_featured,
        video_url,
        stock_quantity,
        track_inventory,
        low_stock_threshold,
        ${DISCOUNT_COLUMNS},
        product_categories (
          categories ( id, name, is_active, ${DISCOUNT_COLUMNS} )
        ),
        product_images ( url ),
        variant_groups (
          id, name,
          variant_options ( id, variant_group_id, name, price_modifier, is_active )
        ),
        product_ingredients (
          is_base, is_extra,
          ingredients ( id, name, price, is_active, stock_quantity )
        ),
        bundle_slots (
          id,
          bundle_id,
          name,
          min_selections,
          max_selections,
          sort_order,
          bundle_slot_options (
            id,
            bundle_slot_id,
            product_id,
            variant_id,
            price_modifier,
            is_default,
            sort_order,
            products (
              id,
              name,
              base_price,
              status,
              stock_quantity,
              track_inventory,
              variant_groups (
                id, name,
                variant_options ( id, variant_group_id, name, price_modifier, is_active )
              ),
              product_ingredients (
                is_base, is_extra,
                ingredients ( id, name, price, is_active, stock_quantity )
              )
            )
          )
        )
      `)
      .eq('organization_id', organizationId)
      .eq('status', 'available')
  ]);

  if (categoriesResult.error) throw categoriesResult.error;
  if (productsResult.error) throw productsResult.error;

  const categories = categoriesResult.data || [];
  const rawProducts = productsResult.data || [];

  const products = rawProducts.map(p => {
    const catInfo = p.product_categories?.[0]?.categories;
    const variantGroup = p.variant_groups?.length > 0
      ? p.variant_groups[p.variant_groups.length - 1]
      : null;

    // Map bundle slots if they exist
    const bundleSlots = p.bundle_slots?.length > 0
      ? p.bundle_slots.map(slot => ({
          id: slot.id,
          name: slot.name,
          minSelections: slot.min_selections,
          maxSelections: slot.max_selections,
          options: (slot.bundle_slot_options || []).map(opt => {
            const prod = opt.products;
            const pVariantGroup = prod?.variant_groups?.length > 0
              ? prod.variant_groups[prod.variant_groups.length - 1]
              : null;
            return {
              id: opt.id,
              slotId: opt.bundle_slot_id,
              productId: opt.product_id,
              variantId: opt.variant_id || null,
              name: prod?.name || '',
              status: prod?.status || 'available',
              stockQuantity: prod?.stock_quantity ?? null,
              trackInventory: prod?.track_inventory === true,
              priceModifier: Number(opt.price_modifier || 0),
              isDefault: opt.is_default,
              variants: pVariantGroup?.variant_options?.filter(v => v.is_active) || [],
              ingredients: (prod?.product_ingredients || []).map(pi => {
                if (!pi.ingredients || !pi.ingredients.is_active) return null;
                return { ...pi.ingredients, isBase: pi.is_base, isExtra: pi.is_extra };
              }).filter(Boolean)
            };
          }).sort((a,b) => (b.isDefault ? 1 : 0) - (a.isDefault ? 1 : 0))
        })).sort((a,b) => (a.sort_order || 0) - (b.sort_order || 0))
      : [];

    const { cleanDescription, bundleMinTotal, bundleMaxTotal } = parseBundleLimits(p.description);

    return {
      id: p.id,
      name: p.name,
      price: p.base_price,
      description: cleanDescription,
      bundleMinTotal,
      bundleMaxTotal,
      type: p.type || 'physical',
      sortOrder: p.sort_order ?? Number.MAX_SAFE_INTEGER,
      isFeatured: p.is_featured || false,
      category: catInfo?.name || 'General',
      categoryId: catInfo?.id || 'none',
      image: p.product_images?.[0]?.url || null,
      video: p.video_url || null,
      stockQuantity: p.stock_quantity ?? null,
      trackInventory: p.track_inventory === true,
      lowStockThreshold: p.low_stock_threshold ?? null,
      variants: variantGroup?.variant_options?.filter(v => v.is_active) || [],
      ...catalogDiscountFields(p),
      ingredients: (p.product_ingredients || []).map(pi => {
        if (!pi.ingredients || !pi.ingredients.is_active) return null;
        return { ...pi.ingredients, isBase: pi.is_base, isExtra: pi.is_extra };
      }).filter(Boolean),
      bundleSlots
    };
  }).filter(p => p.categoryId === 'none' || categories.some(c => c.id === p.categoryId))
    .sort((a, b) => {
      const so = (a.sortOrder ?? Number.MAX_SAFE_INTEGER) - (b.sortOrder ?? Number.MAX_SAFE_INTEGER)
      if (so !== 0) return so
      return a.name.localeCompare(b.name)
    });

  return { categories, products };
};

// ── Create a public (online) order ──
export const createPublicOrder = async ({ 
  organizationId, 
  cartItems, 
  customer, 
  notes, 
  paymentMethod = 'cash', 
  paymentStatus = 'pending',
  deliveryType = 'pickup',
  deliveryProvider = null,
  deliveryAddress = null,
  deliveryFee = 0,
  deliveryNotes = null,
  scheduledAt = null,
  referenceCode = null,
  status = null,
  couponCode = null,
  tableId = null
}) => {
  // Mesa por QR: la sucursal sale de la mesa, validada contra la organización
  let branch;
  if (tableId) {
    const table = await getActiveTableForOrg(tableId, organizationId);
    branch = { id: table.branch_id };
  } else {
    const { data: activeBranch, error: branchError } = await supabase
      .from('branches')
      .select('id')
      .eq('organization_id', organizationId)
      .eq('is_active', true)
      .limit(1)
      .single();

    if (branchError || !activeBranch) throw new Error('No se encontró una sucursal activa.');
    branch = activeBranch;
  }

  // Check inventory stock before creating order
  await checkInventoryStock(cartItems);

  // Database trigger `set_order_number_trigger` will automatically generate the order_number

  // Calculate totals (all prices already include IVA for display)
  // Nota: para combos, item.price YA incluye las opciones seleccionadas
  // (calculateBundleTotalGross en ProductDetailView), por lo que no se suman selectedOptions.
  const cartTotal = getCartTotal(cartItems);
  
  // Validar y aplicar cupón si se proporciona (misma regla que el POS)
  let discountAmount = 0;
  let couponId = null;
  if (couponCode && normalizeCode(couponCode)) {
    const { data: coupon } = await supabase
      .from('coupons')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('code', normalizeCode(couponCode))
      .maybeSingle();

    // El cupón no se combina con descuentos de producto/categoría: solo rebaja lo que va a precio normal.
    const couponBase = couponEligibleTotal(couponLines(cartItems));
    if (coupon && couponBase > 0 && validateCoupon(coupon, cartTotal).valid) {
      discountAmount = calculateDiscount(coupon, couponBase);
      couponId = coupon.id;
    }
  }
  
  const total = cartTotal - discountAmount + (deliveryFee || 0);

  const { data: orgData } = await supabase
    .from('organizations')
    .select('default_tax_rate, name, logo_url, address, email')
    .eq('id', organizationId)
    .single();

  const taxRate = orgData?.default_tax_rate ? (Number(orgData.default_tax_rate) / 100) : 0.19;
  const subtotal = Math.round(total / (1 + taxRate));
  const tax = total - subtotal;

// ── Triple deliveryType (pickup|own|uber) → columnas legacy ──
  // delivery_type se mantiene pickup|delivery para no romper POS/emails/impresión.
  // delivery_provider distingue own vs uber_direct (NULL = pickup).
  const normalizedDeliveryType = deliveryType === 'pickup' ? 'pickup' : 'delivery';
  const resolvedProvider = deliveryProvider
    ?? (deliveryType === 'uber' ? 'uber_direct'
      : deliveryType === 'own' ? 'own'
      : deliveryType === 'delivery' ? 'own'
      : null);

  // Insert order (con fallback si la columna delivery_provider aún no existe en DB)
  const baseOrderPayload = {
    organization_id: organizationId,
    branch_id: branch.id,
    order_type: tableId ? 'table' : 'online',
    status: status || (scheduledAt ? 'scheduled' : 'confirmed'),
    scheduled_at: scheduledAt || null,
    customer_name: customer.name,
    customer_phone: customer.phone || null,
    notes: notes || null,
    subtotal,
    tax_amount: tax,
    total,
    discount_amount: discountAmount,
    coupon_id: couponId,
    delivery_type: normalizedDeliveryType,
    delivery_address: deliveryAddress,
    delivery_notes: deliveryNotes,
    delivery_fee: deliveryFee || 0,
    table_id: tableId || null,
  };
  let order = null;
  try {
    const { data, error: orderError } = await supabase
      .from('orders')
      .insert([{ ...baseOrderPayload, delivery_provider: resolvedProvider }])
      .select()
      .single();
    if (orderError) throw orderError;
    order = data;
  } catch (providerErr) {
    // Fallback: columna delivery_provider aún no migrada
    if (providerErr?.code === 'PGRST204' || /delivery_provider/i.test(providerErr?.message || '')) {
      const { data, error: orderError } = await supabase
        .from('orders')
        .insert([baseOrderPayload])
        .select()
        .single();
      if (orderError) throw orderError;
      order = data;
    } else {
      throw providerErr;
    }
  }

  if (!order) throw new Error('No se pudo crear la orden.');

  // Mesa ocupada al recibir el pedido (igual que el POS)
  if (tableId) {
    await supabase.from('restaurant_tables').update({ status: 'occupied' }).eq('id', tableId);
  }

  // Insert items, variants, ingredients, and bundle child options
  for (const item of cartItems) {
    // Full line unit price (base + variante ya en item.price, más ingredientes extra;
    // en combos `price` ya es el total y no se suma nada más).
    const lineUnitPrice = getCartItemUnitPrice(item);

    // Insert parent item
    const { data: insertedItem, error: itemError } = await supabase
      .from('order_items')
      .insert({
        order_id: order.id,
        product_id: item.id,
        product_name: item.name,
        quantity: item.quantity,
        unit_price: lineUnitPrice,
        total_price: lineUnitPrice * item.quantity,
        ...orderItemDiscountColumns(item),
      })
      .select()
      .single();

    if (itemError) throw itemError;

    // Insert parent variants
    if (item.variant) {
      const { error: variantError } = await supabase
        .from('order_item_variants')
        .insert({
          order_item_id: insertedItem.id,
          variant_group_id: item.variant.variant_group_id || null,
          variant_option_id: item.variant.id,
          variant_group_name: 'Variantes',
          variant_option_name: item.variant.name,
          price_modifier: item.variant.price_modifier || 0
        });
      if (variantError) console.error("Error inserting parent variant:", variantError);
    }

    // Insert parent ingredients
    if (item.selectedIngredients && item.selectedIngredients.length > 0) {
      const ingredientInserts = item.selectedIngredients.map(ing => ({
        order_item_id: insertedItem.id,
        ingredient_id: ing.id,
        ingredient_name: ing.name,
        price: ing.price || 0
      }));
      const { error: ingError } = await supabase
        .from('order_item_ingredients')
        .insert(ingredientInserts);
      if (ingError) console.error("Error inserting parent ingredients:", ingError);
    }

    // If it is a bundle/combo, insert child options
    // El desglose hijo incluye variante + extras para que sume el total del combo.
    if (item.type === 'bundle' && item.selectedOptions && item.selectedOptions.length > 0) {
      for (const option of item.selectedOptions) {
        const childQty = (option.quantity || 1) * item.quantity;
        const childPrice = getBundleOptionUnitPrice({
          priceModifier: option.priceModifier ?? option.price ?? 0,
          variant: option.variant,
          selectedIngredients: option.selectedIngredients,
        });
        const { data: insertedChild, error: childError } = await supabase
          .from('order_items')
          .insert({
            order_id: order.id,
            product_id: option.productId || option.id,
            product_name: option.name,
            quantity: childQty,
            unit_price: childPrice,
            total_price: childPrice * childQty,
            parent_item_id: insertedItem.id
          })
          .select()
          .single();

        if (childError) {
          console.error("Error inserting child bundle option:", childError);
          continue;
        }

        // Insert child variant (if any)
        if (option.variant) {
          const { error: variantError } = await supabase
            .from('order_item_variants')
            .insert({
              order_item_id: insertedChild.id,
              variant_group_id: option.variant.variant_group_id || null,
              variant_option_id: option.variant.id,
              variant_group_name: 'Variantes',
              variant_option_name: option.variant.name,
              price_modifier: option.variant.price_modifier || 0
            });
          if (variantError) console.error("Error inserting child variant:", variantError);
        }

        // Insert child ingredients (if any)
        if (option.selectedIngredients && option.selectedIngredients.length > 0) {
          const ingredientInserts = option.selectedIngredients.map(ing => ({
            order_item_id: insertedChild.id,
            ingredient_id: ing.id,
            ingredient_name: ing.name,
            price: ing.price || 0
          }));
          const { error: ingError } = await supabase
            .from('order_item_ingredients')
            .insert(ingredientInserts);
          if (ingError) console.error("Error inserting child ingredients:", ingError);
        }
      }
    }
  }

  // Insert payment
  await supabase.from('payments').insert([{
    order_id: order.id,
    method: paymentMethod,
    status: paymentStatus,
    amount: total,
    reference_code: referenceCode || null,
  }]);

  // Increment coupon usage (non-blocking)
  if (couponId) {
    try {
      const { incrementCouponUsage } = await import('./couponService');
      await incrementCouponUsage(couponId);
    } catch (couponErr) {
      console.error("Error incrementing coupon usage:", couponErr);
    }
  }

  // Deduct inventory (non-blocking)
  try {
    await deductInventoryForOrder(order.id, organizationId, branch.id);
  } catch (invError) {
    console.error("Error deducting inventory:", invError);
  }

  // Save/update customer record
  if (customer.phone) {
    const customerId = await upsertCustomerForOrder(organizationId, {
      phone: customer.phone,
      name: customer.name,
      email: customer.email,
    });
    if (customerId) {
      await supabase.from('orders').update({ customer_id: customerId }).eq('id', order.id);
    }
  }

  // 8. Notify business via email (non-blocking, ecommerce/online orders only)
  sendBusinessSaleNotification({
    order,
    cartItems,
    orgData,
    branchData: branch,
    deliveryType: normalizedDeliveryType,
    deliveryAddress,
    deliveryFee,
    paymentMethod,
    notes,
    channel: 'online',
  });

  return { ...order, customer_email: customer.email, customer_name: customer.name, cart_items: cartItems, org_data: orgData };
};

// Helper: send a non-blocking sale notification email to the business
async function sendBusinessSaleNotification({ order, cartItems, orgData, branchData, deliveryType, deliveryAddress, deliveryFee, paymentMethod, notes, channel = 'online' }) {
  const orgEmail = orgData?.email;

  try {
    const { sendEmail } = await import('./emailService.js');
    const items = cartItems.map(item => ({
      product_name: item.name + (item.variant ? ` (${item.variant.name})` : ''),
      quantity: item.quantity,
      total_price: getCartItemUnitPrice(item) * item.quantity,
      original_total_price: getCartItemListUnitPrice(item) * item.quantity,
    }));
    await sendEmail({
      type: 'sale_notification',
      email: orgEmail || null,
      data: {
        organization_id: orgData?.id,
        order_number: order.order_number,
        order_type: channel,
        channel,
        delivery_type: deliveryType,
        delivery_address: deliveryAddress || null,
        delivery_fee: deliveryFee || 0,
        customer_name: order.customer_name || 'Cliente',
        customer_phone: order.customer_phone || null,
        total: order.total,
        subtotal: order.subtotal,
        discount_amount: order.discount_amount || 0,
        payment_method: paymentMethod || 'cash',
        notes: notes || null,
        items,
        organization: {
          id: order.organization_id,
          name: orgData?.name || 'FoodHub',
          logo_url: orgData?.logo_url || null,
        },
        branch: {
          name: branchData?.name || '',
          address: orgData?.address || '',
        },
      },
    });
  } catch (err) {
    // Non-blocking: log but don't propagate
    console.error('[Business email] Error sending sale notification:', err);
  }
}

// ── Get public order details by its ID (for confirmation page) ──
export const getPublicOrderById = async (orderId) => {
  const buildSelect = (withProvider) => `
      id,
      order_number,
      total,
      subtotal,
      tax_amount,
      discount_amount,
      notes,
      status,
      created_at,
      scheduled_at,
      delivery_type,
      delivery_address,
      delivery_fee,${withProvider ? `
      delivery_provider,` : ''}
      customer_name,
      customer_phone,
      uber_delivery_id,
      uber_tracking_url,
      uber_status,
      payments ( method, reference_code, payment_details ),
      order_items (
        id,
        parent_item_id,
        product_name,
        quantity,
        unit_price,
        total_price,
        discount_amount,
        order_item_variants (
          variant_option_name
        ),
        order_item_ingredients (
          ingredient_name
        )
      )
    `;
  const { data, error } = await supabase
    .from('orders')
    .select(buildSelect(true))
    .eq('id', orderId)
    .maybeSingle();

  if (!error) return data;
  // Fallback si la columna delivery_provider aún no existe en DB (pre-migración 058)
  if (error?.code === 'PGRST204' || /delivery_provider/i.test(error?.message || '')) {
    const retry = await supabase
      .from('orders')
      .select(buildSelect(false))
      .eq('id', orderId)
      .maybeSingle();
    if (retry.error) throw retry.error;
    return retry.data;
  }
  throw error;
};

// ── Search public customer profile by organization and phone number ──
export const getCustomerByPhone = async (organizationId, phone) => {
  const customer = await findCustomerByPhone(organizationId, phone);
  if (!customer) return null;
  return { full_name: customer.full_name, email: customer.email };
};

// ── Mesa por código QR (restaurant_tables.qr_token) ──
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const getTableByQrToken = async (token, organizationId) => {
  const clean = String(token || '').trim();
  if (!UUID_RE.test(clean) || !organizationId) return null;
  const { data, error } = await supabase
    .from('restaurant_tables')
    .select('id, name, branch_id, branches!inner(organization_id)')
    .eq('qr_token', clean)
    .eq('branches.organization_id', organizationId)
    .maybeSingle();
  if (error) {
    console.error('[QR mesa] Error buscando mesa:', error);
    return null;
  }
  return data || null;
};

const getActiveTableForOrg = async (tableId, organizationId) => {
  const { data, error } = await supabase
    .from('restaurant_tables')
    .select('id, branch_id, branches!inner(organization_id)')
    .eq('id', tableId)
    .eq('branches.organization_id', organizationId)
    .maybeSingle();
  if (error || !data) throw new Error('La mesa no está disponible para pedidos.');
  return data;
};

// Cuenta abierta de la mesa (sin datos personales), vía función de base de datos
export const getTableAccount = async (token, accountPaymentId = null) => {
  const clean = String(token || '').trim();
  if (!clean) return null;
  const { data, error } = await supabase.rpc('get_table_account', {
    p_token: clean,
    p_account_payment: accountPaymentId || null,
  });
  if (error) {
    console.error('[QR mesa] Error leyendo la cuenta:', error);
    return null;
  }
  return data || null;
};

// ── Agregar productos al pedido abierto de la mesa ──
// Usa el pedido más reciente de la mesa que siga abierto y no tenga pagos.
// Devuelve null si no hay ninguno, y entonces se crea un pedido nuevo.
export const appendToTableOrder = async ({ organizationId, tableId, cartItems }) => {
  const { data: candidates, error } = await supabase
    .from('orders')
    .select('id, order_number, total, subtotal, tax_amount, status, created_at, payments(status)')
    .eq('table_id', tableId)
    .eq('order_type', 'table')
    .in('status', ['confirmed', 'preparing', 'ready'])
    .order('created_at', { ascending: false });
  if (error) throw error;

  const target = (candidates || []).find(
    (o) => !(o.payments || []).some((p) => PAID_PAYMENT_STATUSES.includes(p.status))
  );
  if (!target) return null;

  await checkInventoryStock(cartItems);

  const cartTotal = getCartTotal(cartItems);
  const { data: orgData } = await supabase
    .from('organizations')
    .select('default_tax_rate')
    .eq('id', organizationId)
    .single();
  const taxRate = orgData?.default_tax_rate ? Number(orgData.default_tax_rate) / 100 : 0.19;
  const subtotal = Math.round(cartTotal / (1 + taxRate));
  const tax = cartTotal - subtotal;

  await appendItemsToOrder(target.id, cartItems, cartTotal, subtotal, tax);

  return {
    id: target.id,
    order_number: target.order_number,
    total: Number(target.total) + cartTotal,
  };
};

// "Seguir mi pedido": busca un pedido online del local por número y teléfono del cliente.
// Devuelve { id, order_number } o null si no coincide.
export const findPublicOrder = async ({ organizationId, orderNumber, phone }) => {
  const { data, error } = await supabase.rpc('public_find_order', {
    p_organization_id: organizationId,
    p_order_number: orderNumber,
    p_phone: phone,
  });
  if (error) throw error;
  return data?.[0] || null;
};
