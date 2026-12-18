export interface RoomFixture {
  id: string;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  seats: number;
  computers: number;
}

export type RoomFixtureInput = Omit<RoomFixture, 'id'>;

/** Mobiliario de referencia compartido por los planos 2D y 3D (coordenadas del lienzo 960x804). */
export const ROOM_FIXTURES: RoomFixture[] = [
  { id: 'puesto-consulta', title: 'Puesto de consulta', x: 300, y: 158, width: 220, height: 78, seats: 2, computers: 1 },
  { id: 'mesa-consulta', title: 'Mesa de consulta', x: 282, y: 302, width: 220, height: 104, seats: 6, computers: 1 },
  { id: 'mesa-grupal', title: 'Mesa de trabajo', x: 220, y: 486, width: 340, height: 124, seats: 8, computers: 2 },
];
