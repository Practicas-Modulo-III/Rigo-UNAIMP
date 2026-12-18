import { useEffect, useState } from 'react';
import { Image as KonvaImage, Layer } from 'react-konva';

interface FloorLayerProps {
  width?: number;
  height?: number;
}

/** Croquis fotorrealista usado en la vista de consulta. */
export function FloorLayer({ width = 960, height = 804 }: FloorLayerProps) {
  const [image, setImage] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    const floorImage = new window.Image();
    floorImage.onload = () => setImage(floorImage);
    floorImage.src = '/croquis-mvp.png';
    return () => {
      floorImage.onload = null;
    };
  }, []);

  return (
    <Layer listening={false}>
      <KonvaImage image={image ?? undefined} x={0} y={0} width={width} height={height} />
    </Layer>
  );
}
