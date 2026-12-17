import { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { SectionLoader } from '@/components/ui/Spinner';
import ProductImageFallback from '@/components/ui/ProductImageFallback';
import { getProductsForEmail } from '@/services/marketingService';
import { formatPrice } from '../../../supabase/functions/_shared/marketing-email.js';

export default function ProductPickerModal({ organizationId, logoUrl, onClose, onSelect }) {
  const [products, setProducts] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    let active = true;
    getProductsForEmail(organizationId)
      .then((rows) => { if (active) setProducts(rows); })
      .catch((loadError) => {
        console.error(loadError);
        if (active) setError('No se pudieron cargar los productos.');
      });
    return () => { active = false; };
  }, [organizationId]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (products || []).filter((product) => !query || product.name.toLowerCase().includes(query));
  }, [products, search]);

  return (
    <Modal isOpen onClose={onClose} title="Insertar producto" maxWidth="max-w-lg" fullScreenOnMobile>
      <div className="space-y-4 p-6">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
          <label htmlFor="email-product-search" className="sr-only">Buscar producto</label>
          <input id="email-product-search" value={search} onChange={(event) => setSearch(event.target.value)} autoFocus
            placeholder="Buscar producto"
            className="h-11 w-full rounded-xl border border-gray-200 pl-9 pr-3 text-sm focus-visible:outline-2 focus-visible:outline-black" />
        </div>
        {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {!products && !error && <SectionLoader label="Cargando productos…" />}
        {products && (
          visible.length ? (
            <>
            <p className="text-xs text-gray-500" aria-live="polite">
              {visible.length === 1 ? '1 producto.' : `${visible.length} productos.`} Elige uno para insertarlo en el correo.
            </p>
            <ul className="max-h-[55vh] divide-y divide-gray-100 overflow-y-auto">
              {visible.map((product) => (
                <li key={product.id}>
                  <button type="button" onClick={() => onSelect(product)}
                    className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-black">
                    {product.imageUrl
                      ? <img src={product.imageUrl} alt="" className="size-14 shrink-0 rounded-xl object-cover" />
                      : (
                        <span className="flex size-14 shrink-0 overflow-hidden rounded-xl border border-gray-200 bg-gray-50">
                          <ProductImageFallback logoUrl={logoUrl} alt="" className="size-full" />
                        </span>
                      )}
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-sm font-semibold leading-snug text-gray-900">{product.name}</span>
                      {!product.imageUrl && <span className="mt-0.5 block text-xs text-gray-500">Sin foto: se insertará solo con nombre y precio</span>}
                    </span>
                    <span className="text-sm font-semibold tabular-nums text-gray-900">{formatPrice(product.price)}</span>
                  </button>
                </li>
              ))}
            </ul>
            </>
          ) : (
            <p className="py-8 text-center text-sm text-gray-500">
              {products.length ? 'Ningún producto coincide con la búsqueda.' : 'Aún no tienes productos activos.'}
            </p>
          )
        )}
      </div>
    </Modal>
  );
}
