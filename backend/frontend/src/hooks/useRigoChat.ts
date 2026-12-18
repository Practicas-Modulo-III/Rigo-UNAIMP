import { useCallback, useRef, useState } from 'react';
import { apiFetch } from '@/services/api';
import { MAX_CHAT_RETRIES, type BookDoc, type ChatMessage, type SearchFilters } from '@/types';

function messageTime(): string {
  return new Date().toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
}

function toChatFilters(filters?: SearchFilters) {
  if (!filters) return undefined;
  return {
    category: filters.category && filters.category !== 'Todas' ? filters.category : null,
    pasillo: filters.pasillo && filters.pasillo !== 'Todos' ? filters.pasillo : null,
    year_start: filters.yearStart,
    year_end: filters.yearEnd,
  };
}

/** Splits an SSE byte stream into {event, data} frames, buffering incomplete frames across reads. */
function extractFrames(buffer: string): { frames: string[]; rest: string } {
  const parts = buffer.split('\n\n');
  const rest = parts.pop() ?? '';
  return { frames: parts, rest };
}

function parseFrame(frame: string): { event: string; data: unknown } | null {
  const eventLine = frame.split('\n').find((line) => line.startsWith('event: '));
  const dataLine = frame.split('\n').find((line) => line.startsWith('data: '));
  if (!eventLine || !dataLine) return null;
  try {
    return { event: eventLine.slice('event: '.length), data: JSON.parse(dataLine.slice('data: '.length)) };
  } catch {
    return null;
  }
}

export function useRigoChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const streamLock = useRef(false);
  const clear = useCallback(() => setMessages([]), []);

  const sendMessage = useCallback(async (text: string, filters?: SearchFilters, retryResponseId?: number): Promise<boolean> => {
    const question = text.trim();
    if (!question || isStreaming || streamLock.current) return false;
    const previousError = retryResponseId === undefined
      ? undefined
      : messages.find((message) => message.id === retryResponseId);
    if (retryResponseId !== undefined && (!previousError?.isError || (previousError.retryCount ?? 0) >= MAX_CHAT_RETRIES)) return false;
    const retryCount = retryResponseId === undefined ? 0 : (previousError?.retryCount ?? 0) + 1;
    streamLock.current = true;
    if (retryResponseId !== undefined) {
      setMessages((current) => {
        const responseIndex = current.findIndex((message) => message.id === retryResponseId);
        return responseIndex < 0 ? current : current.filter((_, index) => index !== responseIndex && index !== responseIndex - 1);
      });
    }
    const requestId = Date.now();
    const responseId = requestId + 1;
    setMessages((current) => [
      ...current,
      { id: requestId, sender: 'user', text: question, time: messageTime() },
      { id: responseId, sender: 'rigo', text: '', time: messageTime(), retryCount },
    ]);
    setIsStreaming(true);
    let succeeded = false;
    let failureMessageReceived = false;

    try {
      const res = await apiFetch('/api/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, filters: toChatFilters(filters) }),
      });
      if (res.status === 429) throw new Error('Se alcanzó el límite de consultas. Espera un momento e inténtalo de nuevo.');
      if (!res.ok || !res.body) throw new Error('El servidor respondió con un error');

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const { frames, rest } = extractFrames(buffer);
        buffer = rest;

        for (const frame of frames) {
          const parsed = parseFrame(frame);
          if (!parsed) continue;

          if (parsed.event === 'metadata') {
            const sources = parsed.data as BookDoc[];
            const first = sources[0];
            setMessages((current) => current.map((message) => message.id === responseId
              ? { ...message, sources, highlightedPasillo: first?.location.pasillo, highlightedEstante: first?.location.estante }
              : message));
          } else if (parsed.event === 'token') {
            const { token } = parsed.data as { token: string };
            setMessages((current) => current.map((message) => message.id === responseId
              ? { ...message, text: message.text + token }
              : message));
          } else if (parsed.event === 'error') {
            const { message: errorMessage } = parsed.data as { message: string };
            failureMessageReceived = true;
            setMessages((current) => current.map((message) => message.id === responseId
              ? {
                ...message,
                text: errorMessage || 'No pude completar la consulta. Intenta de nuevo.',
                isError: true,
              }
              : message));
          } else if (parsed.event === 'done') {
            const { status } = parsed.data as { status?: string };
            succeeded = status === 'finished';
            if (!succeeded) {
              failureMessageReceived = true;
              setMessages((current) => current.map((message) => message.id === responseId
                ? { ...message, text: message.text || 'No pude completar la consulta. Intenta de nuevo.', isError: true }
                : message));
            }
          }
        }
      }
      if (!succeeded && !failureMessageReceived) {
        setMessages((current) => current.map((message) => message.id === responseId
          ? { ...message, text: 'La respuesta se interrumpió. Intenta de nuevo.', isError: true }
          : message));
      }
    } catch (error) {
      failureMessageReceived = true;
      setMessages((current) => current.map((message) => message.id === responseId
        ? { ...message, text: error instanceof Error ? error.message : 'No pude conectar con el servidor de RIGO. Intenta de nuevo en unos segundos.', isError: true }
        : message));
    } finally {
      streamLock.current = false;
      setIsStreaming(false);
    }
    return succeeded;
  }, [isStreaming, messages]);

  return { messages, isStreaming, sendMessage, clear };
}
