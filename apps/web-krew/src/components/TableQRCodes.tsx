import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Plus, Minus, Download, QrCode as QrIcon } from './icons';

/**
 * Per-table QR generator. Each code deep-links into the OG customer app
 * (ogkitchen://table?restaurant_id=…&table=…) so a diner scans at the table
 * and lands directly in the Instant Table ordering flow with the table filled.
 * "Print all" opens a clean print sheet (see @media print in index.css).
 */
const DEEP_LINK_SCHEME = 'ogkitchen';

function tableLink(restaurantId: string, table: number): string {
  return `${DEEP_LINK_SCHEME}://table?restaurant_id=${encodeURIComponent(restaurantId)}&table=${table}`;
}

function TableQR({ restaurantId, table }: { restaurantId: string; table: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!canvasRef.current) return;
    QRCode.toCanvas(canvasRef.current, tableLink(restaurantId, table), {
      width: 180,
      margin: 1,
      color: { dark: '#000000', light: '#FFFFFF' },
      errorCorrectionLevel: 'M',
    }).catch(() => {});
  }, [restaurantId, table]);
  return <canvas ref={canvasRef} className="w-full h-auto rounded-lg bg-white" />;
}

export default function TableQRCodes({ restaurantId, restaurantName }: { restaurantId: string; restaurantName: string }) {
  const [count, setCount] = useState(8);

  const clamped = Math.max(1, Math.min(50, count || 1));
  const tables = Array.from({ length: clamped }, (_, i) => i + 1);

  return (
    <section className="card overflow-hidden">
      <div className="px-5 py-3.5 border-b border-border flex items-center gap-2 no-print">
        <QrIcon size={16} className="text-info" />
        <h3 className="text-xs font-bold uppercase tracking-wider text-sub flex-1">Table QR codes</h3>
        <button onClick={() => window.print()} className="btn-secondary btn-sm">
          <Download size={14} />
          Print all
        </button>
      </div>

      <div className="px-5 py-4 flex items-center gap-3 no-print">
        <span className="text-sm text-sub">Tables</span>
        <button
          onClick={() => setCount(c => Math.max(1, c - 1))}
          className="btn-ghost btn-sm w-9 h-9 p-0 justify-center"
          aria-label="One fewer table"
        >
          <Minus size={14} />
        </button>
        <input
          type="number"
          min={1}
          max={50}
          value={count}
          onChange={e => setCount(Number(e.target.value))}
          className="input w-20 text-center tabular-nums"
        />
        <button
          onClick={() => setCount(c => Math.min(50, c + 1))}
          className="btn-ghost btn-sm w-9 h-9 p-0 justify-center"
          aria-label="One more table"
        >
          <Plus size={14} />
        </button>
        <span className="text-xs text-muted ml-auto">Scan to order at the table</span>
      </div>

      {/* QR grid — also the print target */}
      <div id="table-qr-print" className="px-5 pb-5 grid grid-cols-2 sm:grid-cols-3 gap-4">
        {tables.map(t => (
          <div key={t} className="qr-cell bg-surface border border-border rounded-xl p-3 flex flex-col items-center gap-2">
            <p className="qr-restaurant text-xs font-bold text-text text-center truncate w-full">{restaurantName}</p>
            <TableQR restaurantId={restaurantId} table={t} />
            <p className="qr-table text-sm font-black text-text">Table {t}</p>
            <p className="qr-hint text-[10px] text-muted text-center">Scan to order</p>
          </div>
        ))}
      </div>
    </section>
  );
}
