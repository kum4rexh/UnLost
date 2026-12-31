import { memo } from "react";
import qrcode from "qrcode-generator";

/** Scannable QR code as a single SVG path, with the quiet zone scanners need. */
export const QrCode = memo(function QrCode({ value }: { value: string }) {
  const qr = qrcode(0, "M");
  qr.addData(value);
  qr.make();
  const n = qr.getModuleCount();
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return (
    <svg className="qr" viewBox={`-4 -4 ${n + 8} ${n + 8}`} shapeRendering="crispEdges" role="img" aria-label="QR code">
      <path d={`M-4-4h${n + 8}v${n + 8}h-${n + 8}z`} fill="#fff" />
      <path d={d} fill="#061014" />
    </svg>
  );
});
