import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '@/services/api';

interface FeedbackSummary {
  total: number;
  positive: number;
  neutral: number;
  negative: number;
  recent: Array<{ id: number; rating: number; source_codes: string[]; comment: string | null; created_at: string }>;
}

const emptySummary: FeedbackSummary = { total: 0, positive: 0, neutral: 0, negative: 0, recent: [] };

export function FeedbackPanel() {
  const [summary, setSummary] = useState(emptySummary);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await apiFetch('/api/feedback/summary');
      if (!response.ok) throw new Error('Could not load feedback');
      setSummary(await response.json() as FeedbackSummary);
    } catch {
      setError('No se pudieron cargar las valoraciones.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  return (
    <section className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-4">
        {[
          ['Total', summary.total],
          ['Útiles', summary.positive],
          ['Neutrales', summary.neutral],
          ['No útiles', summary.negative],
        ].map(([label, value]) => (
          <article key={label} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-sm text-slate-500 dark:text-slate-400">{label}</p>
            <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{loading ? '…' : value}</p>
          </article>
        ))}
      </div>
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-slate-900 dark:text-white">Comentarios recientes</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Se conservan hasta 180 días con los códigos de catálogo citados; no se guardan las preguntas ni las respuestas.</p>
          </div>
          <button type="button" onClick={() => void refresh()} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">Actualizar</button>
        </div>
        {error ? <p role="alert" className="text-sm text-rose-600">{error}</p> : null}
        {!loading && !error && summary.recent.length === 0 ? <p className="text-sm text-slate-500 dark:text-slate-400">Todavía no hay valoraciones.</p> : null}
        <ul className="divide-y divide-slate-200 dark:divide-slate-800">
          {summary.recent.map((item) => (
            <li key={item.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <span className={'text-xs font-bold ' + (item.rating > 0 ? 'text-emerald-700 dark:text-emerald-300' : item.rating < 0 ? 'text-rose-700 dark:text-rose-300' : 'text-slate-500')}>{item.rating > 0 ? 'Útil' : item.rating < 0 ? 'No útil' : 'Neutral'}</span>
                {item.source_codes.length > 0 ? <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Obras citadas: {item.source_codes.join(', ')}</p> : null}
                {item.comment ? <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800 dark:text-slate-200">{item.comment}</p> : <p className="mt-1 text-xs text-slate-400">Sin comentario</p>}
              </div>
              <time className="shrink-0 text-xs text-slate-400" dateTime={item.created_at}>{new Date(item.created_at + 'Z').toLocaleString('es-PE')}</time>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
