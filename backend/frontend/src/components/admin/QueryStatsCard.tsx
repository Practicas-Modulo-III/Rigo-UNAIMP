import { useCallback, useEffect, useState } from 'react';
import { MessageSquare, Zap, ChevronRight } from 'lucide-react';
import { apiFetch } from '@/services/api';

interface TopTopic {
  category: string;
  count: number;
  percent: number;
}

interface QueryStats {
  queries_today: number;
  avg_response_seconds: number;
  top_topics: TopTopic[];
}

const BAR_COLORS = ['bg-emerald-500', 'bg-rose-500', 'bg-slate-400'];
const VALUE_COLORS = ['text-emerald-400', 'text-rose-400', 'text-slate-300'];

interface QueryStatsCardProps {
  onViewReport?: () => void;
}

export function QueryStatsCard({ onViewReport }: QueryStatsCardProps) {
  const [stats, setStats] = useState<QueryStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiFetch('/api/system/query-stats');
      if (!response.ok) throw new Error(`El servidor respondió con HTTP ${response.status}.`);
      const data = await response.json() as QueryStats;
      if (typeof data.queries_today !== 'number' || typeof data.avg_response_seconds !== 'number' || !Array.isArray(data.top_topics)) {
        throw new Error('El servidor devolvió estadísticas incompletas.');
      }
      setStats(data);
    } catch (fetchError) {
      setError(fetchError instanceof Error ? fetchError.message : 'No se pudieron cargar las estadísticas.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  return (
    <div className="grid gap-4 xl:grid-cols-3">
      {error ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-white px-4 py-3 text-sm text-rose-700 dark:bg-slate-900 dark:text-rose-300 xl:col-span-3" role="alert">
          <span>{stats ? `No se pudieron actualizar las estadísticas; se conserva la última lectura. ${error}` : error}</span>
          <button type="button" onClick={() => void refresh()} disabled={loading} className="rounded-lg border border-current px-3 py-1.5 font-semibold disabled:opacity-50">Reintentar</button>
        </div>
      ) : null}
      <div className="rounded-2xl bg-white border border-slate-200 p-5 dark:border-none dark:bg-[#0b1f3a]">
        <div className="flex items-center gap-3">
          <span className="rounded-xl bg-slate-100 p-2.5 text-slate-600 dark:bg-white/10 dark:text-slate-200"><MessageSquare className="h-5 w-5" /></span>
          <span className="text-xs font-bold tracking-widest text-slate-500 dark:text-slate-300">CONSULTAS HOY</span>
        </div>
        <p className="mt-3 text-3xl font-bold italic text-slate-900 dark:text-white">{loading && !stats ? '…' : stats?.queries_today ?? '—'}</p>
      </div>
      <div className="rounded-2xl bg-white border border-slate-200 p-5 dark:border-none dark:bg-[#0b1f3a]">
        <div className="flex items-center gap-3">
          <span className="rounded-xl bg-rose-500/10 p-2.5 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400"><Zap className="h-5 w-5" /></span>
          <span className="text-xs font-bold tracking-widest text-slate-500 dark:text-slate-300">RESPUESTA PROMEDIO</span>
        </div>
        <p className="mt-3 text-3xl font-bold italic text-slate-900 dark:text-white">{loading && !stats ? '…' : stats ? `${stats.avg_response_seconds}s` : '—'}</p>
      </div>

      <div className="rounded-2xl bg-white border border-slate-200 p-6 dark:border-none dark:bg-[#0b1f3a] xl:row-span-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Temas de Arte más Consultados</h3>
          {onViewReport && (
            <button type="button" onClick={onViewReport} className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 hover:text-emerald-500 dark:text-emerald-400 dark:hover:text-emerald-300">
              VER REPORTE DETALLADO <ChevronRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <div className="mt-6 space-y-5">
          {stats && stats.top_topics.length === 0 && !loading && (
            <p className="text-sm text-slate-500 dark:text-slate-400">Aún no hay consultas registradas.</p>
          )}
          {!stats && loading ? <p className="text-sm text-slate-500 dark:text-slate-400">Cargando temas…</p> : null}
          {!stats && error ? <p className="text-sm text-rose-600 dark:text-rose-400">No fue posible consultar los temas.</p> : null}
          {stats?.top_topics.map((topic, index) => (
            <div key={topic.category}>
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-700 dark:text-slate-200">{topic.category}</span>
                <span className={'font-bold ' + (VALUE_COLORS[index] ?? 'text-slate-500 dark:text-slate-300')}>{topic.percent}%</span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700/50">
                <div className={'h-full rounded-full ' + (BAR_COLORS[index] ?? 'bg-slate-400')} style={{ width: `${topic.percent}%` }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
