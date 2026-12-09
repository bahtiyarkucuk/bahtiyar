import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  CreditCard,
  FileSpreadsheet,
  Loader2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Account, CurrencyCode, Transaction, TransactionType } from '../types/finance';
import { formatCurrency } from '../utils/finance';
import { generateSafeId } from '../utils/security';

interface StatementDraftItem {
  id: string;
  selected: boolean;
  date: string;
  title: string;
  amount: string;
  type: TransactionType;
  category: string;
  notes: string;
}

interface CardStatementModalProps {
  isOpen: boolean;
  cardAccounts: Account[];
  expenseCategories: string[];
  incomeCategories: string[];
  ownerId: string;
  profileId: string;
  defaultMonth: string;
  currency: CurrencyCode;
  onClose: () => void;
  onImportTransactions: (txs: Transaction[]) => Promise<void> | void;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Dosya okunamadı.'));
      }
    };
    reader.onerror = () => reject(new Error('Dosya okuma hatası oluştu.'));
    reader.readAsDataURL(file);
  });
}

function inferMimeType(file: File): string {
  const raw = (file.type || '').toLowerCase();
  if (raw) return raw;
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith('.pdf')) return 'application/pdf';
  if (lowerName.endsWith('.csv')) return 'text/csv';
  if (lowerName.endsWith('.txt')) return 'text/plain';
  if (lowerName.endsWith('.png')) return 'image/png';
  if (lowerName.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

export function CardStatementModal({
  isOpen,
  cardAccounts,
  expenseCategories,
  incomeCategories,
  ownerId,
  profileId,
  defaultMonth,
  currency,
  onClose,
  onImportTransactions,
}: CardStatementModalProps) {
  const [selectedCardId, setSelectedCardId] = useState<string>(cardAccounts[0]?.id ?? '');
  const [fileName, setFileName] = useState<string>('');
  const [statementLabel, setStatementLabel] = useState<string>('');
  const [items, setItems] = useState<StatementDraftItem[]>([]);
  const [extracting, setExtracting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const activeCardId = cardAccounts.some((c) => c.id === selectedCardId)
    ? selectedCardId
    : cardAccounts[0]?.id ?? '';

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setFileName(file.name);
    setItems([]);
    setStatementLabel('');

    if (file.size > 10 * 1024 * 1024) {
      setError('Dosya boyutu 10 MB sınırını aşıyor.');
      return;
    }

    const mimeType = inferMimeType(file);
    const isText =
      mimeType === 'text/csv' ||
      mimeType === 'text/plain' ||
      mimeType === 'application/csv' ||
      mimeType === 'application/vnd.ms-excel' ||
      file.name.toLowerCase().endsWith('.csv') ||
      file.name.toLowerCase().endsWith('.txt');

    setExtracting(true);
    try {
      const payload = isText
        ? {
            mimeType: file.name.toLowerCase().endsWith('.csv') ? 'text/csv' : 'text/plain',
            textContent: await file.text(),
          }
        : {
            mimeType,
            base64Data: await readFileAsBase64(file),
          };

      const res = await fetch('/api/ocr/statement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as {
        error?: string;
        statementLabel?: string;
        items?: Array<{
          date: string;
          title: string;
          amount: number;
          type: TransactionType;
          category: string;
          notes: string;
        }>;
      };

      if (!res.ok) {
        setError(data.error || 'Ekstre okunurken hata oluştu.');
        return;
      }

      const extracted = Array.isArray(data.items) ? data.items : [];
      if (extracted.length === 0) {
        setError('Ekstre dosyasında işlem satırı tespit edilemedi. Lütfen daha net bir PDF, görsel veya CSV dosyası deneyin.');
        return;
      }

      setStatementLabel(data.statementLabel || file.name);
      setItems(
        extracted.map((item) => ({
          id: generateSafeId('stmt'),
          selected: true,
          date: item.date || `${defaultMonth}-01`,
          title: item.title || item.category,
          amount: String(item.amount),
          type: item.type === 'income' ? 'income' : 'expense',
          category: item.category,
          notes: item.notes || '',
        })),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ekstre sunucusuna bağlanılamadı.');
    } finally {
      setExtracting(false);
    }
  };

  const updateRow = (id: string, patch: Partial<StatementDraftItem>) => {
    setItems((prev) => prev.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  const removeRow = (id: string) => {
    setItems((prev) => prev.filter((row) => row.id !== id));
  };

  const selectedRows = items.filter((row) => row.selected);
  const allSelected = items.length > 0 && selectedRows.length === items.length;

  const totalSpend = selectedRows.reduce((s, row) => {
    const val = Number(row.amount.replace(',', '.')) || 0;
    return row.type === 'expense' ? s + val : s;
  }, 0);

  const totalRefundOrPay = selectedRows.reduce((s, row) => {
    const val = Number(row.amount.replace(',', '.')) || 0;
    return row.type === 'income' ? s + val : s;
  }, 0);

  const handleImport = async () => {
    if (!activeCardId) {
      setError('Lütfen işlemlerin ekleneceği bir kredi kartı hesabı seçin.');
      return;
    }

    const toImport: Transaction[] = [];
    for (const row of selectedRows) {
      const amt = Number(row.amount.replace(',', '.'));
      if (!Number.isFinite(amt) || amt <= 0) continue;
      toImport.push({
        id: generateSafeId('tx'),
        ownerId,
        profileId,
        type: row.type,
        amount: Math.round(amt * 100) / 100,
        category: row.category || (row.type === 'income' ? 'Kart Ödemesi' : 'Diğer Gider'),
        title: row.title.trim().slice(0, 120) || 'Kart Harcaması',
        notes: row.notes.trim().slice(0, 400),
        date: /^\d{4}-\d{2}-\d{2}$/.test(row.date) ? row.date : `${defaultMonth}-01`,
        accountId: activeCardId,
        isRecurring: false,
        billStatus: 'none',
        hasReceipt: false,
        receiptId: '',
        receiptName: '',
        source: 'ocr',
      });
    }

    if (toImport.length === 0) {
      setError('Aktarılacak geçerli tutarlı en az bir işlem seçin.');
      return;
    }

    setImporting(true);
    setError(null);
    try {
      await onImportTransactions(toImport);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'İşlemler kaydedilemedi.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Kredi Kartı Ekstresi Yükle"
    >
      <div className="w-full sm:max-w-4xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl max-h-[92vh] flex flex-col shadow-lg">
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3" />

        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
              <CreditCard className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
                Kredi Kartı Ekstresi Yükle & Aktar
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                PDF, ekran görüntüsü veya CSV ekstresindeki harcamaları otomatik çıkarın
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Ekstre penceresini kapat"
            className="min-h-[40px] min-w-[40px] rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4">
          {/* Hedef Kart ve Dosya Seçimi */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-5">
              <label
                htmlFor="stmt-card-select"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Hedef Kredi Kartı
              </label>
              <select
                id="stmt-card-select"
                value={activeCardId}
                onChange={(e) => setSelectedCardId(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                {cardAccounts.length === 0 ? (
                  <option value="">Kredi kartı hesabı bulunamadı</option>
                ) : (
                  cardAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="sm:col-span-7">
              <label className="min-h-[44px] px-4 py-2.5 rounded-xl border-2 border-dashed border-rose-300 dark:border-rose-800 bg-rose-50/60 dark:bg-rose-950/20 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer flex items-center justify-center gap-2 text-xs sm:text-sm font-bold text-rose-800 dark:text-rose-300 transition-colors">
                {extracting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>Ekstre Çözümleniyor...</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4 shrink-0" />
                    <span>
                      {fileName ? `Dosya: ${fileName}` : 'Ekstre Seç (PDF, Görsel veya CSV)'}
                    </span>
                  </>
                )}
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.csv,.txt,application/pdf,image/jpeg,image/png,image/webp,text/csv,text/plain"
                  onChange={handleFileUpload}
                  disabled={extracting}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 flex items-start gap-2.5 text-xs font-medium text-rose-800 dark:text-rose-200"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {!extracting && items.length === 0 && !error && (
            <div className="py-10 px-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-center space-y-2">
              <FileSpreadsheet className="w-8 h-8 text-rose-500 mx-auto" />
              <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
                Ekstre Dosyanızı Yükleyin
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Bankanızdan indirdiğiniz kredi kartı ekstresi PDF&apos;ini, ekran görüntüsünü veya CSV dosyasını seçtiğinizde tüm harcamalar incelenmek üzere burada listelenir.
              </p>
            </div>
          )}

          {items.length > 0 && (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap">
                <div className="space-y-0.5">
                  <p className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                    {statementLabel || 'Çıkarılan Ekstre Hareketleri'}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Seçili: <span className="font-bold">{selectedRows.length}</span> / {items.length} işlem · Harcama:{' '}
                    <span className="font-mono font-bold text-rose-700 dark:text-rose-400">
                      {formatCurrency(totalSpend, currency)}
                    </span>
                    {totalRefundOrPay > 0 && (
                      <>
                        {' '}
                        · Ödeme/İade:{' '}
                        <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                          {formatCurrency(totalRefundOrPay, currency)}
                        </span>
                      </>
                    )}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setItems((prev) => prev.map((r) => ({ ...r, selected: !allSelected })))
                  }
                  className="min-h-[34px] px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200"
                >
                  {allSelected ? 'Seçimi Kaldır' : 'Tümünü Seç'}
                </button>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                {items.map((row) => {
                  const catList = row.type === 'income' ? incomeCategories : expenseCategories;
                  return (
                    <div
                      key={row.id}
                      className={`p-3 grid grid-cols-1 md:grid-cols-12 gap-2 items-center ${
                        row.selected
                          ? 'bg-white dark:bg-slate-900'
                          : 'bg-slate-50/70 dark:bg-slate-950/70 opacity-60'
                      }`}
                    >
                      <div className="md:col-span-1 flex items-center justify-between md:justify-center">
                        <input
                          type="checkbox"
                          checked={row.selected}
                          onChange={(e) => updateRow(row.id, { selected: e.target.checked })}
                          aria-label={`${row.title} satırını seç`}
                          className="w-4 h-4 accent-rose-600 rounded"
                        />
                        <button
                          type="button"
                          onClick={() => removeRow(row.id)}
                          aria-label="Satırı kaldır"
                          className="md:hidden text-slate-400 hover:text-rose-600 p-1"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="md:col-span-2">
                        <input
                          type="date"
                          value={row.date}
                          onChange={(e) => updateRow(row.id, { date: e.target.value })}
                          aria-label="İşlem tarihi"
                          className="w-full min-h-[36px] px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-mono"
                        />
                      </div>

                      <div className="md:col-span-3">
                        <input
                          type="text"
                          value={row.title}
                          onChange={(e) => updateRow(row.id, { title: e.target.value })}
                          aria-label="İşyeri / başlık"
                          className="w-full min-h-[36px] px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                        />
                      </div>

                      <div className="md:col-span-2">
                        <select
                          value={row.type}
                          onChange={(e) => {
                            const nextType = e.target.value === 'income' ? 'income' : 'expense';
                            const nextDefaultCat =
                              nextType === 'income' ? 'Kart Ödemesi' : 'Diğer Gider';
                            updateRow(row.id, { type: nextType, category: nextDefaultCat });
                          }}
                          aria-label="İşlem türü"
                          className="w-full min-h-[36px] px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-bold"
                        >
                          <option value="expense">Harcama</option>
                          <option value="income">Ödeme / İade</option>
                        </select>
                      </div>

                      <div className="md:col-span-2">
                        <select
                          value={row.category}
                          onChange={(e) => updateRow(row.id, { category: e.target.value })}
                          aria-label="Kategori"
                          className="w-full min-h-[36px] px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs"
                        >
                          {catList.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="md:col-span-2 flex items-center gap-1.5">
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={row.amount}
                          onChange={(e) => updateRow(row.id, { amount: e.target.value })}
                          aria-label="Tutar"
                          className="w-full min-h-[36px] px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-mono font-bold text-right"
                        />
                        <button
                          type="button"
                          onClick={() => removeRow(row.id)}
                          aria-label={`${row.title} satırını sil`}
                          className="hidden md:flex min-h-[34px] min-w-[34px] rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 items-center justify-center shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200"
          >
            İptal
          </button>
          <button
            type="button"
            disabled={importing || extracting || selectedRows.length === 0 || !activeCardId}
            onClick={handleImport}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
          >
            <Check className="w-4 h-4" />
            <span>
              {importing
                ? 'Aktarılıyor...'
                : `Seçili İşlemleri Sisteme Ekle (${selectedRows.length})`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
