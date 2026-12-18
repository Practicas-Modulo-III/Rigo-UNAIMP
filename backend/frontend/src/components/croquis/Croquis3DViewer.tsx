import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { Canvas, useFrame, type ThreeEvent } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { ShelfNode } from '@/types';
import { INITIAL_SHELVES, PASILLOS_CONFIG } from './initialLayout';
import { ROOM_FIXTURES } from './roomFixtures';
import type { RoomFixture } from './roomFixtures';

// El tipo de instancia sale del propio componente de drei: evita depender de three-stdlib,
// que es una dependencia transitiva y pnpm no expone en node_modules.
type OrbitControlsImpl = ComponentRef<typeof OrbitControls>;

// El croquis 2D vive en un lienzo de 960x804 px. En 3D usamos 1 unidad = 10 px y
// centramos la sala en el origen, así la escena mide 96 x 80.4 unidades.
const CANVAS_WIDTH = 960;
const CANVAS_HEIGHT = 804;
const UNIT = 0.1;
const ROOM_WIDTH = CANVAS_WIDTH * UNIT;
const ROOM_DEPTH = CANVAS_HEIGHT * UNIT;
const HIGHLIGHT_COLOR = '#f43f5e';
/** Mismo azul que la selección del editor 2D, para que ambas vistas se lean igual. */
const SELECTION_COLOR = '#38bdf8';
const SHELF_HEIGHT = 5.2;
const ROW_COUNT = 4;
const BOOK_SPACING = 0.42;

/** Paleta de lomos de libro — tonos cálidos de biblioteca, deliberadamente variados. */
const BOOK_COLORS = [
  '#b45309',
  '#7c2d12',
  '#1d4ed8',
  '#0f766e',
  '#166534',
  '#a16207',
  '#7e22ce',
  '#991b1b',
  '#0e7490',
  '#4d7c0f',
  '#9a3412',
  '#3730a3',
];

