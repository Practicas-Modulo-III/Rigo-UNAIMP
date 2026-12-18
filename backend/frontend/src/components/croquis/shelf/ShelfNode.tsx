import { Group, Line, Rect, Text } from 'react-konva';
import type { ShelfNode as ShelfNodeData } from '@/types';

export const SHELF_COLORS: Record<number, string> = {
  1: '#0891b2',
  2: '#d97706',
  3: '#9333ea',
};

interface ShelfNodeProps {
  shelf: ShelfNodeData;
  isHighlighted?: boolean;
  isSelected?: boolean;
  schematic?: boolean;
  draggable?: boolean;
  onSelect?: (id: string) => void;
  onSelectShelf?: (pasillo: number, estante: string, category: string) => void;
  onDragEnd?: (id: string, x: number, y: number) => void;
}

const BOOK_COLORS = ['#9f3e32', '#d19b42', '#355d62', '#6c5080', '#496547', '#bd704c', '#334b70'];

export function ShelfNode({
  shelf,
  isHighlighted = false,
  isSelected = false,
  schematic = false,
  draggable = false,
  onSelect,
  onSelectShelf,
  onDragEnd,
}: ShelfNodeProps) {
  const accent = shelf.metadata?.color ?? SHELF_COLORS[shelf.pasillo] ?? '#64748b';
  const active = isHighlighted || isSelected;
  const shelfRows = Math.max(2, Math.floor(shelf.height / 34));
  const booksPerRow = Math.max(4, Math.floor((shelf.width - 12) / 8));
  const handleClick = () => {
    onSelect?.(shelf.id);
    onSelectShelf?.(shelf.pasillo, shelf.estante, shelf.category);
  };

  return (
    <Group
      x={shelf.x + shelf.width / 2}
      y={shelf.y + shelf.height / 2}
      offsetX={shelf.width / 2}
      offsetY={shelf.height / 2}
      rotation={shelf.rotation ?? 0}
      draggable={draggable}
      onClick={handleClick}
      onTap={handleClick}
      onDragEnd={(event) => onDragEnd?.(shelf.id, Math.round(event.target.x() - shelf.width / 2), Math.round(event.target.y() - shelf.height / 2))}
      cursor={draggable ? 'move' : 'pointer'}
    >
      {/* Hit area for the entire shelf; the bookshelf artwork below stays grouped with it. */}
      <Rect width={shelf.width} height={shelf.height} fill="#ffffff" opacity={0.001} />

      {schematic ? (
        <>
          <Rect width={shelf.width} height={shelf.height} fillLinearGradientStartPoint={{ x: 0, y: 0 }} fillLinearGradientEndPoint={{ x: shelf.width, y: shelf.height }} fillLinearGradientColorStops={[0, '#a66a3e', 0.48, '#68442f', 1, '#432d21']} stroke="#3f2b20" strokeWidth={2} shadowColor="#33251d" shadowBlur={5} shadowOffset={{ x: 2, y: 3 }} shadowOpacity={0.32} listening={false} />
          <Rect x={4} y={4} width={shelf.width - 8} height={shelf.height - 8} fillLinearGradientStartPoint={{ x: 0, y: 0 }} fillLinearGradientEndPoint={{ x: 0, y: shelf.height }} fillLinearGradientColorStops={[0, '#4b3323', 0.12, '#805638', 0.5, '#a8794e', 0.88, '#805638', 1, '#4b3323']} stroke="#e0bd91" strokeWidth={1} listening={false} />
          <Rect x={7} y={7} width={shelf.width - 14} height={shelf.height - 14} fill="#523925" opacity={0.36} listening={false} />
          {Array.from({ length: shelfRows }, (_, row) => {
            const rowHeight = (shelf.height - 12) / shelfRows;
            const y = 6 + row * rowHeight;
            return (
              <Group key={`row-${row}`} listening={false}>
                {Array.from({ length: booksPerRow }, (_, book) => {
                  const cellWidth = (shelf.width - 18) / booksPerRow;
                  const proportion = 0.68 + ((book * 13 + row * 7) % 5) * 0.055;
                  const bookWidth = Math.max(2.2, cellWidth * proportion);
                  const bookHeight = rowHeight * (0.57 + ((book * 7 + row * 3) % 5) * 0.075);
                  const bookX = 9 + book * cellWidth + (cellWidth - bookWidth) / 2;
                  const bookY = y + rowHeight - bookHeight - 3;
                  const color = BOOK_COLORS[(book + row * 2) % BOOK_COLORS.length];
                  return (
                    <Group key={`book-${book}`}>
                      <Rect x={bookX + 0.7} y={bookY + 1} width={bookWidth} height={Math.max(6, bookHeight)} fill="#211b17" opacity={0.25} cornerRadius={1} />
                      <Rect x={bookX} y={bookY} width={bookWidth} height={Math.max(6, bookHeight)} fillLinearGradientStartPoint={{ x: 0, y: 0 }} fillLinearGradientEndPoint={{ x: bookWidth, y: 0 }} fillLinearGradientColorStops={[0, '#30251f', 0.14, color, 0.72, color, 0.9, color, 1, '#35261e']} stroke="#60452f" strokeWidth={0.45} cornerRadius={1} />
                      <Line points={[bookX + Math.min(1.5, bookWidth / 4), bookY + 3, bookX + Math.min(1.5, bookWidth / 4), bookY + Math.max(4, bookHeight - 4)]} stroke="#f6e3bf" strokeWidth={0.65} opacity={0.62} />
                      {bookWidth > 8 ? <Line points={[bookX + 3, bookY + bookHeight - 5, bookX + bookWidth - 2, bookY + bookHeight - 5]} stroke="#e7c889" strokeWidth={0.7} opacity={0.78} /> : null}
                      {bookHeight > 24 && bookWidth > 7 ? <Line points={[bookX + 3, bookY + 7, bookX + bookWidth - 2, bookY + 7]} stroke="#f0d8aa" strokeWidth={0.55} opacity={0.55} /> : null}
                    </Group>
                  );
                })}
                <Rect x={4} y={y + rowHeight - 3} width={shelf.width - 8} height={5} fillLinearGradientStartPoint={{ x: 0, y: 0 }} fillLinearGradientEndPoint={{ x: 0, y: 5 }} fillLinearGradientColorStops={[0, '#d1a875', 0.28, '#a4774d', 1, '#593a27']} stroke="#60432c" strokeWidth={0.45} shadowColor="#39271b" shadowBlur={2} shadowOpacity={0.35} />
              </Group>
            );
          })}
          <Rect x={2} y={1} width={4} height={shelf.height - 2} fillLinearGradientStartPoint={{ x: 0, y: 0 }} fillLinearGradientEndPoint={{ x: 4, y: 0 }} fillLinearGradientColorStops={[0, '#503622', 0.55, '#bc8a58', 1, '#704a2d']} listening={false} />
          <Rect x={shelf.width - 6} y={1} width={4} height={shelf.height - 2} fillLinearGradientStartPoint={{ x: 0, y: 0 }} fillLinearGradientEndPoint={{ x: 4, y: 0 }} fillLinearGradientColorStops={[0, '#704a2d', 0.45, '#bc8a58', 1, '#503622']} listening={false} />
          <Line points={[6, 2, shelf.width - 6, 2]} stroke="#e4c49c" strokeWidth={1} opacity={0.85} listening={false} />
          <Rect x={3} y={3} width={shelf.width - 6} height={Math.min(15, shelf.height - 6)} fill="#f2e8d8" cornerRadius={2} listening={false} />
          <Text x={5} y={4} width={shelf.width - 10} height={12} text={shelf.code} align="center" fontSize={Math.min(9, Math.max(6, shelf.width / 9))} fontStyle="bold" fill="#433126" listening={false} />
          {active ? <Rect width={shelf.width} height={shelf.height} fill={isHighlighted ? '#e11d48' : '#0284c7'} opacity={0.12} stroke={isHighlighted ? '#be123c' : '#0369a1'} strokeWidth={4} listening={false} /> : null}
          {draggable && !active ? <Rect x={0.5} y={0.5} width={shelf.width - 1} height={shelf.height - 1} fill="transparent" stroke={accent} strokeWidth={1} opacity={0.72} listening={false} /> : null}
        </>
      ) : (
        <>
          {draggable && !active ? <Rect width={shelf.width} height={shelf.height} fill="transparent" stroke={accent} strokeWidth={2} dash={[7, 5]} opacity={0.7} listening={false} /> : null}
          {active ? (
            <>
              <Rect width={shelf.width} height={shelf.height} fill={isHighlighted ? '#e11d48' : '#0284c7'} opacity={0.28} stroke={isHighlighted ? '#be123c' : '#0369a1'} strokeWidth={4} shadowColor="#0f172a" shadowBlur={12} shadowOpacity={0.25} />
              <Rect x={Math.max(3, (shelf.width - 210) / 2)} y={Math.max(3, (shelf.height - 34) / 2)} width={Math.min(210, shelf.width - 6)} height={34} fill="#ffffff" opacity={0.96} cornerRadius={8} shadowColor="#0f172a" shadowBlur={8} shadowOpacity={0.22} />
              <Text x={Math.max(5, (shelf.width - 200) / 2)} y={Math.max(7, (shelf.height - 34) / 2)} width={Math.min(200, shelf.width - 10)} height={26} text={`${shelf.code} · ${shelf.name}`} align="center" verticalAlign="middle" ellipsis fontSize={12} fontStyle="bold" fill="#172033" />
            </>
          ) : null}
        </>
      )}
    </Group>
  );
}
