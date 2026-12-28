import React, { useState, useMemo, useRef, useEffect } from 'react';
import { discountedPrice, offerPercent } from '../../utils/cartDiscounts';
import { X, Plus, Check, MapPin, ExternalLink, Clock, ChefHat, ShoppingBag } from 'lucide-react';
import ProductDetailView from './ProductDetailView';
import ProductMedia from './ProductMedia';
import ProductImageFallback from '../ui/ProductImageFallback';
import Modal from '../ui/Modal';
import { getOutOfStockProductIds } from '../../services/inventoryService';
import { defaultSelectionsForSlot, bundleHasChoices } from '../../utils/bundleSelections';
import { getCartTotal } from '../../utils/cartTotals';

const fmt = (n) => Math.round(n).toLocaleString('es-CL');

// ── Product Card ──────────────────────────────────────────────
const ProductCard = ({ product, quantity, cartItemId, onAdd, onAddDirect, onUpdateQty, onRemoveItem, isOutOfStock, orderingBlocked = false, logoUrl = null }) => {
  const [tapped, setTapped] = useState(false);
  const hasVariants = product.variants?.length > 0;
  const hasExtras = product.ingredients?.some(i => i.isExtra);
  const isConfigurable = product.type === 'bundle' || hasVariants || hasExtras;

  const displayPrice = useMemo(() => {
    if (hasVariants) {
      const minPrice = product.variants.reduce((min, v) => {
        const price = product.price + (v.price_modifier || 0);
        return price < min ? price : min;
      }, Infinity);
      return minPrice;
    }
    return product.price;
  }, [product, hasVariants]);
  const shown = discountedPrice(product, displayPrice, 'online');
  const percentOff = offerPercent(shown.price, shown.originalPrice);

  const handleTap = (e) => {
    if (e) e.stopPropagation();
    setTapped(true);
    setTimeout(() => setTapped(false), 200);
    onAdd(product);
  };

  return (
    <div
      onClick={handleTap}
      className={`group bg-white rounded-2xl overflow-hidden isolate border border-gray-200/60 transition-all duration-200 ${isOutOfStock ? 'opacity-70 grayscale' : 'active:scale-[0.97] cursor-pointer'} flex flex-col h-full ${tapped ? 'scale-[0.97]' : ''}`}
    >
      {/* Image */}
      <div className="aspect-square bg-gray-100 relative overflow-hidden shrink-0 rounded-t-2xl isolate">
        {shown.originalPrice && !isOutOfStock ? (
          <span className="absolute left-2 top-2 z-10 rounded-full bg-rose-600 px-2 py-0.5 text-xs font-extrabold tabular-nums text-white shadow-sm">
            {percentOff > 0 ? `−${percentOff}%` : 'Oferta'}
          </span>
        ) : null}
        {product.image ? (
          (product.video || product.videoUrl) ? (
            <ProductMedia
              image={product.image}
              video={product.video || product.videoUrl}
              alt={product.name}
              imgClassName="w-full h-full object-cover"
            />
          ) : (
            <img
              src={product.image}
              alt={product.name}
              className="w-full h-full object-cover transform-gpu will-change-transform transition-transform duration-500 ease-out motion-safe:[@media(hover:hover)]:group-hover:scale-[1.1]"
              loading="lazy"
            />
          )
        ) : (
          <ProductImageFallback logoUrl={logoUrl} alt={product.name} className="w-full h-full" />
        )}
        {isOutOfStock && (
          <div className="absolute top-2.5 left-2.5 bg-red-500 text-white text-[10px] font-bold px-2 py-1 rounded-md shadow z-10 border border-red-400">
            Sin stock
          </div>
        )}
        {product.isFeatured && (
          <div className={`absolute left-2.5 z-10 w-6 h-6 rounded-full bg-yellow-400 flex items-center justify-center shadow-sm border border-yellow-300 ${isOutOfStock ? 'top-12' : 'top-2.5'}`}>
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-3.5 h-3.5 text-white">
              <path fillRule="evenodd" d="M10.788 3.21c.448-1.077 1.976-1.077 2.424 0l2.082 5.006 5.404.434c1.164.093 1.636 1.545.749 2.305l-4.117 3.527 1.257 5.273c.271 1.136-.964 2.033-1.96 1.425L12 18.354 7.373 21.18c-.996.608-2.231-.29-1.96-1.425l1.257-5.273-4.117-3.527c-.887-.76-.415-2.212.749-2.305l5.404-.434 2.082-5.005Z" clipRule="evenodd" />
            </svg>
          </div>
        )}
        {quantity > 0 && (
          <div className="absolute top-2.5 right-2.5 w-7 h-7 bg-blue-600 rounded-full flex items-center justify-center shadow-lg shadow-black/25 z-10">
            <Check className="h-4 w-4 text-white" strokeWidth={3.5} />
          </div>
        )}

        {/* Floating Add/Counter inside image */}
        <div className="absolute bottom-2.5 right-2.5 z-10" onClick={(e) => e.stopPropagation()}>
          {orderingBlocked ? (
            <span className="px-3 h-8 bg-gray-900/80 text-white rounded-full flex items-center font-extrabold text-xs">
              Cerrado
            </span>
          ) : quantity > 0 ? (
            isConfigurable ? (
              <button
                onClick={handleTap}
                className="h-8 px-3 bg-blue-600 text-white rounded-full flex items-center gap-1 font-bold text-xs shadow-lg hover:bg-blue-700 transition-colors"
              >
                <span>{quantity}</span>
                <Plus className="h-3.5 w-3.5" />
              </button>
            ) : (
              <div
                className="flex items-center bg-blue-600 text-white rounded-full h-8 p-0.5 gap-1.5 shadow-lg"
              >
                <button
                  onClick={(e) => {
                    if (quantity === 1) {
                      onRemoveItem(cartItemId);
                    } else {
                      onUpdateQty(cartItemId, quantity - 1);
                    }
                  }}
                  className="w-7 h-7 rounded-full flex items-center justify-center font-bold hover:bg-blue-700 active:scale-90 transition-transform text-white text-sm"
                >
                  −
                </button>
                <span className="font-extrabold text-sm min-w-[12px] text-center">{quantity}</span>
                <button
                  onClick={onAddDirect}
                  className="w-7 h-7 rounded-full flex items-center justify-center font-bold hover:bg-blue-700 active:scale-90 transition-transform text-white text-sm"
                >
                  +
                </button>
              </div>
            )
          ) : isOutOfStock ? (
            <button
              disabled
              className="px-3 h-8 bg-gray-200 text-gray-500 rounded-full flex items-center gap-1 font-extrabold text-xs cursor-not-allowed"
              aria-label={`Agotado ${product.name}`}
            >
              <span>Agotado</span>
            </button>
          ) : (
            <button
              onClick={(e) => {
                if (isConfigurable) {
                  onAdd(product);
                } else {
                  onAddDirect();
                }
              }}
              className="px-3 h-8 bg-white text-gray-900 rounded-full flex items-center gap-1 font-extrabold text-xs active:scale-90 transition-transform shadow-lg shadow-black/20 border border-gray-100/50 hover:bg-gray-50"
              aria-label={`Agregar ${product.name}`}
            >
              <span>Agregar</span>
              <Plus className="h-3 w-3 text-gray-900" />
            </button>
          )}
        </div>
      </div>

      {/* Info */}
      <div className="p-3 flex flex-col justify-between flex-1">
        <div>
          {/* Price */}
          <div className="mb-1 flex flex-wrap items-baseline gap-x-1.5">
            <span className={`font-extrabold text-base tabular-nums ${shown.originalPrice ? 'text-rose-600' : 'text-gray-900'}`}>
              {hasVariants ? 'Desde ' : ''}${fmt(shown.price)}
            </span>
            {shown.originalPrice ? (
              <span className="text-sm tabular-nums text-gray-400 line-through">
                <span className="sr-only">Antes </span>${fmt(shown.originalPrice)}
              </span>
            ) : null}
          </div>

          {/* Name */}
          <p className="font-semibold text-gray-900 text-sm leading-snug line-clamp-2 mb-1">
            {product.name}
          </p>

          {/* Description */}
          {product.description && (
            <p className="text-xs text-gray-400 line-clamp-2 leading-relaxed">{product.description}</p>
          )}
        </div>
      </div>
    </div>
  );
};


