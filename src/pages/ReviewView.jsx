import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import Skeleton from '@/components/ui/Skeleton';
import { getReviewInfo, submitReview } from '../services/orderReviewService';

export default function ReviewView() {
  const { token } = useParams();
  const [loading, setLoading] = useState(true);
  const [info, setInfo] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let active = true;
    getReviewInfo(token)
      .then((data) => { if (active) setInfo(data); })
      .catch((error) => { if (active) setLoadError(error.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!rating) {
      setSubmitError('Elige una calificación.');
      return;
    }
    setSubmitError(null);
    setSubmitting(true);
    try {
      await submitReview(token, rating, comment);
      setDone(true);
    } catch (error) {
      setSubmitError(error.message);
    } finally {
      setSubmitting(false);
    }
  };

  const shell = (children) => (
    <div className="min-h-screen bg-gray-50 flex items-start justify-center px-4 py-10">
      <div className="w-full max-w-md bg-white rounded-3xl border border-gray-200 p-6 md:p-8 space-y-6">
        {children}
      </div>
    </div>
  );

  if (loading) return shell(<Skeleton className="h-40 w-full rounded-2xl" />);

  if (loadError) {
    return shell(<p className="text-sm text-gray-700">{loadError}</p>);
  }

  if (done || info?.alreadyReviewed) {
    return shell(
      <div className="text-center space-y-3 py-4">
        <CheckCircle2 className="h-12 w-12 mx-auto text-gray-900" aria-hidden="true" />
        <h1 className="text-xl font-bold text-gray-900">¡Gracias por tu reseña!</h1>
        <p className="text-sm text-gray-500">{done ? 'Recibimos tu opinión sobre el pedido.' : 'Ya registramos tu reseña para este pedido.'}</p>
      </div>
    );
  }

  const shown = hover || rating;

  return shell(
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="space-y-1">
        {info.organizationName && <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{info.organizationName}</p>}
        <h1 className="text-xl font-bold text-gray-900">¿Cómo estuvo tu pedido #{info.orderNumber}?</h1>
      </div>

      <div className="flex justify-center gap-2" role="radiogroup" aria-label="Calificación">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={rating === n}
            aria-label={`${n} ${n === 1 ? 'estrella' : 'estrellas'}`}
            onClick={() => setRating(n)}
            onMouseEnter={() => setHover(n)}
            onMouseLeave={() => setHover(0)}
            className="p-1"
          >
            <Star className={`h-10 w-10 ${shown >= n ? 'fill-black text-black' : 'text-gray-300'}`} aria-hidden="true" />
          </button>
        ))}
      </div>

      <div>
        <label htmlFor="review-comment" className="text-sm font-semibold text-gray-700 mb-2 block">Comentario (opcional)</label>
        <textarea
          id="review-comment"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          maxLength={1000}
          rows={4}
          className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-black"
          placeholder="Cuéntanos qué te gustó o qué podemos mejorar"
        />
      </div>

      {submitError && <p className="text-sm text-red-500">{submitError}</p>}

      <Button type="submit" className="w-full" loading={submitting} loadingText="Enviando...">
        Enviar reseña
      </Button>
    </form>
  );
}
