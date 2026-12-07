import React, { useEffect, useMemo, useState } from 'react';
import { Star } from 'lucide-react';
import Skeleton from '@/components/ui/Skeleton';
import { useAuth } from '../AuthContext';
import { listOrderReviews } from '../../services/orderReviewService';

function Stars({ value }) {
  return (
    <div className="flex gap-0.5" aria-label={`${value} de 5 estrellas`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} aria-hidden="true" className={`h-4 w-4 ${value >= n ? 'fill-black text-black' : 'text-gray-300'}`} />
      ))}
    </div>
  );
}

export default function ReviewsSection() {
  const { organization } = useAuth();
  const orgId = organization?.id;
  const [reviews, setReviews] = useState(null);

  useEffect(() => {
    if (!orgId) return undefined;
    let active = true;
    listOrderReviews(orgId)
      .then((data) => { if (active) setReviews(data); })
      .catch(() => { if (active) setReviews([]); });
    return () => { active = false; };
  }, [orgId]);

  const stats = useMemo(() => {
    const list = reviews || [];
    const total = list.length;
    const average = total ? list.reduce((sum, r) => sum + r.rating, 0) / total : 0;
    const distribution = [5, 4, 3, 2, 1].map((n) => ({ n, count: list.filter((r) => r.rating === n).length }));
    return { total, average, distribution };
  }, [reviews]);

  if (reviews === null) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-24 w-full rounded-2xl" />
        <Skeleton className="h-32 w-full rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-gray-200 p-5">
          <p className="text-xs text-gray-500">Promedio</p>
          <p className="text-2xl font-bold text-gray-900">{stats.total ? stats.average.toFixed(1) : '—'}</p>
        </div>
        <div className="rounded-2xl border border-gray-200 p-5">
          <p className="text-xs text-gray-500">Reseñas</p>
          <p className="text-2xl font-bold text-gray-900">{stats.total}</p>
        </div>
        <div className="rounded-2xl border border-gray-200 p-5 space-y-1">
          {stats.distribution.map((row) => (
            <p key={row.n} className="text-xs text-gray-600">{row.n} estrellas: {row.count}</p>
          ))}
        </div>
      </div>

      {stats.total === 0 ? (
        <p className="text-sm text-gray-500">Aún no hay reseñas.</p>
      ) : (
        <div className="space-y-3">
          {reviews.map((review) => (
            <article key={review.id} className="rounded-2xl border border-gray-200 p-5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Stars value={review.rating} />
                <span className="text-xs text-gray-500">
                  #{review.order_number} · {new Date(review.submitted_at).toLocaleString('es-CL')}
                </span>
              </div>
              <p className="text-sm text-gray-900">{review.comment || 'Sin comentario'}</p>
              <p className="text-xs text-gray-500">
                {[review.customer_name, review.customer_email].filter(Boolean).join(' · ') || 'Cliente sin datos'}
              </p>
              {Array.isArray(review.items) && review.items.length > 0 && (
                <p className="text-xs text-gray-400">{review.items.map((item) => `${item.quantity}× ${item.product_name}`).join(', ')}</p>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
