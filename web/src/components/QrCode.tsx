import { useMemo } from 'react';
import { encode } from 'uqr';

/** QR code drawn on this device: the text goes to no outside service. */
export function QrCode({ text, label, className = '' }: { text: string; label: string; className?: string }) {
  const { size, path } = useMemo(() => {
    const qr = encode(text, { ecc: 'M', border: 3 });
    return { size: qr.size, path: qr.data.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x} ${y}h1v1h-1z`] : []))).join('') };
  }, [text]);
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges" className={`rounded-xl bg-white ${className}`}>
      <path d={path} fill="#000" />
    </svg>
  );
}
