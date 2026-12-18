import { Ellipse, Group, Layer, Line, Rect, Text } from 'react-konva';
import type { RoomFixture } from '../roomFixtures';

interface FurnitureLayerProps {
  fixtures: RoomFixture[];
  editable?: boolean;
  onDragEnd?: (id: string, x: number, y: number) => void;
}

function Chair({ x, y, flipped = false }: { x: number; y: number; flipped?: boolean }) {
  return (
    <Group x={x} y={y} scaleY={flipped ? -1 : 1}>
      <Ellipse x={0} y={3} radiusX={13} radiusY={9} fill="#3d3027" opacity={0.22} />
      <Line points={[-9, 1, -12, 9, 11, 9, 8, 1]} stroke="#303743" strokeWidth={1.4} lineCap="round" />
      <Line points={[-10, 6, 10, 6]} stroke="#aeb4bb" strokeWidth={0.8} opacity={0.65} />
      <Rect x={-12} y={-15} width={24} height={10} cornerRadius={4} fillLinearGradientStartPoint={{ x: 0, y: -15 }} fillLinearGradientEndPoint={{ x: 0, y: -5 }} fillLinearGradientColorStops={[0, '#68717a', 0.42, '#424a54', 1, '#252c35']} stroke="#1d2530" strokeWidth={1} shadowColor="#111827" shadowBlur={2} shadowOpacity={0.24} />
      <Rect x={-9} y={-13} width={18} height={1.4} cornerRadius={1} fill="#d5d8db" opacity={0.44} />
      <Ellipse x={0} y={0} radiusX={10.5} radiusY={7.5} fillLinearGradientStartPoint={{ x: -10, y: -7 }} fillLinearGradientEndPoint={{ x: 10, y: 7 }} fillLinearGradientColorStops={[0, '#89919a', 0.38, '#606a75', 1, '#36404c']} stroke="#293342" strokeWidth={1} />
      <Ellipse x={0} y={-1} radiusX={6.5} radiusY={4} fill="#aeb5bc" opacity={0.2} />
      <Line points={[-5, 4.5, 5, 4.5]} stroke="#b8bec4" strokeWidth={0.55} opacity={0.58} />
    </Group>
  );
}

function Computer({ x, y }: { x: number; y: number }) {
  return (
    <Group x={x} y={y}>
      <Rect x={-14} y={-13} width={28} height={21} cornerRadius={2} fill="#17212d" stroke="#111827" strokeWidth={1} shadowColor="#111827" shadowBlur={2} shadowOpacity={0.25} />
      <Rect x={-11} y={-10} width={22} height={15} fillLinearGradientStartPoint={{ x: 0, y: -10 }} fillLinearGradientEndPoint={{ x: 0, y: 5 }} fillLinearGradientColorStops={[0, '#a7e6f7', 0.24, '#54b9df', 0.72, '#2583b2', 1, '#17496b']} />
      <Line points={[-9, -8, 7, -8]} stroke="#e4f9ff" strokeWidth={0.8} opacity={0.72} />
      <Line points={[-2, 8, -2, 11, -7, 12, 4, 12]} stroke="#4b5563" strokeWidth={1.5} lineCap="round" />
      <Rect x={-10} y={14} width={20} height={5} cornerRadius={1.5} fill="#3d4652" stroke="#202833" strokeWidth={0.7} />
      <Line points={[-7, 15, 7, 15]} stroke="#aab2bc" strokeWidth={0.55} opacity={0.8} />
      <Line points={[-7, 17, 7, 17]} stroke="#161d26" strokeWidth={0.45} opacity={0.9} />
      <Ellipse x={14} y={17} radiusX={2.4} radiusY={3.2} fill="#e5e7eb" stroke="#8b929a" strokeWidth={0.65} />
      <Rect x={17} y={-12} width={9} height={24} cornerRadius={1.5} fillLinearGradientStartPoint={{ x: 17, y: 0 }} fillLinearGradientEndPoint={{ x: 26, y: 0 }} fillLinearGradientColorStops={[0, '#535b66', 1, '#1d232c']} stroke="#171c22" strokeWidth={1} />
      <Ellipse x={21.5} y={8} radiusX={1} radiusY={1} fill="#61c8ed" />
    </Group>
  );
}