// ── Menu Section (Step 1) ─────────────────────────────────────
const MenuSection = ({ org, categories, products, cartItems, onAddItem, onUpdateQty, onRemoveItem, onViewCart, isOpen, orderingBlocked = false, onTrackOrder }) => {
  const [activeCategory, setActiveCategory] = useState('all');
  const [isHoursModalOpen, setIsHoursModalOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [logoFlipping, setLogoFlipping] = useState(false);
  const [outOfStockIds, setOutOfStockIds] = useState([]);

  useEffect(() => {
    let cancelled = false;
    if (org?.id) {
      getOutOfStockProductIds(org.id)
        .then(ids => { if (!cancelled) setOutOfStockIds(ids); })
        .catch(() => { });
    } else {
      setOutOfStockIds([]);
    }
    return () => { cancelled = true; };
  }, [org?.id]);

  const totalQty = cartItems.reduce((s, i) => s + i.quantity, 0);
  // Incluye ingredientes extra (estándar) sin duplicar opciones de combos.
  const totalPrice = getCartTotal(cartItems);
  const catRefs = useRef({});
  const catBarRef = useRef(null);
  const stickyBarRef = useRef(null);
  const heroRef = useRef(null);
  const coverRef = useRef(null);
  const infoRef = useRef(null);
  const titleRef = useRef(null);
  const logoRef = useRef(null);
  const observerRef = useRef(null);
  const isClickScrolling = useRef(false);
  const [scrollProgress, setScrollProgress] = useState({ t: 0, stuck: false });

  useEffect(() => {
    const onScroll = () => {
      const titleEl = titleRef.current;
      const bar = stickyBarRef.current;
      if (!titleEl || !bar) return;
      const titleTop = titleEl.getBoundingClientRect().top;
      const start = 48;
      const end = start - 150;
      const t = Math.min(1, Math.max(0, (start - titleTop) / (start - end)));
      const stuck = bar.getBoundingClientRect().top <= 40;
      setScrollProgress({ t, stuck });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, [isOpen]);

  useEffect(() => {
    if (!window.IntersectionObserver) return;
    const observer = new IntersectionObserver((entries) => {
      if (isClickScrolling.current) return;
      const visibleEntries = entries.filter(e => e.isIntersecting);
      if (visibleEntries.length > 0) {
        const sorted = visibleEntries.sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        const topId = sorted[0].target.id.replace('category-', '');
        setActiveCategory(topId);
        scrollCategoryIntoView(topId);
      }
    }, { rootMargin: '-100px 0px -40% 0px', threshold: 0.1 });

    observerRef.current = observer;

    // Slight delay to ensure elements are rendered
    setTimeout(() => {
      const elements = document.querySelectorAll('[id^="category-"]');
      elements.forEach(el => observer.observe(el));
    }, 500);

    return () => observer.disconnect();
  }, [categories, products]);

  const filteredProducts = useMemo(() => {
    return products;
  }, [products]);

  const cartInfoMap = useMemo(() => {
    const map = {};
    cartItems.forEach(item => {
      if (!map[item.id]) {
        map[item.id] = { quantity: 0, cartItemId: item.cartItemId };
      }
      map[item.id].quantity += item.quantity;
    });
    return map;
  }, [cartItems]);

  const groupedProducts = useMemo(() => {
    const groups = {};
    filteredProducts.forEach(p => {
      const catId = p.categoryId || 'other';
      if (!groups[catId]) groups[catId] = [];
      groups[catId].push(p);
    });
    return groups;
  }, [filteredProducts]);

  const handleProductTap = (product) => {
    setSelectedProduct(product);
  };

  const handleAddDirect = (p) => {
    if (p.type === 'bundle') {
      // Los combos con opciones reales (multi-selección, varias opciones o
      // personalización) deben configurarse en el modal sin preselección.
      if (bundleHasChoices(p.bundleSlots)) {
        handleProductTap(p);
        return;
      }

      // Si la opción automática está sin stock, abrir el detalle para
      // mostrarla como "Sin stock" en vez de agregarla directo.
      const isOptOut = (opt) =>
        (outOfStockIds || []).includes(opt?.productId) || opt?.status === 'unavailable';
      const hasOutDefault = (p.bundleSlots || []).some(slot =>
        defaultSelectionsForSlot(slot).some(sel => {
          const optObj = slot.options?.find(o => o.id === sel.optionId);
          return optObj && isOptOut(optObj);
        })
      );
      if (hasOutDefault) {
        handleProductTap(p);
        return;
      }

      const defaultOptionsList = p.bundleSlots?.flatMap(slot =>
        defaultSelectionsForSlot(slot).map(sel => ({
          slotId: slot.id,
          slotName: slot.name,
          optionId: sel.optionId,
          productId: sel.productId,
          name: sel.name,
          originalName: sel.name,
          price: sel.priceModifier || 0,
          quantity: 1,
          variant: sel.variant,
          selectedIngredients: []
        }))
      ) || [];

      onAddItem({
        ...p,
        quantity: 1,
        price: p.price,
        selectedOptions: defaultOptionsList
      });
    } else {
      onAddItem({ ...p, quantity: 1, selectedIngredients: [], variant: null });
    }
  };

  const scrollCategoryIntoView = (catId) => {
    if (catRefs.current[catId] && catBarRef.current) {
      catRefs.current[catId].scrollIntoView({ inline: 'center', behavior: 'smooth', block: 'nearest' });
    }
  };

  const categoriesToRender = categories;
  const renderFallback = groupedProducts['other']?.length > 0;
  const { t, stuck } = scrollProgress;
  // Con cierre temporal la barra roja ocupa h-8: el offset sticky es top-8 igual que local cerrado
  const effectiveOpen = isOpen && !orderingBlocked;

  return (
    <div className="flex flex-col min-h-0">
      {/* Header del Negocio (Cover, Logo y Info) */}
      {org && (
        <div ref={heroRef} className="max-w-3xl mx-auto w-full shrink-0">
          <div
            ref={coverRef}
            className="w-full h-[178px] md:h-[240px] bg-gray-100 bg-cover bg-center relative border-gray-200/50"
            style={(!org.cover_is_video && org.cover_url) ? { backgroundImage: `url(${org.cover_url})` } : { backgroundImage: 'linear-gradient(135deg, #f3f4f6 0%, #e5e7eb 100%)' }}
          >
            {org.cover_is_video && org.cover_url && (
              <video
                src={org.cover_url}
                autoPlay
                muted
                loop
                playsInline
                className="absolute inset-0 w-full h-full object-cover"
              />
            )}
            {/* Logo - coin flip with two faces */}
            <div
              ref={logoRef}
              className={`absolute -bottom-8 left-5 w-20 h-20 md:w-24 md:h-24 cursor-pointer select-none z-30 ${logoFlipping ? 'logo-coin-flip' : ''}`}
              style={{ transformStyle: 'preserve-3d', perspective: '600px' }}
              onClick={() => {
                if (logoFlipping) return;
                setLogoFlipping(true);
                setTimeout(() => setLogoFlipping(false), 1450);
              }}
            >
              {/* Front face: logo */}
              <div
                className="absolute inset-0 rounded-full bg-white border-2 border-white shadow-md overflow-hidden bg-cover bg-center flex items-center justify-center"
                style={{
                  backfaceVisibility: 'hidden',
                  WebkitBackfaceVisibility: 'hidden',
                  ...(org.logo_url ? { backgroundImage: `url(${org.logo_url})` } : {})
                }}
              >
                {!org.logo_url && <span className="text-4xl">🏬</span>}
              </div>
              {/* Back face: white */}
              <div
                className="absolute inset-0 rounded-full bg-white border-2 border-white shadow-md"
                style={{
                  backfaceVisibility: 'hidden',
                  WebkitBackfaceVisibility: 'hidden',
                  transform: 'rotateY(180deg)'
                }}
              />
            </div>
            {onTrackOrder && (
              <button
                type="button"
                onClick={onTrackOrder}
                className="absolute right-3 top-3 z-30 inline-flex min-h-9 items-center gap-1.5 rounded-full bg-white/95 px-3.5 text-[13px] font-bold text-gray-900 shadow-md backdrop-blur transition-colors hover:bg-white active:scale-95 focus-visible:outline-2 focus-visible:outline-black"
              >
                <ShoppingBag className="h-4 w-4 shrink-0" aria-hidden="true" /> Seguir mi pedido
              </button>
            )}
          </div>

          <div ref={infoRef} className="pt-10 pb-2 px-4">
            <h1
              ref={titleRef}
              className="font-black text-3xl md:text-4xl text-gray-900 tracking-tight mb-2"
            >
              {org.name}
            </h1>

            {org.description && (
              <p className="text-[14px] md:text-[15px] text-gray-600 leading-relaxed max-w-2xl">
                {org.description}
              </p>
            )}
            {(org.business_hours || org.address || org.prep_time) && (
              <div className="mt-3.5 flex flex-wrap gap-2">
                {isOpen && org.prep_time > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs font-semibold leading-4 text-gray-700">
                    <ChefHat className="h-3.5 w-3.5 shrink-0 text-gray-500" /> Tiempo de cocina aprox. {org.prep_time} min
                  </span>
                )}
                {org.business_hours && (
                  <button
                    onClick={() => setIsHoursModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs font-semibold leading-4 text-gray-700 transition-colors hover:bg-gray-100 active:scale-95"
                  >
                    <Clock className="h-3.5 w-3.5 shrink-0 text-gray-500" /> Horarios
                  </button>
                )}
                {org.address && (
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(org.address)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs font-semibold leading-4 text-gray-700 transition-colors hover:bg-gray-100 active:scale-95"
                  >
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-gray-500" /> Ver ubicación
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <div
        ref={stickyBarRef}
        className={`sticky z-20 bg-white transition-all duration-300 ease-out ${stuck ? 'shadow-sm' : ''} ${effectiveOpen ? 'top-0' : 'top-8'}`}
      >
        {/* Store name */}
        <div
          className={`max-w-3xl mx-auto px-4 pt-2 pb-1 flex items-center gap-2.5 overflow-hidden transition-[max-height,transform] duration-300 ease-out ${t > 0.05 ? 'max-h-14' : 'max-h-0'}`}
          style={{ opacity: t, transform: `translateY(${(1 - t) * 6}px)` }}
        >
          {org?.logo_url && (
            <div
              className="w-8 h-8 rounded-full bg-cover bg-center border border-gray-100 shrink-0"
              style={{ backgroundImage: `url(${org.logo_url})` }}
            />
          )}
          <h2 className="font-black text-gray-900 text-lg tracking-tight truncate">{org?.name}</h2>
        </div>
        {/* Category pills */}
        <div ref={catBarRef} className="flex gap-2 px-4 pt-2 pb-3 overflow-x-auto hide-scrollbar">
          {[{ id: 'all', name: 'Todos' }, ...categories].map(cat => (
            <button
              key={cat.id}
              ref={el => { catRefs.current[cat.id] = el; }}
              onClick={() => {
                setActiveCategory(cat.id);
                scrollCategoryIntoView(cat.id);
                isClickScrolling.current = true;
                if (cat.id === 'all') {
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                } else {
                  const el = document.getElementById(`category-${cat.id}`);
                  if (el) {
                    const y = el.getBoundingClientRect().top + window.scrollY - 100;
                    window.scrollTo({ top: y, behavior: 'smooth' });
                  }
                }
                setTimeout(() => { isClickScrolling.current = false; }, 800);
              }}
              className={`shrink-0 px-4 py-1.5 rounded-full text-sm font-bold transition-all ${activeCategory === cat.id
                ? 'bg-black text-white shadow'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
      </div>

      {/* Products grid */}
      <div className={`flex-1 ${selectedProduct ? 'overflow-hidden' : 'overflow-y-auto'}`}>
        <div className="max-w-3xl mx-auto px-4 py-4">
          {filteredProducts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-gray-300">
              <span className="text-5xl mb-4">🔍</span>
              <p className="font-semibold text-lg text-gray-400">Sin resultados</p>
              <p className="text-sm text-gray-400 mt-1">Intenta con otro término</p>
            </div>
          ) : (
            <div className="space-y-8">
              {categoriesToRender.map(cat => {
                const prods = groupedProducts[cat.id] || [];
                if (prods.length === 0) return null;

                return (
                  <div key={cat.id} id={`category-${cat.id}`} className="space-y-4">
                    <h3 className="font-extrabold text-xl text-gray-900 pb-2 mb-1 px-1 sticky bg-white z-10 pt-2 top-0">
                      {cat.name}
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {prods.map(p => (
                        <ProductCard
                          key={p.id}
                          product={p}
                          quantity={cartInfoMap[p.id]?.quantity || 0}
                          cartItemId={cartInfoMap[p.id]?.cartItemId || null}
                          onAdd={handleProductTap}
                          onAddDirect={() => handleAddDirect(p)}
                          onUpdateQty={onUpdateQty}
                          onRemoveItem={onRemoveItem}
                          isOutOfStock={outOfStockIds.includes(p.id)}
                          orderingBlocked={orderingBlocked}
                          logoUrl={org?.logo_url}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}

              {renderFallback && (
                <div id="category-other" className="space-y-4">
                  <h3 className="font-extrabold text-xl text-gray-900 pb-2 mb-1 px-1 sticky bg-white z-10 pt-2 top-0">
                    Otros
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {groupedProducts['other'].map(p => (
                      <ProductCard
                        key={p.id}
                        product={p}
                        quantity={cartInfoMap[p.id]?.quantity || 0}
                        cartItemId={cartInfoMap[p.id]?.cartItemId || null}
                          onAdd={handleProductTap}
                          onAddDirect={() => handleAddDirect(p)}
                          onUpdateQty={onUpdateQty}
                          onRemoveItem={onRemoveItem}
                          isOutOfStock={outOfStockIds.includes(p.id)}
                          orderingBlocked={orderingBlocked}
                          logoUrl={org?.logo_url}
                        />
                      ))}
                    </div>
                  </div>
              )}
            </div>
          )}
          {/* Bottom spacing for floating button */}
          <div className="h-24" />
        </div>
      </div>

      {/* Floating cart button */}
      {totalQty > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-20 p-4 bg-gradient-to-t from-gray-50 via-gray-50/90 to-transparent pt-8">
          <div className="max-w-3xl mx-auto">
            <button
              onClick={onViewCart}
              className="relative w-full h-16 bg-black text-white font-bold rounded-full flex items-center justify-between px-8 shadow-2xl hover:bg-gray-900 transition-colors active:scale-[0.98]"
            >
              <span className="bg-white/20 text-white text-base font-extrabold px-3 py-0.5 rounded-full z-10">
                {totalQty}
              </span>
              <span className="absolute left-1/2 -translate-x-1/2 text-[17px] tracking-wide z-10">Ver Pedido</span>
              <span className="text-lg font-extrabold z-10">${totalPrice.toLocaleString('es-CL')}</span>
            </button>
          </div>
        </div>
      )}

      {/* Product Detail View (Independent Full Screen) */}
      {selectedProduct && (
        <ProductDetailView
          product={selectedProduct}
          isOutOfStock={outOfStockIds.includes(selectedProduct.id)}
          orderingBlocked={orderingBlocked}
          logoUrl={org?.logo_url}
          outOfStockIds={outOfStockIds}
          onAdd={(productToAdd) => {
            onAddItem({
              ...productToAdd,
              selectedIngredients: productToAdd.selectedIngredients || [],
              variant: productToAdd.variant || null
            });
            setSelectedProduct(null);
          }}
          onBack={() => setSelectedProduct(null)}
        />
      )}

      {/* Hours Modal */}
      <Modal isOpen={isHoursModalOpen} onClose={() => setIsHoursModalOpen(false)} title="Horarios de Atención">
        <div className="p-4 mb-2">
          <div className="flex items-center gap-2.5 text-gray-800 font-bold mb-4">
            <Clock className="w-5 h-5 text-gray-500" />
            <span className="text-[15px]">Disponibilidad Semanal</span>
          </div>
          <div className="space-y-1">
            {org?.business_hours && ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map(day => {
              const daysTranslations = { mon: 'Lunes', tue: 'Martes', wed: 'Miércoles', thu: 'Jueves', fri: 'Viernes', sat: 'Sábado', sun: 'Domingo' };
              const hours = org.business_hours[day];
              const todayStr = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date().getDay()];
              const isToday = day === todayStr;
              const isClosed = !hours || hours.closed;

              return (
                <div
                  key={day}
                  className={`flex justify-between items-center py-3 px-3 rounded-xl transition-all ${isToday
                    ? 'bg-blue-50/50 shadow-sm border border-blue-100'
                    : 'hover:bg-gray-50 border border-transparent'
                    }`}
                >
                  <div className="flex items-center gap-3">
                    <span className={`w-1.5 h-1.5 rounded-full ${isToday ? (isClosed ? 'bg-red-500 animate-pulse' : 'bg-green-500 animate-pulse') : 'bg-gray-300'}`} />
                    <span className={`font-semibold ${isToday ? 'text-blue-700' : 'text-gray-700'}`}>
                      {daysTranslations[day]}
                      {isToday && <span className="ml-2.5 text-[10px] font-bold bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full uppercase tracking-wider">Hoy</span>}
                    </span>
                  </div>
                  <div className="text-[14px]">
                    {isClosed
                      ? <span className="text-red-600 font-bold bg-red-50 px-2.5 py-1 rounded-lg text-[11px] uppercase tracking-wider border border-red-100/50">Cerrado</span>
                      : <span className={`font-black tracking-tight ${isToday ? 'text-gray-900' : 'text-gray-700'}`}>{hours.open} <span className="text-gray-400 mx-0.5 font-normal">-</span> {hours.close}</span>
                    }
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default MenuSection;
