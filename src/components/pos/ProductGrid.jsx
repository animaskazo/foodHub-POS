import React, { useState, useRef, useEffect } from 'react';
import { discountedPrice } from '../../utils/cartDiscounts';
import { Search, Keyboard as KeyboardIcon, X, Menu, ChefHat, ChevronLeft, ChevronRight, ChevronDown, Calculator } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useKitchenOrders } from '../../hooks/useKitchenOrders';
import Keyboard from 'react-simple-keyboard';

// CSS del teclado importado via vite
import 'react-simple-keyboard/build/css/index.css';

import { getCategories, getProducts } from '../../services/catalogService';
import { getOutOfStockProductIds } from '../../services/inventoryService';
import PrepTimeSelector from '../ui/PrepTimeSelector';
import ProductImageFallback from '../ui/ProductImageFallback';

const spanishLayout = {
  default: [
    'q w e r t y u i o p',
    'a s d f g h j k l ñ',
    '{shift} z x c v b n m {bksp}',
    '{space} {clear}'
  ],
  shift: [
    'Q W E R T Y U I O P',
    'A S D F G H J K L Ñ',
    '{shift} Z X C V B N M {bksp}',
    '{space} {clear}'
  ]
};

const keyboardDisplay = {
  '{bksp}': '⌫',
  '{shift}': '⇧',
  '{space}': 'Espacio',
  '{clear}': '✕ Limpiar',
};

