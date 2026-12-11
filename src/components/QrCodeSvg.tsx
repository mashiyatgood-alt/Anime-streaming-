import React, { useMemo } from 'react';
import QRCode from 'qrcode';

interface QrCodeSvgProps {
  value: string;
  size?: number;
  className?: string;
  label?: string;
}

export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({
  value,
  size = 160,
  className = '',
  label = 'Scan QR code',
}) => {
  const matrix = useMemo(() => {
    try {
      const qr = QRCode.create(value || 'https://soraka.tv', {
        errorCorrectionLevel: 'M',
      });
      const count = qr.modules.size;
      const rects: Array<{ x: number; y: number }> = [];
      for (let y = 0; y < count; y += 1) {
        for (let x = 0; x < count; x += 1) {
          if (qr.modules.get(y, x)) {
            rects.push({ x, y });
          }
        }
      }
      return { count, rects };
    } catch {
      return { count: 21, rects: [] };
    }
  }, [value]);

  const quietZone = 2;
  const viewBoxSize = matrix.count + quietZone * 2;

  return (
    <div
      className={`inline-flex items-center justify-center rounded-2xl bg-white p-2.5 shadow-[0_0_28px_rgba(168,85,247,0.28)] ring-2 ring-purple-500/40 ${className}`}
      aria-label={label}
      role="img"
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`}
        shapeRendering="crispEdges"
        className="block"
      >
        <rect
          x={0}
          y={0}
          width={viewBoxSize}
          height={viewBoxSize}
          fill="#ffffff"
        />
        {matrix.rects.map((cell) => (
          <rect
            key={`${cell.x}-${cell.y}`}
            x={cell.x + quietZone}
            y={cell.y + quietZone}
            width={1}
            height={1}
            fill="#0e0b16"
          />
        ))}
      </svg>
    </div>
  );
};
