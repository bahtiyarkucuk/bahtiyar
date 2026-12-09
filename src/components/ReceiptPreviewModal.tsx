import { Download, X } from 'lucide-react';
import type { ReceiptAttachment } from '../types/finance';

interface ReceiptPreviewModalProps {
  receipt: ReceiptAttachment | null;
  loading?: boolean;
  onClose: () => void;
}

export function ReceiptPreviewModal({ receipt, loading, onClose }: ReceiptPreviewModalProps) {
  if (!receipt && !loading) return null;

  const handleDownload = () => {
    if (!receipt) return;
    const link = document.createElement('a');
    link.href = receipt.dataUrl;
    link.download = receipt.fileName || 'dekont.jpg';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Dekont Önizleme"
    >
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-lg">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
              {receipt ? receipt.fileName : 'Dekont Yükleniyor'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Ödeme Belgesi / Dekont</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {receipt && (
              <button
                type="button"
                onClick={handleDownload}
                aria-label="Dekontu indir"
                className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                <span>İndir</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Önizlemeyi kapat"
              className="min-h-[40px] min-w-[40px] rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-4 bg-slate-50 dark:bg-slate-950 flex items-center justify-center min-h-[280px] max-h-[70vh] overflow-auto">
          {loading ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">Dekont getiriliyor...</p>
          ) : receipt ? (
            <img
              src={receipt.dataUrl}
              alt={receipt.fileName}
              referrerPolicy="no-referrer"
              className="max-w-full max-h-[60vh] rounded-xl object-contain border border-slate-200 dark:border-slate-800"
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
