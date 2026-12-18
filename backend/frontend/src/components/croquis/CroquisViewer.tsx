import { useEffect, useMemo, useRef, useState } from 'react';
import { Stage } from 'react-konva';
import { MapPin } from 'lucide-react';
import type { ShelfNode } from '@/types';
import type { RoomFixture } from './roomFixtures';
import { ROOM_FIXTURES } from './roomFixtures';
import { EditableFloorLayer } from './layers/EditableFloorLayer';
import { FurnitureLayer } from './layers/FurnitureLayer';
import { ShelvesLayer } from './layers/ShelvesLayer';
import { LabelsLayer } from './layers/LabelsLayer';
import { INITIAL_SHELVES, PASILLOS_CONFIG } from './initialLayout';

const CANVAS_WIDTH = 960;
const CANVAS_HEIGHT = 804;

interface CroquisViewerProps {
  shelves?: ShelfNode[];
  fixtures?: RoomFixture[];
  highlightPasillo?: number | null;
  highlightEstante?: string | null;
  onSelectShelf?: (pasillo: number, estante: string, category: string) => void;
}

interface PasilloPin {
  pasillo: number;
  leftPercent: number;
  topPercent: number;
  color: string;
  label: string;
  fullLabel: string;
}

/** Centro del bounding box de las secciones de cada pasillo, en porcentaje del lienzo (960x804) — permite anclar el indicador HTML sobre el canvas Konva sin recalcular en cada resize. */
function computePins(shelves: ShelfNode[]): PasilloPin[] {
  return PASILLOS_CONFIG.filter((config) => config.numero > 0)
    .map((config) => {
      const group = shelves.filter((shelf) => shelf.pasillo === config.numero);
      if (group.length === 0) return null;
      const minX = Math.min(...group.map((s) => s.x));
      const minY = Math.min(...group.map((s) => s.y));
      const maxX = Math.max(...group.map((s) => s.x + s.width));
      const maxY = Math.max(...group.map((s) => s.y + s.height));
      const centerX = (minX + maxX) / 2;
      const centerY = (minY + maxY) / 2;
      // Mantén los rótulos en los pasillos libres, no encima de los lomos de los libros.
      const pinPosition = config.numero === 1
        ? { x: maxX + 54, y: centerY + 58 }
        : config.numero === 2
          ? { x: centerX - 118, y: maxY + 122 }
          : config.numero === 3
            ? { x: minX - 109, y: centerY - 27 }
            : { x: centerX, y: centerY };
      return {
        pasillo: config.numero,
        leftPercent: (pinPosition.x / CANVAS_WIDTH) * 100,
        topPercent: (pinPosition.y / CANVAS_HEIGHT) * 100,
        color: config.color,
        label: `Pasillo ${config.numero}`,
        fullLabel: `Pasillo ${config.numero}: ${config.shortLabel}`,
      };
    })
    .filter((pin): pin is PasilloPin => pin !== null);
}

export function CroquisViewer({
  shelves,
  fixtures = ROOM_FIXTURES,
  highlightPasillo = null,
  highlightEstante = null,
  onSelectShelf,
}: CroquisViewerProps) {
  const data = shelves ?? INITIAL_SHELVES;
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const pins = useMemo(() => computePins(data), [data]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = entry.contentRect.width;
        setScale(w / CANVAS_WIDTH);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={containerRef} className="w-full overflow-hidden rounded-xl border border-slate-300 bg-white shadow-lg dark:border-slate-800 dark:bg-slate-950">
      <div className="relative" style={{ width: CANVAS_WIDTH * scale, height: CANVAS_HEIGHT * scale }}>
        {/* Stage debe recibir el tamaño YA escalado: si se le pasa el tamaño nativo (960x804)
            y solo se escala el contenido vía scaleX/scaleY, el <canvas> real sigue siendo
            960x804 y el div contenedor (más chico) lo recorta con overflow-hidden — el croquis
            se ve "incompleto" en pantallas angostas. Al escalar el propio Stage, canvas y
            contenedor miden exactamente lo mismo y no hay recorte. */}
        <Stage width={CANVAS_WIDTH * scale} height={CANVAS_HEIGHT * scale} scaleX={scale} scaleY={scale} style={{ display: 'block' }}>
          <EditableFloorLayer />
          <FurnitureLayer fixtures={fixtures} editable={false} />
          <ShelvesLayer
            shelves={data}
            schematic
            highlightPasillo={highlightPasillo}
            highlightEstante={highlightEstante}
            onSelectShelf={onSelectShelf}
          />
          <LabelsLayer shelves={data} showPasilloLabels={false} />
        </Stage>

        {pins.map((pin) => {
          const isActive = highlightPasillo === pin.pasillo;
          // Las estanterías de pared quedan pegadas al borde: si centráramos siempre el
          // indicador, la mitad se saldría del lienzo y overflow-hidden la recortaría.
          const anchor = pin.pasillo === 1 ? 'translate-x-0' : '-translate-x-1/2';
          return (
            <span
              key={pin.pasillo}
              title={pin.fullLabel}
              aria-label={pin.fullLabel}
              className={
                'pointer-events-none absolute inline-flex -translate-y-1/2 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold shadow-lg ring-1 ring-inset transition-all ' +
                anchor +
                (isActive ? ' bg-rose-500 text-white ring-rose-300/60' : ' bg-white/90 ring-slate-300 dark:bg-slate-950/85 dark:ring-slate-700')
              }
              style={{ left: `${pin.leftPercent}%`, top: `${pin.topPercent}%`, color: isActive ? undefined : pin.color }}
            >
              <MapPin className="h-3 w-3 shrink-0" />
              {pin.label}
            </span>
          );
        })}
      </div>
    </div>
  );
}
