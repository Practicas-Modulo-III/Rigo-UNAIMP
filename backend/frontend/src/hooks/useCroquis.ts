import { useCallback, useMemo, useRef, useState } from 'react';
import type { CroquisLayout, ShelfNode } from '@/types';
import type { RoomFixture } from '@/components/croquis/roomFixtures';

export function useCroquis(initialLayout: CroquisLayout) {
  const [layout, setLayout] = useState<CroquisLayout>(initialLayout);
  const [selectedId, setSelected] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [past, setPast] = useState<CroquisLayout[]>([]);
  const [future, setFuture] = useState<CroquisLayout[]>([]);
  const lastMutationAt = useRef(0);
  const shelves = layout.shelves;
  const fixtures = layout.fixtures ?? [];

  // Agrupa los movimientos continuos de un arrastre 3D en una sola acción.
  const applyLayout = useCallback((change: (current: CroquisLayout) => CroquisLayout, forceHistory = false) => {
    const now = Date.now();
    const recordHistory = forceHistory || now - lastMutationAt.current > 300;
    lastMutationAt.current = now;
    setLayout((current) => {
      const next = change(current);
      if (recordHistory && next !== current) setPast((history) => [...history.slice(-49), current]);
      if (next !== current) {
        setFuture([]);
        setIsDirty(true);
      }
      return next;
    });
  }, []);

  const updateShelf = useCallback((id: string, updates: Partial<ShelfNode>) => {
    applyLayout((current) => ({ ...current, shelves: current.shelves.map((shelf) => shelf.id === id ? { ...shelf, ...updates } : shelf) }));
  }, [applyLayout]);

  /** Devuelve el id generado para que quien la crea pueda seleccionarla de inmediato. */
  const addShelf = useCallback((shelf: Omit<ShelfNode, 'id'>): string => {
    const id = globalThis.crypto?.randomUUID?.() ?? 'shelf-' + Date.now();
    applyLayout((current) => ({ ...current, shelves: [...current.shelves, { ...shelf, id }] }), true);
    return id;
  }, [applyLayout]);

  const deleteShelf = useCallback((id: string) => {
    applyLayout((current) => ({ ...current, shelves: current.shelves.filter((shelf) => shelf.id !== id) }), true);
    setSelected((current) => current === id ? null : current);
  }, [applyLayout]);

  const updateFixture = useCallback((id: string, updates: Partial<RoomFixture>) => {
    applyLayout((current) => ({ ...current, fixtures: (current.fixtures ?? []).map((fixture) => fixture.id === id ? { ...fixture, ...updates } : fixture) }));
  }, [applyLayout]);

  const undo = useCallback(() => {
    setPast((history) => {
      const previous = history.at(-1);
      if (!previous) return history;
      setLayout((current) => {
        setFuture((redoHistory) => [current, ...redoHistory].slice(0, 50));
        setIsDirty(true);
        return previous;
      });
      lastMutationAt.current = 0;
      return history.slice(0, -1);
    });
  }, []);

  const redo = useCallback(() => {
    setFuture((history) => {
      const next = history[0];
      if (!next) return history;
      setLayout((current) => {
        setPast((undoHistory) => [...undoHistory, current].slice(-50));
        setIsDirty(true);
        return next;
      });
      lastMutationAt.current = 0;
      return history.slice(1);
    });
  }, []);

  const markSaved = useCallback(() => setIsDirty(false), []);

  // Applies a layout fetched from the backend, but never clobbers unsaved local edits.
  const hydrate = useCallback((remote: CroquisLayout) => {
    setIsDirty((dirty) => {
      if (!dirty) {
        setLayout(remote);
        setPast([]);
        setFuture([]);
        lastMutationAt.current = 0;
      }
      return dirty;
    });
  }, []);

  return useMemo(() => ({ layout, shelves, fixtures, selectedId, isDirty, canUndo: past.length > 0, canRedo: future.length > 0, undo, redo, setSelected, updateShelf, updateFixture, addShelf, deleteShelf, markSaved, hydrate }), [layout, shelves, fixtures, selectedId, isDirty, past.length, future.length, undo, redo, updateShelf, updateFixture, addShelf, deleteShelf, markSaved, hydrate]);
}
