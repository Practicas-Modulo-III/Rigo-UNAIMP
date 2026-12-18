import { useState } from 'react';
import { apiFetch } from '@/services/api';
import { MAX_CHAT_RETRIES, type BookDoc, type ChatMessage } from '@/types';
import { BookCard } from '@/components/kiosk/BookCard';

interface ChatMessageListProps {
  messages: ChatMessage[];
  isStreaming?: boolean;
  onViewLocation?: (book: BookDoc) => void;
  onViewPdf?: (book: BookDoc) => void;
  onRetry?: (question: string, responseId: number) => void;
}

export function ChatMessageList({ messages, isStreaming, onViewLocation, onViewPdf, onRetry }: ChatMessageListProps) {
  if (messages.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center text-slate-500 dark:text-slate-400">
        <span className="text-4xl">📚</span>
        <p className="max-w-md text-sm">
          Pregunta por los fondos bibliográficos de la UNA Piura. Incluyo la ficha, la ubicación en pasillo y el
          croquis 2D.
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-4">
      {messages.map((msg, index) =>
        msg.sender === 'rigo' ? (
          <div key={msg.id} className="flex flex-col gap-3">
            <div className="flex items-start gap-3">
<img src="/rigo-logo.svg" alt="RIGO" className="mt-1 h-7 w-7 shrink-0 rounded-lg" />
              <div className="min-w-0 flex-1">
                <div className="rounded-2xl rounded-bl-md bg-white px-4 py-2.5 ring-1 ring-inset ring-slate-200 transition-colors duration-300 dark:bg-slate-900 dark:ring-slate-800">
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800 dark:text-slate-200">{msg.text}</p>
                  {msg.excerpt ? <p className="mt-2 rounded bg-slate-100 px-3 py-2 text-xs italic text-slate-500 dark:bg-slate-950 dark:text-slate-400">{msg.excerpt}</p> : null}
                </div>
                {msg.isError && messages[index - 1]?.sender === 'user' ? (
                  (msg.retryCount ?? 0) < MAX_CHAT_RETRIES ? (
                    <button type="button" disabled={isStreaming} onClick={() => onRetry?.(messages[index - 1]?.text ?? '', msg.id)} className="mt-2 rounded-lg border border-rose-500/40 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:text-rose-300 dark:hover:bg-rose-950/30">
                      Reintentar consulta ({MAX_CHAT_RETRIES - (msg.retryCount ?? 0)} {MAX_CHAT_RETRIES - (msg.retryCount ?? 0) === 1 ? 'intento restante' : 'intentos restantes'})
                    </button>
                  ) : (
                    <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Se alcanzó el límite de reintentos. Puedes enviar la pregunta nuevamente desde el chat.</p>
                  )
                ) : null}
                {msg.text && !msg.isError && !(isStreaming && msg.id === messages[messages.length - 1]?.id) ? <FeedbackControl messageId={msg.id} sourceCodes={msg.sources?.map((book) => book.id) ?? []} /> : null}
              </div>
            </div>

            {msg.sources && msg.sources.length > 0 ? (
              <div className="grid gap-3 pl-10 sm:grid-cols-2">
                {msg.sources.map((book) => (
                  <BookCard key={book.id} book={book} onViewLocation={onViewLocation} onViewPdf={onViewPdf} />
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          <div key={msg.id} className="flex justify-end">
            <div className="max-w-[85%] rounded-2xl rounded-br-md bg-emerald-500 px-4 py-2.5 text-sm font-medium text-slate-950">
              {msg.text}
              <span className="ml-2 text-[10px] font-normal opacity-60">{msg.time}</span>
            </div>
          </div>
        ),
      )}

      {isStreaming ? (
        <div className="flex items-center gap-2 pl-10 text-sm text-slate-500 dark:text-slate-400">
          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
          RIGO está escribiendo…
        </div>
      ) : null}
    </div>
  );
}

function FeedbackControl({ messageId, sourceCodes }: { messageId: number; sourceCodes: string[] }) {
  const [rating, setRating] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');

  const submit = async () => {
    if (rating === null || state === 'sending' || state === 'sent') return;
    setState('sending');
    try {
      const response = await apiFetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message_id: String(messageId), rating, source_codes: sourceCodes, comment: comment.trim() || null }),
      });
      if (!response.ok) throw new Error('Feedback request failed');
      setState('sent');
    } catch {
      setState('error');
    }
  };

  if (state === 'sent') return <p className="mt-2 pl-1 text-xs text-emerald-700 dark:text-emerald-300" role="status">Gracias, tu valoración ayuda a mejorar RIGO.</p>;

  return (
    <div className="mt-2 pl-1">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-500 dark:text-slate-400">¿Te resultó útil?</span>
        <button type="button" onClick={() => setRating(1)} disabled={state === 'sending'} aria-pressed={rating === 1} className={'rounded-md border px-2 py-1 text-xs ' + (rating === 1 ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200' : 'border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300')}>Sí</button>
        <button type="button" onClick={() => setRating(-1)} disabled={state === 'sending'} aria-pressed={rating === -1} className={'rounded-md border px-2 py-1 text-xs ' + (rating === -1 ? 'border-rose-500 bg-rose-50 text-rose-800 dark:bg-rose-950 dark:text-rose-200' : 'border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300')}>No</button>
      </div>
      {rating !== null ? (
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <label className="sr-only" htmlFor={`feedback-${messageId}`}>Comentario opcional sobre la respuesta</label>
          <input id={`feedback-${messageId}`} value={comment} onChange={(event) => setComment(event.target.value)} maxLength={1000} placeholder="Comentario opcional; no incluyas datos personales" disabled={state === 'sending'} className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100" />
          <button type="button" onClick={() => void submit()} disabled={state === 'sending'} className="rounded-md bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60 dark:bg-slate-200 dark:text-slate-900">{state === 'sending' ? 'Enviando…' : 'Enviar'}</button>
        </div>
      ) : null}
      {state === 'error' ? <p role="alert" className="mt-1 text-xs text-rose-600 dark:text-rose-300">No se pudo guardar la valoración. Inténtalo de nuevo.</p> : null}
    </div>
  );
}