export function FurnitureLayer({ fixtures, editable, onDragEnd }: FurnitureLayerProps) {
  return (
    <Layer>
      {fixtures.map((fixture) => {
        const workstation = fixture.id === 'puesto-consulta';
        const seatsPerSide = Math.ceil(fixture.seats / 2);
        return (
          <Group
            key={fixture.id}
            x={fixture.x}
            y={fixture.y}
            draggable={editable}
            name="furniture"
            onDragEnd={(event) => onDragEnd?.(fixture.id, Math.round(event.target.x()), Math.round(event.target.y()))}
            cursor={editable ? 'move' : 'default'}
          >
            {Array.from({ length: seatsPerSide }, (_, index) => {
              const x = fixture.width * ((index + 1) / (seatsPerSide + 1));
              return (
                <Group key={`seat-${index}`}>
                  <Chair x={x} y={-5} flipped />
                  <Chair x={x} y={fixture.height + 6} />
                </Group>
              );
            })}

            <Rect x={2} y={4} width={fixture.width} height={fixture.height} cornerRadius={10} fill="#30241b" opacity={0.25} shadowColor="#29231d" shadowBlur={10} shadowOffset={{ x: 2, y: 5 }} shadowOpacity={0.32} />
            {/* Canto de madera visible alrededor del tablero, como en el mobiliario del local. */}
            <Rect width={fixture.width} height={fixture.height} cornerRadius={10} fillLinearGradientStartPoint={{ x: 0, y: 0 }} fillLinearGradientEndPoint={{ x: fixture.width, y: fixture.height }} fillLinearGradientColorStops={[0, '#bd936b', 0.18, '#8e6240', 0.75, '#765036', 1, '#503723']} stroke="#563a26" strokeWidth={2.5} />
            <Rect x={4} y={4} width={fixture.width - 8} height={fixture.height - 8} cornerRadius={7} fillLinearGradientStartPoint={{ x: 0, y: 2 }} fillLinearGradientEndPoint={{ x: 0, y: fixture.height - 5 }} fillLinearGradientColorStops={[0, '#fffdf8', 0.22, '#f5f1e9', 0.78, '#eee8dd', 1, '#d9cbb8']} stroke="#d8c4a9" strokeWidth={1} />
            <Line points={[12, 9, fixture.width - 12, 9]} stroke="#ffffff" strokeWidth={1.2} opacity={0.9} />
            <Line points={[14, fixture.height - 8, fixture.width - 14, fixture.height - 8]} stroke="#c9b89f" strokeWidth={0.8} opacity={0.72} />
            {Array.from({ length: Math.max(2, Math.floor(fixture.width / 54)) }, (_, index) => {
              const x = 22 + index * 48;
              return <Line key={`grain-${index}`} points={[x, 13, Math.min(x + 24, fixture.width - 14), 13]} stroke="#bca78b" strokeWidth={0.55} opacity={0.16} />;
            })}
            {[[9, 9], [fixture.width - 9, 9], [9, fixture.height - 9], [fixture.width - 9, fixture.height - 9]].map(([x, y], index) => (
              <Ellipse key={`fastener-${index}`} x={x} y={y} radiusX={1.1} radiusY={1.1} fill="#b3936d" stroke="#806144" strokeWidth={0.45} />
            ))}

            {Array.from({ length: fixture.computers }, (_, index) => (
              <Computer key={`computer-${index}`} x={fixture.width * ((index + 1) / (fixture.computers + 1)) - (fixture.computers > 1 ? 8 : 0)} y={fixture.height * 0.39} />
            ))}
            {workstation ? (
              <>
                <Ellipse x={28} y={20} radiusX={6} radiusY={5} fill="#4f7751" stroke="#2e4b33" strokeWidth={1} />
                <Ellipse x={28} y={18} radiusX={3} radiusY={6} fill="#6f955b" />
                <Ellipse x={23} y={21} radiusX={3} radiusY={5} fill="#72925d" rotation={-30} />
                <Ellipse x={33} y={21} radiusX={3} radiusY={5} fill="#3d6948" rotation={30} />
                <Rect x={20} y={25} width={16} height={7} cornerRadius={2} fillLinearGradientStartPoint={{ x: 0, y: 25 }} fillLinearGradientEndPoint={{ x: 0, y: 32 }} fillLinearGradientColorStops={[0, '#b98862', 1, '#78513a']} stroke="#60432e" strokeWidth={0.7} />
                <Rect x={fixture.width - 48} y={fixture.height - 27} width={24} height={15} cornerRadius={2} fill="#e9e1d4" stroke="#b9aa94" strokeWidth={1} />
                <Line points={[fixture.width - 46, fixture.height - 20, fixture.width - 36, fixture.height - 26, fixture.width - 26, fixture.height - 20]} stroke="#b6a489" strokeWidth={0.9} />
                <Line points={[fixture.width - 36, fixture.height - 26, fixture.width - 36, fixture.height - 13]} stroke="#c7b99f" strokeWidth={0.65} />
              </>
            ) : null}
            <Text x={8} y={fixture.height - 16} width={fixture.width - 16} height={11} text={fixture.title} align="center" fontSize={9} fontStyle="bold" fill={workstation ? '#e8e4dc' : '#5a5146'} />
          </Group>
        );
      })}
    </Layer>
  );
}