/** Hash determinista simple: mismo índice siempre da el mismo "azar" (sin parpadeos entre renders). */
function pseudoRandom(seed: number): number {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

interface ShelfBox {
  shelf: ShelfNode;
  /** Centro de la estantería en coordenadas de mundo (x, z). */
  center: [number, number];
  /** Tamaño en planta ya convertido a unidades de mundo: [ancho en X, profundidad en Z]. */
  footprint: [number, number];
  color: string;
}

function colorFor(shelf: ShelfNode): string {
  return shelf.metadata?.color ?? PASILLOS_CONFIG.find((c) => c.numero === shelf.pasillo)?.color ?? '#64748b';
}

/** Centro de una estantería en coordenadas de mundo (x, z), a partir del lienzo 2D de 960x804. */
function centerOf(shelf: ShelfNode): [number, number] {
  return [
    (shelf.x + shelf.width / 2 - CANVAS_WIDTH / 2) * UNIT,
    (shelf.y + shelf.height / 2 - CANVAS_HEIGHT / 2) * UNIT,
  ];
}

function toBoxes(shelves: ShelfNode[]): ShelfBox[] {
  return shelves.map((shelf) => ({
    shelf,
    center: centerOf(shelf),
    // La escala exacta en píxeles hace que las estanterías se lean como líneas desde la
    // cámara isométrica. Engrosamos solo su fondo, sin alargar los módulos ni moverlos.
    footprint: shelf.width >= shelf.height
      ? [shelf.width * UNIT, shelf.height * UNIT * 2]
      : [shelf.width * UNIT * 2, shelf.height * UNIT],
    color: colorFor(shelf),
  }));
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Arrastre en curso: qué sección se mueve y el desfase entre el punto agarrado y su centro,
    para que la estantería no salte al centro del cursor al empezar a arrastrar. */
interface DragState {
  id: string;
  kind: 'shelf' | 'fixture';
  offsetX: number;
  offsetZ: number;
}

type StartDragHandler = (shelf: ShelfNode, point: THREE.Vector3) => void;
type StartFixtureDragHandler = (fixture: RoomFixture, point: THREE.Vector3) => void;

/** Piso de baldosa clara con juntas sutiles — sala real, no la foto cenital aplanada. */
function Floor() {
  const tileTexture = useMemo(() => {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#f3f0e8';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#ddd6c9';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, size, size);
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(ROOM_WIDTH / 5, ROOM_DEPTH / 5);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }, []);

  return (
    <mesh rotation-x={-Math.PI / 2} receiveShadow>
      <planeGeometry args={[ROOM_WIDTH, ROOM_DEPTH]} />
      <meshStandardMaterial map={tileTexture} roughness={0.9} metalness={0} />
    </mesh>
  );
}

/** Paredes perimetrales — dan sensación de sala cerrada sin tapar la vista desde arriba. */
function RoomFrame() {
  const wallHeight = 3.4;
  const walls: Array<{ position: [number, number, number]; size: [number, number, number] }> = [
    { position: [0, wallHeight / 2, -ROOM_DEPTH / 2], size: [ROOM_WIDTH, wallHeight, 0.28] },
    { position: [-6.75, wallHeight / 2, ROOM_DEPTH / 2], size: [82.5, wallHeight, 0.28] },
    { position: [45.25, wallHeight / 2, ROOM_DEPTH / 2], size: [5.5, wallHeight, 0.28] },
    { position: [-ROOM_WIDTH / 2, wallHeight / 2, 0], size: [0.28, wallHeight, ROOM_DEPTH] },
    { position: [ROOM_WIDTH / 2, wallHeight / 2, 0], size: [0.28, wallHeight, ROOM_DEPTH] },
  ];
  return (
    <group>
      {walls.map((wall, index) => (
        <mesh key={index} position={wall.position} receiveShadow>
          <boxGeometry args={wall.size} />
          <meshStandardMaterial color="#d2c8b7" roughness={0.86} />
        </mesh>
      ))}
    </group>
  );
}

/** Lomos de libro instanciados: una sola malla por estante, cientos de "libros" sin costo de dibujo extra. */
function BookRows({
  length,
  depth,
  lengthAxis,
  openSign,
}: {
  length: number;
  depth: number;
  lengthAxis: 'x' | 'z';
  openSign: number;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const spineDetailRef = useRef<THREE.InstancedMesh>(null);
  const bookDepth = Math.min(0.7, depth * 0.55);
  const count = Math.max(1, Math.floor(length / BOOK_SPACING));

  // useLayoutEffect (no useMemo): el <instancedMesh> aún no existe durante el render, el ref
  // solo queda listo tras el commit — escribir las matrices ahí evita instancias en blanco.
  useLayoutEffect(() => {
    const mesh = meshRef.current;
    const details = spineDetailRef.current;
    if (!mesh || !details) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const rowGap = SHELF_HEIGHT / ROW_COUNT;
    let i = 0;
    for (let row = 0; row < ROW_COUNT; row += 1) {
      // Cada fila queda entre dos repisas, no debajo del piso como ocurría con la fórmula centrada.
      const y = rowGap * (row + 0.5);
      for (let col = 0; col < count; col += 1) {
        const seed = row * 1000 + col;
        const along = (col + 0.5) * BOOK_SPACING - length / 2 + (pseudoRandom(seed) - 0.5) * 0.06;
        const bookHeight = 0.82 + pseudoRandom(seed + 7) * 0.32;
        const bookWidth = BOOK_SPACING * (0.74 + pseudoRandom(seed + 13) * 0.2);
        const faceOffset = (depth / 2 - bookDepth / 2 - 0.05) * openSign;

        if (lengthAxis === 'x') {
          dummy.position.set(along, y, faceOffset);
          dummy.scale.set(bookWidth, bookHeight, bookDepth);
        } else {
          dummy.position.set(faceOffset, y, along);
          dummy.scale.set(bookDepth, bookHeight, bookWidth);
        }
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        color.set(BOOK_COLORS[Math.floor(pseudoRandom(seed + 21) * BOOK_COLORS.length)]);
        mesh.setColorAt(i, color);

        // Una pequeña nervadura dorada por lomo ayuda a distinguir volúmenes individuales.
        const spineY = y + bookHeight * 0.22;
        const spineFace = faceOffset + (bookDepth / 2 + 0.025) * openSign;
        if (lengthAxis === 'x') {
          dummy.position.set(along, spineY, spineFace);
          dummy.scale.set(bookWidth * 0.76, 0.055, 0.045);
        } else {
          dummy.position.set(spineFace, spineY, along);
          dummy.scale.set(0.045, 0.055, bookWidth * 0.76);
        }
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        details.setMatrixAt(i, dummy.matrix);
        color.set(pseudoRandom(seed + 33) > 0.35 ? '#e8c16a' : '#f2d99a');
        details.setColorAt(i, color);
        i += 1;
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    details.instanceMatrix.needsUpdate = true;
    if (details.instanceColor) details.instanceColor.needsUpdate = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [length, depth, lengthAxis, openSign, count]);

  return (
    <group>
      <instancedMesh ref={meshRef} args={[undefined, undefined, count * ROW_COUNT]} receiveShadow>
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial roughness={0.68} metalness={0.02} />
      </instancedMesh>
      <instancedMesh ref={spineDetailRef} args={[undefined, undefined, count * ROW_COUNT]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.42} metalness={0.18} />
      </instancedMesh>
    </group>
  );
}

interface BookshelfProps {
  box: ShelfBox;
  isHighlighted: boolean;
  isSelected?: boolean;
  editable?: boolean;
  onSelect?: (shelf: ShelfNode) => void;
  onStartDrag?: StartDragHandler;
}

/** Estantería real: armazón de madera + tablas + libros instanciados + rótulo 3D — nada de cajas planas. */
function Bookshelf({ box, isHighlighted, isSelected = false, editable = false, onSelect, onStartDrag }: BookshelfProps) {
  const [hovered, setHovered] = useState(false);
  const { shelf, center, footprint, color } = box;
  const [sizeX, sizeZ] = footprint;
  const lengthAxis: 'x' | 'z' = sizeX >= sizeZ ? 'x' : 'z';
  const length = lengthAxis === 'x' ? sizeX : sizeZ;
  const depth = lengthAxis === 'x' ? sizeZ : sizeX;
  // El lado abierto (donde van los libros) mira hacia el centro de la sala, no hacia la pared.
  const openSign = lengthAxis === 'x' ? (center[1] <= 0 ? 1 : -1) : (center[0] <= 0 ? 1 : -1);
  const activeColor = isHighlighted ? HIGHLIGHT_COLOR : isSelected ? SELECTION_COLOR : color;

  // El armazón sólido solo ocupa la mitad trasera (contra la pared): si llenara toda la
  // profundidad taparía tablas y libros como una tapa — con esto quedan a la vista al frente.
  const carcassDepth = depth * 0.55;
  const carcassOffset = ((depth - carcassDepth) / 2) * -openSign;
  const carcassSize: [number, number, number] =
    lengthAxis === 'x' ? [length, SHELF_HEIGHT, carcassDepth] : [carcassDepth, SHELF_HEIGHT, length];
  const carcassPosition: [number, number, number] =
    lengthAxis === 'x' ? [0, SHELF_HEIGHT / 2, carcassOffset] : [carcassOffset, SHELF_HEIGHT / 2, 0];
  const uprightPositions = length > 12 ? [-length / 2 + 0.14, 0, length / 2 - 0.14] : [-length / 2 + 0.14, length / 2 - 0.14];
  // El clic funciona en toda la huella (invisible), así el armazón angosto no reduce el área clicable.
  const hitboxSize: [number, number, number] =
    lengthAxis === 'x' ? [length, SHELF_HEIGHT, depth] : [depth, SHELF_HEIGHT, length];

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    onSelect?.(shelf);
  };

  const shelfBoardY = [1, 2, 3].map((row) => (SHELF_HEIGHT / ROW_COUNT) * row);

  return (
    <group position={[center[0], 0, center[1]]}>
      {/* Caja invisible del tamaño completo, solo para clic/hover — meshBasicMaterial con
          opacity 0 en vez de `visible={false}`, porque three.js ignora objetos no visibles
          al lanzar rayos (el clic dejaría de funcionar). */}
      <mesh
        position={[0, SHELF_HEIGHT / 2, 0]}
        onClick={handleClick}
        onPointerDown={(event) => {
          if (!editable) return;
          event.stopPropagation();
          onStartDrag?.(shelf, event.point);
        }}
        onPointerOver={(event) => {
          event.stopPropagation();
          setHovered(true);
          document.body.style.cursor = editable ? 'grab' : 'pointer';
        }}
        onPointerOut={() => {
          setHovered(false);
          document.body.style.cursor = 'auto';
        }}
      >
        <boxGeometry args={hitboxSize} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Realce de selección pintado en el piso: se ve desde la cámara cenital sin tapar la estantería. */}
      {isSelected ? (
        <mesh rotation-x={-Math.PI / 2} position={[0, 0.05, 0]}>
          <planeGeometry args={[sizeX + 0.7, sizeZ + 0.7]} />
          <meshBasicMaterial color={SELECTION_COLOR} transparent opacity={0.45} depthWrite={false} />
        </mesh>
      ) : null}

      {/* Armazón: madera oscura sólida contra la pared — le da el volumen que faltaba. */}
      <mesh position={carcassPosition} castShadow receiveShadow>
        <boxGeometry args={carcassSize} />
        <meshStandardMaterial color="#3b2a1d" roughness={0.8} metalness={0.05} />
      </mesh>

      {uprightPositions.map((along, index) => (
        <mesh
          key={`upright-${index}`}
          position={lengthAxis === 'x' ? [along, SHELF_HEIGHT / 2, 0] : [0, SHELF_HEIGHT / 2, along]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={lengthAxis === 'x' ? [0.24, SHELF_HEIGHT, depth * 0.94] : [depth * 0.94, SHELF_HEIGHT, 0.24]} />
          <meshStandardMaterial color="#805637" roughness={0.72} />
        </mesh>
      ))}

      {/* Tablas horizontales del estante, apenas más claras que el armazón. */}
      {shelfBoardY.map((y, index) => (
        <mesh
          key={index}
          position={[0, y, 0]}
          scale={lengthAxis === 'x' ? [length * 0.98, 0.12, depth * 0.95] : [depth * 0.95, 0.12, length * 0.98]}
        >
          <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#765238" roughness={0.7} />
        </mesh>
      ))}

      <BookRows length={length} depth={depth} lengthAxis={lengthAxis} openSign={openSign} />

      {/* Franja de color en el borde frontal (delgada, NO del tamaño de la huella completa:
          eso era el bug que tapaba el armazón, las tablas y los libros como un techo). */}
      <mesh
        position={[
          lengthAxis === 'x' ? 0 : (depth / 2 - 0.15) * openSign,
          SHELF_HEIGHT + 0.15,
          lengthAxis === 'x' ? (depth / 2 - 0.15) * openSign : 0,
        ]}
        scale={lengthAxis === 'x' ? [length * 0.98, 0.22, 0.32] : [0.32, 0.22, length * 0.98]}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial
          color={activeColor}
          emissive={activeColor}
          emissiveIntensity={isHighlighted ? 0.9 : isSelected ? 0.8 : hovered ? 0.5 : 0.25}
        />
      </mesh>

      {/* Rótulo flotante de alto contraste; el código permanece visible al navegar por la escena. */}
      <Html position={[0, SHELF_HEIGHT + 0.36, 0]} center distanceFactor={62} zIndexRange={[30, 0]}>
        <span className="pointer-events-none inline-flex items-center whitespace-nowrap rounded-md border border-white/90 bg-white/95 px-1.5 py-0.5 font-mono text-[8px] font-extrabold text-slate-800 shadow-md sm:px-2 sm:py-1 sm:text-[10px]">
          {shelf.code}
        </span>
      </Html>

      {(isHighlighted || isSelected || hovered) ? (
        <Html position={[0, SHELF_HEIGHT + 1.1, 0]} center distanceFactor={58} zIndexRange={[40, 0]}>
          <span
            className={
              'pointer-events-none inline-flex max-w-56 items-center whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold shadow-lg ring-1 ring-inset ' +
              (isHighlighted ? 'bg-rose-600 text-white ring-rose-300' : isSelected ? 'bg-sky-700 text-white ring-sky-300' : 'bg-white text-slate-800 ring-slate-300')
            }
          >
            {shelf.name}
          </span>
        </Html>
      ) : null}
    </group>
  );
}

/** Mueble bajo del área de archivo (pasillo 0) — cajonera simple, sin libros.
    Las secciones nuevas nacen en el pasillo 0, así que en modo edición también se arrastran. */
function ArchiveCabinet({
  box,
  isSelected = false,
  editable = false,
  onStartDrag,
}: {
  box: ShelfBox;
  isSelected?: boolean;
  editable?: boolean;
  onStartDrag?: StartDragHandler;
}) {
  const { shelf, center, footprint } = box;
  const spineCount = Math.max(5, Math.floor(footprint[0] / 1.25));
  return (
    <group position={[center[0], 0, center[1]]}>
      {editable ? (
        <mesh
          position={[0, 0.8, 0]}
          onPointerDown={(event) => {
            event.stopPropagation();
            onStartDrag?.(shelf, event.point);
          }}
          onPointerOver={(event) => {
            event.stopPropagation();
            document.body.style.cursor = 'grab';
          }}
          onPointerOut={() => {
            document.body.style.cursor = 'auto';
          }}
        >
          <boxGeometry args={[footprint[0], 1.6, footprint[1]]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      ) : null}

      {isSelected ? (
        <mesh rotation-x={-Math.PI / 2} position={[0, 0.05, 0]}>
          <planeGeometry args={[footprint[0] + 0.7, footprint[1] + 0.7]} />
          <meshBasicMaterial color={SELECTION_COLOR} transparent opacity={0.45} depthWrite={false} />
        </mesh>
      ) : null}

      <mesh position={[0, 0.75, 0]}>
        <boxGeometry args={[footprint[0] * 0.96, 1.5, footprint[1] * 0.96]} />
        <meshStandardMaterial color={isSelected ? SELECTION_COLOR : '#334155'} roughness={0.6} metalness={0.2} />
      </mesh>
      <mesh position={[0, 1.55, 0]}>
        <boxGeometry args={[footprint[0] * 0.98, 0.1, footprint[1] * 0.98]} />
        <meshStandardMaterial color="#9a6b43" roughness={0.62} />
      </mesh>
      {Array.from({ length: spineCount }, (_, index) => (
        <mesh key={`archive-book-${index}`} position={[(index - (spineCount - 1) / 2) * (footprint[0] / spineCount), 2.08, 0]} castShadow>
          <boxGeometry args={[footprint[0] / spineCount * 0.72, 0.9 + (index % 3) * 0.12, footprint[1] * 0.56]} />
          <meshStandardMaterial color={BOOK_COLORS[(index * 3 + shelf.code.length) % BOOK_COLORS.length]} roughness={0.7} />
        </mesh>
      ))}
      <Html position={[0, 2.8, 0]} center distanceFactor={62} zIndexRange={[30, 0]}>
        <span className="pointer-events-none rounded-md border border-white/90 bg-white/95 px-1.5 py-0.5 font-mono text-[8px] font-extrabold text-slate-800 shadow-md sm:px-2 sm:py-1 sm:text-[10px]">
          {shelf.code}
        </span>
      </Html>
    </group>
  );
}

/** Mobiliario a escala del plano 2D, con sillas y equipos de consulta visibles en ambas vistas. */
function ReadingTable({ fixture, editable, onStartDrag }: { fixture: RoomFixture; editable?: boolean; onStartDrag?: StartFixtureDragHandler }) {
  const tableW = fixture.width * UNIT;
  const tableD = fixture.height * UNIT;
  const centerX = (fixture.x + fixture.width / 2 - CANVAS_WIDTH / 2) * UNIT;
  const centerZ = (fixture.y + fixture.height / 2 - CANVAS_HEIGHT / 2) * UNIT;
  const perSide = Math.ceil(fixture.seats / 2);
  const chairs = Array.from({ length: fixture.seats }, (_, index) => ({
    along: (Math.floor(index / 2) + 0.5) * (tableW / perSide) - tableW / 2,
    side: index % 2 === 0 ? -1 : 1,
  }));

  return (
    <group position={[centerX, 0, centerZ]} scale={1.35} onPointerDown={(event) => {
      if (!editable) return;
      event.stopPropagation();
      onStartDrag?.(fixture, event.point);
    }}>
      {chairs.map(({ along, side }, index) => (
        <group key={`${fixture.id}-chair-${index}`} position={[along, 0, side * (tableD / 2 + 0.82)]}>
          <mesh position={[0, 0.43, 0]} castShadow>
            <boxGeometry args={[1.05, 0.12, 0.95]} />
            <meshStandardMaterial color="#27364a" roughness={0.72} />
          </mesh>
          <mesh position={[0, 0.82, side * 0.39]} castShadow>
            <boxGeometry args={[1.05, 0.78, 0.12]} />
            <meshStandardMaterial color="#35465d" roughness={0.72} />
          </mesh>
          <mesh position={[0, 0.49, side * 0.02]}>
            <boxGeometry args={[0.72, 0.05, 0.62]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.58} />
          </mesh>
        </group>
      ))}

      <mesh position={[0, 0.76, 0]} castShadow receiveShadow>
        <boxGeometry args={[tableW, 0.2, tableD]} />
        <meshStandardMaterial color="#f7f5ef" roughness={0.48} />
      </mesh>
      <mesh position={[0, 0.64, 0]}>
        <boxGeometry args={[tableW * 0.92, 0.08, tableD * 0.88]} />
        <meshStandardMaterial color="#a9784b" roughness={0.68} />
      </mesh>
      {[-1, 1].map((sx) => [-1, 1].map((sz) => (
        <mesh key={`${sx}-${sz}`} position={[sx * (tableW / 2 - 0.65), 0.32, sz * (tableD / 2 - 0.55)]}>
          <boxGeometry args={[0.16, 0.64, 0.16]} />
          <meshStandardMaterial color="#7c5b40" roughness={0.75} />
        </mesh>
      )))}

      {Array.from({ length: fixture.computers }, (_, index) => {
        const x = (index - (fixture.computers - 1) / 2) * Math.min(5, tableW / (fixture.computers + 0.5));
        return (
          <group key={`${fixture.id}-computer-${index}`} position={[x, 0, -tableD * 0.12]} scale={1.7}>
            <mesh position={[0, 0.96, 0]} castShadow>
              <boxGeometry args={[1.65, 0.12, 0.9]} />
              <meshStandardMaterial color="#26364a" roughness={0.52} />
            </mesh>
            <mesh position={[0, 1.7, -0.14]} castShadow>
              <boxGeometry args={[1.55, 1.05, 0.12]} />
              <meshStandardMaterial color="#1e293b" roughness={0.38} />
            </mesh>
            <mesh position={[0, 1.72, -0.065]}>
              <boxGeometry args={[1.34, 0.82, 0.025]} />
              <meshStandardMaterial color="#65c7ff" emissive="#1677ff" emissiveIntensity={0.42} roughness={0.24} />
            </mesh>
            <mesh position={[1.16, 1.25, 0.02]} castShadow>
              <boxGeometry args={[0.44, 1.6, 0.58]} />
              <meshStandardMaterial color="#39485b" roughness={0.5} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

interface CameraFocusProps {
  target: [number, number] | null;
  controlsRef: RefObject<OrbitControlsImpl | null>;
}

/** Acerca suavemente la cámara a la estantería resaltada por RIGO. */
function CameraFocus({ target, controlsRef }: CameraFocusProps) {
  const desired = useRef(new THREE.Vector3(0, 0, 0));

  useFrame(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    desired.current.set(target ? target[0] : 0, target ? 1.6 : 0, target ? target[1] : 0);
    if (controls.target.distanceTo(desired.current) < 0.05) return;
    controls.target.lerp(desired.current, 0.08);
    controls.update();
  });

  return null;
}

interface Croquis3DViewerProps {
  shelves?: ShelfNode[];
  highlightPasillo?: number | null;
  highlightEstante?: string | null;
  onSelectShelf?: (pasillo: number, estante: string, category: string) => void;
  /** Modo administrador: permite arrastrar las secciones sobre el piso. */
  editable?: boolean;
  selectedId?: string | null;
  onSelectId?: (id: string | null) => void;
  onMoveShelf?: (id: string, x: number, y: number) => void;
  fixtures?: RoomFixture[];
  onMoveFixture?: (id: string, x: number, y: number) => void;
}

export function Croquis3DViewer({
  shelves,
  highlightPasillo = null,
  highlightEstante = null,
  onSelectShelf,
  editable = false,
  selectedId = null,
  onSelectId,
  onMoveShelf,
  fixtures = ROOM_FIXTURES,
  onMoveFixture,
}: Croquis3DViewerProps) {
  const data = shelves ?? INITIAL_SHELVES;
  const boxes = useMemo(() => toBoxes(data), [data]);
  const shelfBoxes = boxes.filter((box) => box.shelf.pasillo > 0);
  const archiveBoxes = boxes.filter((box) => box.shelf.pasillo === 0);
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);

  const startDrag = useCallback<StartDragHandler>((shelf, point) => {
    const [centerX, centerZ] = centerOf(shelf);
    setDrag({ id: shelf.id, kind: 'shelf', offsetX: centerX - point.x, offsetZ: centerZ - point.z });
    onSelectId?.(shelf.id);
    // También por ref, no solo por prop: OrbitControls ya recibió este mismo pointerdown y
    // empezaría a girar la cámara durante el frame que falta para que `enabled` se aplique.
    if (controlsRef.current) controlsRef.current.enabled = false;
  }, [onSelectId]);

  const startFixtureDrag = useCallback<StartFixtureDragHandler>((fixture, point) => {
    const centerX = (fixture.x + fixture.width / 2 - CANVAS_WIDTH / 2) * UNIT;
    const centerZ = (fixture.y + fixture.height / 2 - CANVAS_HEIGHT / 2) * UNIT;
    setDrag({ id: fixture.id, kind: 'fixture', offsetX: centerX - point.x, offsetZ: centerZ - point.z });
  }, []);

  const endDrag = useCallback(() => {
    setDrag(null);
    if (controlsRef.current) controlsRef.current.enabled = true;
  }, []);

  // Red de seguridad: si se suelta el botón fuera del lienzo, el pointerup nunca llega a la
  // escena y la sección quedaría pegada al cursor.
  useEffect(() => {
    if (!drag) return undefined;
    window.addEventListener('pointerup', endDrag);
    return () => window.removeEventListener('pointerup', endDrag);
  }, [drag, endDrag]);

  /** Traduce el punto del piso bajo el cursor a coordenadas del lienzo 2D (960x804), acotadas
      a la sala: 3D y 2D comparten el mismo layout, así que mover aquí mueve allá. */
  const dragTo = useCallback((point: THREE.Vector3) => {
    if (!drag || !onMoveShelf) return;
    if (drag.kind === 'fixture') {
      const fixture = fixtures.find((item) => item.id === drag.id);
      if (!fixture || !onMoveFixture) return;
      onMoveFixture(fixture.id, Math.round(clamp((point.x + drag.offsetX) / UNIT + CANVAS_WIDTH / 2 - fixture.width / 2, 0, CANVAS_WIDTH - fixture.width)), Math.round(clamp((point.z + drag.offsetZ) / UNIT + CANVAS_HEIGHT / 2 - fixture.height / 2, 0, CANVAS_HEIGHT - fixture.height)));
      return;
    }
    const shelf = data.find((item) => item.id === drag.id);
    if (!shelf) return;
    const x = (point.x + drag.offsetX) / UNIT + CANVAS_WIDTH / 2 - shelf.width / 2;
    const y = (point.z + drag.offsetZ) / UNIT + CANVAS_HEIGHT / 2 - shelf.height / 2;
    onMoveShelf(
      shelf.id,
      Math.round(clamp(x, 0, CANVAS_WIDTH - shelf.width)),
      Math.round(clamp(y, 0, CANVAS_HEIGHT - shelf.height)),
    );
  }, [drag, data, fixtures, onMoveShelf, onMoveFixture]);

  const isHighlighted = (shelf: ShelfNode) =>
    highlightPasillo != null &&
    shelf.pasillo === highlightPasillo &&
    (highlightEstante == null || shelf.estante === highlightEstante);

  const focusTarget = useMemo(() => {
    const match = boxes.find((box) => isHighlighted(box.shelf));
    return match ? match.center : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boxes, highlightPasillo, highlightEstante]);

  return (
    <div
      className={
        'relative w-full overflow-hidden rounded-2xl border border-slate-300 bg-[#e8edf1] shadow-xl dark:border-slate-700' +
        (drag ? ' cursor-grabbing' : '')
      }
    >
      <div className="aspect-[960/804] min-h-[280px] w-full sm:min-h-0" style={{ touchAction: 'none' }}>
        {/* Cámara a ~105 unidades: con fov 45 y lienzo 1.194:1 el campo visible mide ~103 x 87
            unidades, justo lo necesario para encuadrar la sala de 96 x 80.4 con un margen mínimo. */}
        <Canvas
          shadows
          // Limita el trabajo de rasterizado en pantallas HiDPI; el croquis no necesita 2x.
          dpr={[1, 1.5]}
          camera={{ position: [0, 73, 75], fov: 45, zoom: 1.2, near: 0.1, far: 500 }}
          onPointerMissed={() => {
            if (editable && !drag) onSelectId?.(null);
          }}
        >
          <color attach="background" args={['#e8edf1']} />
          <hemisphereLight intensity={0.9} groundColor="#c8c1b4" />
          <ambientLight intensity={0.62} />
          <directionalLight
            position={[35, 55, 25]}
            intensity={1.65}
            castShadow
            shadow-mapSize-width={512}
            shadow-mapSize-height={512}
            shadow-camera-left={-ROOM_WIDTH / 1.6}
            shadow-camera-right={ROOM_WIDTH / 1.6}
            shadow-camera-top={ROOM_DEPTH / 1.6}
            shadow-camera-bottom={-ROOM_DEPTH / 1.6}
          />

          <Suspense fallback={null}>
            <Floor />
          </Suspense>
          <RoomFrame />

          {shelfBoxes.map((box) => (
            <Bookshelf
              key={box.shelf.id}
              box={box}
              isHighlighted={isHighlighted(box.shelf)}
              isSelected={selectedId === box.shelf.id}
              editable={editable}
              onSelect={(shelf) => onSelectShelf?.(shelf.pasillo, shelf.estante, shelf.category)}
              onStartDrag={startDrag}
            />
          ))}

          {archiveBoxes.map((box) => (
            <ArchiveCabinet
              key={box.shelf.id}
              box={box}
              isSelected={selectedId === box.shelf.id}
              editable={editable}
              onStartDrag={startDrag}
            />
          ))}

          {/* Plano de arrastre: solo existe mientras se mueve una sección. Es invisible pero
              opaco al rayo (opacity 0 en vez de visible={false}, que anularía el raycast) y
              mucho más grande que la sala, para que el puntero nunca se salga de él. */}
          {drag ? (
            <mesh
              rotation-x={-Math.PI / 2}
              onPointerMove={(event) => {
                event.stopPropagation();
                dragTo(event.point);
              }}
              onPointerUp={endDrag}
            >
              <planeGeometry args={[ROOM_WIDTH * 4, ROOM_DEPTH * 4]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
          ) : null}

          {fixtures.map((fixture) => (
            <ReadingTable key={fixture.id} fixture={fixture} editable={editable} onStartDrag={startFixtureDrag} />
          ))}

          <OrbitControls
            ref={controlsRef}
            enabled={!drag}
            enableDamping
            dampingFactor={0.08}
            minDistance={10}
            maxDistance={180}
            maxPolarAngle={Math.PI / 2.8}
            makeDefault
          />
          <CameraFocus target={focusTarget} controlsRef={controlsRef} />
        </Canvas>
      </div>

      <span className="pointer-events-none absolute bottom-3 left-3 rounded-lg border border-slate-200 bg-white/95 px-3 py-1.5 text-[11px] font-semibold text-slate-700 shadow-md">
        {editable
          ? 'Arrastra una sección para moverla · gira con el fondo · rueda para acercar'
          : 'Arrastra para girar · rueda para acercar · clic en una estantería'}
      </span>

      {editable ? (
        <span className="pointer-events-none absolute right-3 top-3 rounded-lg border border-white/80 bg-white/95 px-3 py-1.5 text-[11px] font-bold text-slate-700 shadow-md">
          Modo edición 3D
        </span>
      ) : null}
    </div>
  );
}