const ProductGrid = ({
  organizationId,
  onProductClick,
  cartItems = [],
  onOpenMobileMenu,
  activeTable,
  onChangeTable,
  role,
  hasTables = false,
  logoUrl = null,
  onAddCustomAmount = null
}) => {
  const [categories, setCategories] = useState([{ id: 'all', name: 'Todos' }]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeCategory, setActiveCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [tapped, setTapped] = useState(null);
  const [showKeyboard, setShowKeyboard] = useState(false);
  const [outOfStockIds, setOutOfStockIds] = useState([]);
  const keyboardRef = useRef(null);
  const overlayRef = useRef(null);
  const searchBarRef = useRef(null);
  const inputRef = useRef(null);
  const navigate = useNavigate();
  const { pendingCount, newOrderFlag } = useKitchenOrders();

  const categoryScrollRef = useRef(null);
  const [isDraggingCats, setIsDraggingCats] = useState(false);
  const [hasDraggedCats, setHasDraggedCats] = useState(false);
  const [catDragStart, setCatDragStart] = useState({ x: 0, scrollLeft: 0 });

  const scrollCats = (direction) => {
    if (categoryScrollRef.current) {
      categoryScrollRef.current.scrollBy({ left: direction === 'left' ? -220 : 220, behavior: 'smooth' });
    }
  };

  const handleCatPointerDown = (e) => {
    if (e.pointerType === 'touch') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (!categoryScrollRef.current) return;
    setIsDraggingCats(true);
    setHasDraggedCats(false);
    setCatDragStart({
      x: e.pageX,
      scrollLeft: categoryScrollRef.current.scrollLeft
    });
  };

  const handleCatPointerMove = (e) => {
    if (e.pointerType === 'touch') return;
    if (!isDraggingCats || !categoryScrollRef.current) return;
    const dx = e.pageX - catDragStart.x;
    if (Math.abs(dx) > 5) {
      setHasDraggedCats(true);
    }
    categoryScrollRef.current.scrollLeft = catDragStart.scrollLeft - dx;
  };

  const handleCatPointerUp = (e) => {
    if (e.pointerType === 'touch') return;
    setIsDraggingCats(false);
  };

  const handleCatWheel = (e) => {
    if (!categoryScrollRef.current) return;
    if (e.deltaY !== 0) {
      e.preventDefault();
      categoryScrollRef.current.scrollLeft += e.deltaY;
    }
  };


  useEffect(() => {
    if (!organizationId) return;
    const loadCatalog = async () => {
      setLoading(true);
      const [cats, prods, outOfStock] = await Promise.all([
        getCategories(organizationId),
        getProducts(organizationId, { status: 'available' }),
        getOutOfStockProductIds(organizationId),
      ]);
      setOutOfStockIds(outOfStock);

      const activeCats = cats.filter(c => c.show_in_pos !== false && c.is_active !== false);
      const activeCatIds = activeCats.map(c => c.id);

      const activeProds = prods.filter(p => {
        if (p.categoryId === 'none') return true;
        return activeCatIds.includes(p.categoryId);
      });

      setCategories([{ id: 'all', name: 'Todos' }, ...activeCats]);
      setProducts(activeProds);
      setLoading(false);
    };
    loadCatalog();
  }, [organizationId]);

  const renderProductCard = (product) => {
    const qty = getCartQty(product.id);
    const hasImage = !!product.image;
    const activeVariants = product.variants?.filter(v => v.is_active) || [];
    const hasVariants = activeVariants.length > 0;
    const isOutOfStock = outOfStockIds.includes(product.id);
    const displayPrice = hasVariants
      ? activeVariants.reduce((min, v) => {
          const price = product.price + (v.price_modifier || 0);
          return price < min ? price : min;
        }, Infinity)
      : product.price;
    const { price: shownPrice, originalPrice } = discountedPrice(product, displayPrice, 'pos');

    return (
      <button
        key={product.id}
        onClick={() => !isOutOfStock && handleTap(product)}
        className={`
          relative bg-white rounded-2xl overflow-hidden shadow-sm border select-none transition-transform
          ${tapped === product.id ? 'scale-[0.97] brightness-95' : ''}
          ${qty > 0 ? 'border-blue-500 ring-1 ring-blue-500' : 'border-gray-200'}
          ${isOutOfStock ? 'opacity-50 cursor-not-allowed grayscale' : 'hover:shadow-md'}
        `}
        style={{ aspectRatio: '1/1', WebkitTapHighlightColor: 'transparent' }}
      >
        {qty > 0 && (
          <div className="absolute top-2 right-2 bg-blue-600 text-white font-bold text-sm w-7 h-7 rounded-full flex items-center justify-center z-10 shadow-sm border-2 border-white">
            {qty}
          </div>
        )}

        {isOutOfStock && (
          <div className="absolute top-2 left-2 bg-red-500 text-white text-[11px] font-bold px-2 py-1 rounded-md z-10 shadow-sm border border-red-400">
            Sin stock
          </div>
        )}

        {product.isFeatured && (
          <div className={`absolute left-2 z-10 w-6 h-6 rounded-full bg-yellow-400 flex items-center justify-center shadow-sm border border-yellow-300 ${isOutOfStock ? 'top-10' : 'top-2'}`}>
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-3.5 h-3.5 text-white">
              <path fillRule="evenodd" d="M10.788 3.21c.448-1.077 1.976-1.077 2.424 0l2.082 5.006 5.404.434c1.164.093 1.636 1.545.749 2.305l-4.117 3.527 1.257 5.273c.271 1.136-.964 2.033-1.96 1.425L12 18.354 7.373 21.18c-.996.608-2.231-.29-1.96-1.425l1.257-5.273-4.117-3.527c-.887-.76-.415-2.212.749-2.305l5.404-.434 2.082-5.005Z" clipRule="evenodd" />
            </svg>
          </div>
        )}

        {hasImage ? (
          <div className="absolute inset-0">
            <img src={product.image} alt={product.name} className="w-full h-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent"></div>
          </div>
        ) : (
          <div className="absolute inset-0">
            <ProductImageFallback logoUrl={logoUrl} alt={product.name} className="w-full h-full" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/5 to-transparent pointer-events-none"></div>
          </div>
        )}

        <div className="absolute inset-x-0 bottom-0 p-3 text-white text-left z-10">
          <p className="font-semibold text-sm leading-tight line-clamp-2">{product.name}</p>
          <p className="text-xs mt-0.5 opacity-90 font-medium">
            {hasVariants ? 'Desde ' : ''}${shownPrice.toLocaleString('es-CL')}
            {originalPrice ? <span className="ml-1.5 line-through opacity-70">${originalPrice.toLocaleString('es-CL')}</span> : null}
          </p>
        </div>
      </button>
    );
  };

  const filtered = products.filter(p => {
    const matchesCategory = activeCategory === 'all' || p.categoryId === activeCategory;
    const matchesSearch = p.name.toLowerCase().includes(search.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  const handleTap = (product) => {
    setTapped(product.id);
    setTimeout(() => setTapped(null), 200);
    onProductClick && onProductClick(product);
  };

  const getCartQty = (productId) => {
    const item = cartItems.find(i => i.id === productId);
    return item ? item.quantity : 0;
  };

  const handleKeyPress = (button) => {
    if (button === '{clear}') {
      setSearch('');
      keyboardRef.current?.clearInput();
      return;
    }
    if (button === '{bksp}') {
      const newVal = search.slice(0, -1);
      setSearch(newVal);
      keyboardRef.current?.setInput(newVal);
      return;
    }
    if (button === '{space}') {
      const newVal = search + ' ';
      setSearch(newVal);
      keyboardRef.current?.setInput(newVal);
      return;
    }
    if (button === '{shift}') return;

    const newVal = search + button;
    setSearch(newVal);
    keyboardRef.current?.setInput(newVal);
  };

  const handleClearSearch = () => {
    setSearch('');
    keyboardRef.current?.clearInput();
    setShowKeyboard(false);
  };

  // Close keyboard on outside click — delay to avoid same-click closing it
  useEffect(() => {
    if (!showKeyboard) return;
    let timeoutId;
    const handler = (e) => {
      const inKeyboard = overlayRef.current && overlayRef.current.contains(e.target);
      const inSearchBar = searchBarRef.current && searchBarRef.current.contains(e.target);
      if (!inKeyboard && !inSearchBar) {
        setShowKeyboard(false);
      }
    };
    timeoutId = setTimeout(() => {
      document.addEventListener('pointerdown', handler);
    }, 100);
    return () => {
      clearTimeout(timeoutId);
      document.removeEventListener('pointerdown', handler);
    };
  }, [showKeyboard]);

  return (
    <div className="flex flex-col h-full bg-gray-50 relative">
      {/* Header: Search & Categories */}
      <div ref={searchBarRef} className="bg-white pt-5 pb-4 shadow-sm z-10 sticky top-0">
        <div className="px-3 md:px-5 mb-4 md:mb-5 flex items-center justify-between gap-2 md:gap-3 w-full">
          {/* Mobile Burger Menu Trigger */}
          <button
            onClick={onOpenMobileMenu}
            className="md:hidden flex items-center justify-center p-2 -ml-1 rounded-lg text-gray-700 active:bg-gray-100 shrink-0 select-none"
            style={{ WebkitTapHighlightColor: 'transparent' }}
          >
            <Menu className="h-7 w-7" />
          </button>
          {/* Search Input */}
          <div className="relative flex-1">
            <Search className="absolute left-3 md:left-4 top-1/2 -translate-y-1/2 h-4 w-4 md:h-5 md:w-5 text-gray-400 pointer-events-none" />

            {/* Desktop Input */}
            <input
              ref={inputRef}
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                keyboardRef.current?.setInput(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.target.value.trim()) {
                  e.preventDefault();
                }
              }}
              placeholder="Buscar artículo..."
              className="hidden md:flex w-full h-12 pl-12 pr-12 bg-gray-100 rounded-xl text-base items-center transition-all focus:outline-none focus:bg-white"
            />

            {/* Mobile Native Input */}
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                keyboardRef.current?.setInput(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.target.value.trim()) {
                  e.preventDefault();
                }
              }}
              placeholder="Buscar..."
              className="md:hidden flex w-full h-10 pl-9 pr-9 bg-gray-100 rounded-lg text-base items-center transition-all focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
            />
            {search ? (
              <button
                onClick={handleClearSearch}
                className="absolute right-2 md:right-3 top-1/2 -translate-y-1/2 p-1 md:p-1.5 rounded-full bg-gray-300 active:bg-gray-400 select-none"
                style={{ WebkitTapHighlightColor: 'transparent' }}
              >
                <X className="h-3 w-3 md:h-3.5 md:w-3.5 text-gray-600" />
              </button>
            ) : (
              <button
                onClick={() => {
                  setShowKeyboard(true);
                  setTimeout(() => inputRef.current?.focus(), 100);
                }}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 p-1"
              >
                <KeyboardIcon className="h-5 w-5" />
              </button>
            )}
          </div>

          {/* Monto libre: cobrar algo que no está en los productos */}
          {onAddCustomAmount && (
            <button
              type="button"
              onClick={onAddCustomAmount}
              aria-label="Agregar monto libre"
              title="Agregar monto libre"
              className="flex h-10 md:h-12 shrink-0 items-center justify-center gap-2 rounded-lg md:rounded-xl border border-gray-200 bg-white px-2.5 md:px-4 text-sm font-semibold text-gray-800 shadow-sm transition-colors select-none hover:bg-gray-50 active:scale-[0.98] active:bg-gray-100"
              style={{ WebkitTapHighlightColor: 'transparent' }}
            >
              <Calculator className="h-5 w-5" aria-hidden="true" />
              <span className="hidden lg:inline">Monto libre</span>
            </button>
          )}

          {/* Mobile Table Selector */}
          {hasTables && ['waiter', 'owner', 'admin', 'manager'].includes(role) && (
            <button
              onClick={onChangeTable}
              className="md:hidden w-[28%] flex items-center justify-between bg-white border border-gray-200 rounded-lg px-2 h-10 shadow-sm text-[13px] leading-tight font-bold text-gray-800 active:bg-gray-50 active:scale-[0.98] transition-all select-none truncate shrink-0"
              style={{ WebkitTapHighlightColor: 'transparent' }}
            >
              <span className="truncate flex-1 text-left">{activeTable ? activeTable.name : "V. Directa"}</span>
              <ChevronDown className="w-3.5 h-3.5 text-gray-400 shrink-0 ml-1" />
            </button>
          )}

          {/* Prep Time Quick Selector (Desktop only) */}
          <div className="hidden md:block shrink-0">
            <PrepTimeSelector compact />
          </div>

          {/* Mobile Kitchen Badge Trigger (Desktop only now) */}
          <button
            onClick={() => navigate('/kitchen')}
            className={`hidden md:flex relative p-2 rounded-lg shrink-0 select-none transition-colors ${newOrderFlag ? 'bg-orange-100 text-orange-600' : 'bg-gray-100 text-gray-700 active:bg-gray-200'}`}
            style={{ WebkitTapHighlightColor: 'transparent' }}
          >
            <ChefHat className="h-6 w-6" />
            {pendingCount > 0 && (
              <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full border-2 border-white animate-pulse">
                {pendingCount}
              </span>
            )}
          </button>
        </div>


        {/* Category Tabs */}
        {loading ? (
          <div className="flex ml-4 px-5 gap-3 opacity-50 overflow-hidden">
            <div className="h-10 w-24 bg-gray-200 rounded-full animate-pulse shrink-0"></div>
            <div className="h-10 w-28 bg-gray-200 rounded-full animate-pulse shrink-0"></div>
            <div className="h-10 w-20 bg-gray-200 rounded-full animate-pulse shrink-0"></div>
          </div>
        ) : (
          <div className="flex items-center px-2 md:px-4 gap-1">
            {/* Left Button */}
            <button
              type="button"
              onClick={() => scrollCats('left')}
              className="flex items-center justify-center p-2 rounded-full text-gray-500 hover:text-gray-900 hover:bg-gray-100 active:bg-gray-200 transition-colors shrink-0 cursor-pointer select-none"
              title="Categorías anteriores"
              style={{ WebkitTapHighlightColor: 'transparent' }}
            >
              <ChevronLeft className="h-5 w-5" />
            </button>

            {/* Categories Scroll Track */}
            <div
              ref={categoryScrollRef}
              className={`flex gap-2 overflow-x-auto no-scrollbar snap-x snap-mandatory relative select-none ${isDraggingCats ? 'cursor-grabbing' : 'cursor-grab'} flex-1 py-1`}
              onPointerDown={handleCatPointerDown}
              onPointerMove={handleCatPointerMove}
              onPointerUp={handleCatPointerUp}
              onPointerLeave={handleCatPointerUp}
              onWheel={handleCatWheel}
            >
              {categories.map((cat) => (
                <div key={cat.id} className="snap-start shrink-0">
                  <button
                    onClick={(e) => {
                      if (hasDraggedCats) {
                        e.preventDefault();
                        e.stopPropagation();
                        return;
                      }
                      setActiveCategory(cat.id);
                    }}
                    className={`
                      px-5 py-2 rounded-full font-bold text-[14px] whitespace-nowrap transition-colors select-none cursor-pointer
                      ${activeCategory === cat.id
                        ? 'bg-black text-white shadow-md'
                        : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-50 active:bg-gray-100'}
                    `}
                    style={{ WebkitTapHighlightColor: 'transparent' }}
                  >
                    {cat.name}
                  </button>
                </div>
              ))}
            </div>

            {/* Right Button */}
            <button
              type="button"
              onClick={() => scrollCats('right')}
              className="flex items-center justify-center p-2 rounded-full text-gray-500 hover:text-gray-900 hover:bg-gray-100 active:bg-gray-200 transition-colors shrink-0 cursor-pointer select-none"
              title="Siguientes categorías"
              style={{ WebkitTapHighlightColor: 'transparent' }}
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        )}
      </div>

      {/* Products Grid */}
      <div className="flex-1 overflow-y-auto p-5 pb-24">
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-2">
            {[75, 55, 65, 50, 70, 60].map((w, i) => (
              <div key={i} className="bg-white rounded-2xl border border-gray-100 p-3 space-y-3">
                <div className="w-full aspect-square bg-gray-200 rounded-xl animate-pulse"></div>
                <div className="h-4 bg-gray-200 rounded animate-pulse" style={{ width: `${w}%` }}></div>
                <div className="h-3 bg-gray-200 rounded animate-pulse" style={{ width: `${w - 20}%` }}></div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-gray-400">
            <Search className="h-12 w-12 mb-4 opacity-20" />
            <p className="font-medium text-lg">No se encontraron artículos</p>
          </div>
        ) : (
          <div>
            {activeCategory === 'all' ? (
              (() => {
                const grouped = filtered.reduce((acc, p) => {
                  const cat = categories.find(c => c.id === p.categoryId)?.name || 'General';
                  if (!acc[cat]) acc[cat] = [];
                  acc[cat].push(p);
                  return acc;
                }, {});

                // Get category names in the order they appear in the categories state (which is sorted by DB sort_order)
                const sortedCats = categories
                  .filter(c => c.id !== 'all')
                  .map(c => c.name)
                  .filter(name => grouped[name]);

                // Append 'General' at the end if it exists
                if (grouped['General'] && !sortedCats.includes('General')) {
                  sortedCats.push('General');
                }

                return sortedCats.map(catName => (
                  <div key={catName} className="mb-8">
                    <h3 className="font-bold text-[17px] text-gray-900 mb-4 px-1">{catName}</h3>
                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                      {grouped[catName].map(renderProductCard)}
                    </div>
                  </div>
                ));
              })()
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                {filtered.map(renderProductCard)}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Virtual Keyboard Overlay */}
      {showKeyboard && (
        <div
          ref={overlayRef}
          className="hidden md:block absolute bottom-0 left-0 right-0 z-50 bg-[#1c1c1e] shadow-2xl border-t border-gray-700"
        >
          {/* Keyboard Header */}
          <div className="flex items-center justify-between px-4 py-2 border-b border-gray-700">
            <div className="flex items-center gap-3">
              <Search className="h-4 w-4 text-gray-400" />
              <span className="text-white text-sm font-medium">
                {search ? `"${search}"` : 'Buscar artículo...'}
              </span>
            </div>
            <button
              onClick={() => setShowKeyboard(false)}
              className="px-4 py-1.5 rounded-lg bg-blue-600 text-white text-sm font-bold active:bg-blue-700 select-none"
              style={{ WebkitTapHighlightColor: 'transparent' }}
            >
              Listo
            </button>
          </div>

          {/* Keyboard */}
          <Keyboard
            keyboardRef={r => (keyboardRef.current = r)}
            onKeyPress={handleKeyPress}
            layout={spanishLayout}
            display={keyboardDisplay}
            theme="hg-theme-default hg-layout-default pos-keyboard"
            physicalKeyboardHighlight={false}
            preventMouseDownDefault={true}
          />
        </div>
      )}

      {/* Custom keyboard CSS overrides */}
      <style>{`
        .pos-keyboard.hg-theme-default {
          background: #1c1c1e;
          border-radius: 0;
          padding: 10px 12px 14px;
          font-family: inherit;
        }
        .pos-keyboard .hg-row {
          justify-content: center;
        }
        .pos-keyboard .hg-button {
          background: #3a3a3c;
          border-bottom: 2px solid #2a2a2c;
          border-radius: 8px;
          color: #fff;
          font-size: 16px;
          font-weight: 600;
          height: 46px;
          max-width: 52px;
          box-shadow: none;
        }
        .pos-keyboard .hg-button:active,
        .pos-keyboard .hg-button.hg-activeButton {
          background: #636366;
        }
        .pos-keyboard .hg-button[data-skbtn="{space}"] {
          max-width: 300px;
          background: #3a3a3c;
        }
        .pos-keyboard .hg-button[data-skbtn="{clear}"] {
          max-width: 110px;
          background: #3a3a3c;
          font-size: 13px;
          color: #ff453a;
        }
        .pos-keyboard .hg-button[data-skbtn="{bksp}"] {
          background: #636366;
          max-width: 70px;
        }
        .pos-keyboard .hg-button[data-skbtn="{shift}"] {
          background: #636366;
          max-width: 70px;
        }
      `}</style>
    </div>
  );
};

export default ProductGrid;
