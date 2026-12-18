import { Ellipse, Layer, Line, Rect, Text } from 'react-konva';

const ROOM = { x: 8, y: 10, width: 824, height: 780 };
const TILE_SIZE = 46;

/** Arquitectura fija del plano: piso cerámico, zócalos y acceso. */
export function EditableFloorLayer() {
  const tiles = Array.from({ length: 17 * 16 }, (_, index) => {
    const column = index % 17;
    const row = Math.floor(index / 17);
    const x = 23 + column * TILE_SIZE;
    const y = 24 + row * TILE_SIZE;
    const variation = (column * 7 + row * 11) % 5;
    return { x, y, variation, seed: column * 37 + row * 19 };
  });

  const doorArc = Array.from({ length: 19 }, (_, index) => {
    const angle = Math.PI + (Math.PI / 2) * (index / 18);
    return [716 + Math.cos(angle) * 58, 776 + Math.sin(angle) * 58];
  }).flat();

  return (
    <Layer listening={false}>
      <Rect width={960} height={804} fill="#f7f6f2" />

      {/* Muro exterior con canto de madera y sombra de contacto. */}
      <Rect
        x={ROOM.x}
        y={ROOM.y}
        width={ROOM.width}
        height={ROOM.height}
        fill="#60452f"
        stroke="#3c3026"
        strokeWidth={2}
        shadowColor="#202938"
        shadowBlur={13}
        shadowOffset={{ x: 3, y: 5 }}
        shadowOpacity={0.3}
      />
      <Rect x={14} y={16} width={812} height={768} fillLinearGradientStartPoint={{ x: 0, y: 16 }} fillLinearGradientEndPoint={{ x: 0, y: 784 }} fillLinearGradientColorStops={[0, '#d3ae82', 0.16, '#9c7049', 0.84, '#8b6241', 1, '#65472f']} stroke="#e0c29c" strokeWidth={1} />
      <Rect x={20} y={22} width={800} height={756} fill="#d8d0c3" stroke="#4c3a2b" strokeWidth={1} />
      <Rect
        x={23}
        y={25}
        width={794}
        height={750}
        fillLinearGradientStartPoint={{ x: 0, y: 25 }}
        fillLinearGradientEndPoint={{ x: 0, y: 775 }}
        fillLinearGradientColorStops={[0, '#e7e1d7', 0.5, '#e4ded4', 1, '#d8d0c4']}
      />

      {/* Baldosas de cerámica con juntas, bisel y reflejos sutiles. */}
      {tiles.map((tile, index) => (
        <GroupTile key={`tile-${index}`} {...tile} />
      ))}

      {/* Zócalo de madera en los muros; se interrumpe en la puerta. */}
      <Line points={[20, 25, 820, 25]} stroke="#704e34" strokeWidth={7} />
      <Line points={[20, 29, 820, 29]} stroke="#d6b28a" strokeWidth={1.4} opacity={0.9} />
      <Line points={[20, 25, 20, 775]} stroke="#704e34" strokeWidth={7} />
      <Line points={[24, 25, 24, 775]} stroke="#d6b28a" strokeWidth={1.4} opacity={0.9} />
      <Line points={[820, 25, 820, 775]} stroke="#704e34" strokeWidth={7} />
      <Line points={[816, 25, 816, 775]} stroke="#d6b28a" strokeWidth={1.4} opacity={0.9} />
      <Line points={[20, 775, 651, 775]} stroke="#704e34" strokeWidth={7} />
      <Line points={[780, 775, 820, 775]} stroke="#704e34" strokeWidth={7} />

      {/* Umbral y hoja abierta, con arco de giro y herrajes. */}
      <Rect x={649} y={772} width={134} height={13} fill="#eee7dc" />
      <Line points={[652, 770, 780, 770]} stroke="#9a7552" strokeWidth={2} />
      <Line points={[652, 782, 780, 782]} stroke="#9a7552" strokeWidth={2} />
      <Line points={doorArc} stroke="#9c8064" strokeWidth={1.5} dash={[4, 4]} opacity={0.8} />
      <Line points={[716, 776, 675, 735]} stroke="#563b28" strokeWidth={9} lineCap="square" />
      <Line points={[716, 773, 678, 735]} stroke="#bd956b" strokeWidth={2} lineCap="round" />
      <Ellipse x={682} y={740} radiusX={2.4} radiusY={2.4} fill="#d5b16d" stroke="#795b37" strokeWidth={0.8} />
      <Text x={680} y={748} width={92} text="ENTRADA" align="center" fontSize={9} fontStyle="bold" fill="#68513a" />
      <Text x={842} y={22} width={100} text="UNAIMP" fontSize={10} fontStyle="bold" fill="#9b8c78" />
    </Layer>
  );
}

function GroupTile({ x, y, variation, seed }: { x: number; y: number; variation: number; seed: number }) {
  const colors = ['#eee9e0', '#e8e3da', '#f0ece4', '#e5dfd5', '#ebe6dd'];
  const fleckX = x + 7 + (seed % 28);
  const fleckY = y + 8 + ((seed * 3) % 25);
  return (
    <>
      <Rect x={x} y={y} width={44} height={44} fill={colors[variation]} stroke="#c8c0b5" strokeWidth={0.8} />
      <Line points={[x + 1, y + 1, x + 43, y + 1]} stroke="#fffdfa" strokeWidth={1} opacity={0.86} />
      <Line points={[x + 1, y + 2, x + 1, y + 43]} stroke="#fffdfa" strokeWidth={0.8} opacity={0.55} />
      <Ellipse x={fleckX} y={fleckY} radiusX={1.1} radiusY={0.7} fill="#b8aa98" opacity={0.19} />
      <Ellipse x={x + 35 - (seed % 9)} y={y + 33 - (seed % 7)} radiusX={0.8} radiusY={0.6} fill="#ad9d89" opacity={0.16} />
    </>
  );
}
