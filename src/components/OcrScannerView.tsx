import React, { useState } from 'react';
import { Camera, Check, FileText, FolderPlus, Loader2, ScanLine, Upload } from 'lucide-react';
import type {
  Account,
  ReceiptAttachment,
  Transaction,
  TransactionType,
} from '../types/finance';
import {
  isCategoryInList,
  normalizeCategoryName,
  validateTransactionInput,
} from '../utils/finance';
import { compressReceiptImage, generateSafeId } from '../utils/security';

interface OcrScannerViewProps {
  accounts: Account[];
  expenseCategories: string[];
  incomeCategories: string[];
  ownerId: string;
  profileId: string;
  profileName?: string;
  onAddCustomCategory: (type: TransactionType, categoryName: string) => void;
  onSaveTransaction: (tx: Transaction, receipt: ReceiptAttachment | null) => Promise<void> | void;
  onScanComplete: () => void;
  onClose?: () => void;
}

export function OcrScannerView({
  accounts,
  expenseCategories,
  incomeCategories,
  ownerId,
  profileId,
  profileName,
  onAddCustomCategory,
  onSaveTransaction,
  onScanComplete,
  onClose,
}: OcrScannerViewProps) {
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [scanning, setScanning] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [confidence, setConfidence] = useState<'high' | 'medium' | 'low' | null>(null);

  const [type, setType] = useState<TransactionType>('expense');
  const [useCustomCategory, setUseCustomCategory] = useState(false);
  const [category, setCategory] = useState<string>(expenseCategories[0] ?? 'Market');
  const [customCategoryInput, setCustomCategoryInput] = useState('');
  const [amount, setAmount] = useState('');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '');
  const [notes, setNotes] = useState('');
  const [pendingCategoryPrompt, setPendingCategoryPrompt] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const categories = type === 'income' ? incomeCategories : expenseCategories;
  const activeCategoryName = useCustomCategory
    ? normalizeCategoryName(customCategoryInput)
    : normalizeCategoryName(category);

  const runOcrScan = async (dataUrl: string, mimeType: string, base64Data: string, name: string) => {
    setPreviewDataUrl(dataUrl);
    setFileName(name);
    setScanning(true);
    setOcrError(null);
    setSaveMessage(null);
    setConfidence(null);
    setPendingCategoryPrompt(null);

    try {
      const response = await fetch('/api/ocr/receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mimeType, base64Data }),
      });

      const data = (await response.json()) as {
        error?: string;
        title?: string;
        amount?: number;
        date?: string;
        type?: TransactionType;
        category?: string;
        notes?: string;
        confidence?: 'high' | 'medium' | 'low';
      };

      if (!response.ok) {
        throw new Error(data.error || 'Fatura tarama servisinden yanıt alınamadı.');
      }

      const detectedType: TransactionType = data.type === 'income' ? 'income' : 'expense';
      const targetList = detectedType === 'income' ? incomeCategories : expenseCategories;
      const detectedCat = data.category || (detectedType === 'income' ? 'Diğer Gelir' : 'Diğer Gider');

      setType(detectedType);
      if (isCategoryInList(detectedCat, targetList)) {
        setUseCustomCategory(false);
        setCategory(detectedCat);
      } else {
        setUseCustomCategory(true);
        setCustomCategoryInput(detectedCat);
      }
      setTitle(data.title || '');
      setAmount(data.amount && data.amount > 0 ? String(data.amount) : '');
      setDate(data.date || new Date().toISOString().slice(0, 10));
      setNotes(data.notes || '');
      setConfidence(data.confidence || 'medium');
    } catch (err) {
      setOcrError(
        err instanceof Error
          ? err.message
          : 'OCR okuma başarısız oldu. Bilgileri sağdaki formdan elle tamamlayabilirsiniz.',
      );
    } finally {
      setScanning(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setOcrError(null);
    try {
      const compressed = await compressReceiptImage(file, 1024, 0.78);
      await runOcrScan(compressed.dataUrl, compressed.mimeType, compressed.base64Data, file.name);
    } catch (err) {
      setOcrError(err instanceof Error ? err.message : 'Görsel yüklenemedi.');
    }
  };

  const handleGenerateSampleAndScan = async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 520;
    canvas.height = 680;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, 520, 680);

    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('MİGROS TİCARET A.Ş.', 80, 64);
    ctx.font = '16px monospace';
    ctx.fillText('Kadıköy Şubesi · Vergi No: 6220529513', 68, 98);
    ctx.fillText(`Tarih: ${new Date().toLocaleDateString('tr-TR')}  Saat: 14:32`, 68, 130);
    ctx.fillText('------------------------------------------', 48, 164);
    ctx.fillText('1. Tam Yağlı Süt 1L x2          89.90 TL', 48, 206);
    ctx.fillText('2. Zeytinyağı Sızma 1L         345.00 TL', 48, 246);
    ctx.fillText('3. Taze Sebze & Meyve          214.60 TL', 48, 286);
    ctx.fillText('4. Kahve Çekirdek 250g         198.00 TL', 48, 326);
    ctx.fillText('------------------------------------------', 48, 366);
    ctx.font = 'bold 24px monospace';
    ctx.fillText('TOPLAM KDV DAHİL:    847.50 TL', 48, 420);
    ctx.font = '16px monospace';
    ctx.fillText('Ödeme Şekli: Banka Kartı · Fiş No: 0418', 48, 470);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    const base64Data = dataUrl.replace(/^data:image\/jpeg;base64,/, '');
    await runOcrScan(dataUrl, 'image/jpeg', base64Data, 'ornek-market-fisi.jpg');
  };

  const persistOcrTransaction = async (finalCategory: string, addCategoryToList: boolean) => {
    const parsedAmount = Number(amount.replace(',', '.'));
    const resolvedTitle = title.trim() || finalCategory;
    const validationErr = validateTransactionInput({
      title: resolvedTitle,
      amount: parsedAmount,
      category: finalCategory,
      date,
      accountId,
      notes,
    });
    if (validationErr) {
      setOcrError(validationErr);
      return;
    }

    if (addCategoryToList && !isCategoryInList(finalCategory, categories)) {
      onAddCustomCategory(type, finalCategory);
    }

    const txId = generateSafeId('tx');
    const recId = previewDataUrl ? generateSafeId('rec') : '';
    const receipt: ReceiptAttachment | null = previewDataUrl
      ? {
          id: recId,
          ownerId,
          transactionId: txId,
          fileName: (fileName || 'fatura-tarama.jpg').slice(0, 120),
          mimeType: 'image/jpeg',
          dataUrl: previewDataUrl,
        }
      : null;

    const tx: Transaction = {
      id: txId,
      ownerId,
      profileId,
      type,
      amount: Math.round(parsedAmount * 100) / 100,
      category: finalCategory,
      title: resolvedTitle,
      notes: notes.trim(),
      date,
      accountId: accountId || accounts[0]?.id || '',
      isRecurring: false,
      billStatus: 'none',
      hasReceipt: Boolean(receipt),
      receiptId: recId,
      receiptName: receipt ? receipt.fileName : '',
      source: 'ocr',
    };

    try {
      setSaving(true);
      await onSaveTransaction(tx, receipt);
      setSaveMessage('Fatura ve dekont başarıyla sisteme işlendi.');
      setTitle('');
      setAmount('');
      setNotes('');
      setPreviewDataUrl(null);
      setConfidence(null);
      setPendingCategoryPrompt(null);
      onScanComplete();
    } catch (err) {
      setOcrError(err instanceof Error ? err.message : 'Kayıt başarısız oldu.');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setOcrError(null);
    if (!activeCategoryName || activeCategoryName.length > 40) {
      setOcrError('Lütfen geçerli bir kategori seçin veya yazın.');
      return;
    }
    const parsedAmount = Number(amount.replace(',', '.'));
    const resolvedTitle = title.trim() || activeCategoryName;
    const validationErr = validateTransactionInput({
      title: resolvedTitle,
      amount: parsedAmount,
      category: activeCategoryName,
      date,
      accountId,
      notes,
    });
    if (validationErr) {
      setOcrError(validationErr);
      return;
    }

    if (!isCategoryInList(activeCategoryName, categories)) {
      setPendingCategoryPrompt(activeCategoryName);
      return;
    }

    await persistOcrTransaction(activeCategoryName, false);
  };

  return (
    <div className="space-y-5">
      {!onClose && (
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
            Akıllı Fatura & Dekont Tarama (OCR)
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {profileName ? `${profileName} · ` : ''}Faturanızı yükleyin; tutar, tarih ve kategori otomatik çıkarılsın.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Capture / Upload Zone */}
        <section className="lg:col-span-5 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              1. Fatura Görseli Seçin
            </h2>
            {scanning && (
              <span className="text-xs font-semibold text-teal-600 dark:text-teal-400 inline-flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Taranıyor...</span>
              </span>
            )}
          </div>

          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-5 flex flex-col items-center justify-center text-center min-h-[240px]">
            {previewDataUrl ? (
              <img
                src={previewDataUrl}
                alt="Taranan fatura önizlemesi"
                referrerPolicy="no-referrer"
                className="max-h-[260px] rounded-xl object-contain border border-slate-200 dark:border-slate-800"
              />
            ) : (
              <div className="space-y-2.5">
                <div className="w-12 h-12 rounded-2xl bg-teal-50 dark:bg-teal-950 text-teal-600 dark:text-teal-400 flex items-center justify-center mx-auto">
                  <ScanLine className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  Fiş, Fatura veya Dekont Yükleyin
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                  Telefon kamerasıyla doğrudan çekebilir veya galeriden seçebilirsiniz.
                </p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors">
              <Camera className="w-4 h-4" />
              <span>Kamera ile Çek</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                onChange={handleFileUpload}
                className="sr-only"
              />
            </label>

            <label className="min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors">
              <Upload className="w-4 h-4" />
              <span>Galeriden Seç</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileUpload}
                className="sr-only"
              />
            </label>
          </div>

          <button
            type="button"
            onClick={handleGenerateSampleAndScan}
            disabled={scanning}
            className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-2 transition-colors"
          >
            <FileText className="w-4 h-4" />
            <span>Örnek Market Fişi ile OCR Dene</span>
          </button>
        </section>

        {/* Right: Extracted & Editable Form (Kategori First, Tutar Second) */}
        <section className="lg:col-span-7 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              2. Okunan Bilgileri Onaylayın
            </h2>
            {confidence && (
              <span className="text-xs font-semibold text-teal-600 dark:text-teal-400">
                Okuma Güveni: {confidence === 'high' ? 'Yüksek' : confidence === 'medium' ? 'Orta' : 'Düşük'}
              </span>
            )}
          </div>

          {ocrError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-300"
            >
              {ocrError}
            </div>
          )}

          {saveMessage && (
            <div
              role="status"
              className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-center gap-2"
            >
              <Check className="w-4 h-4" />
              <span>{saveMessage}</span>
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Kategori FIRST */}
              <div className="sm:col-span-2 space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="ocr-category" className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Kategori
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingCategoryPrompt(null);
                      setUseCustomCategory((v) => !v);
                    }}
                    className="text-xs font-semibold text-teal-600 dark:text-teal-400 hover:underline"
                  >
                    {useCustomCategory ? 'Listeden Seç' : 'Liste Dışı Elle Yaz'}
                  </button>
                </div>

                {!useCustomCategory ? (
                  <select
                    id="ocr-category"
                    value={category}
                    onChange={(e) => {
                      setPendingCategoryPrompt(null);
                      if (e.target.value === '__custom__') {
                        setUseCustomCategory(true);
                        setCustomCategoryInput('');
                      } else {
                        setCategory(e.target.value);
                      }
                    }}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-slate-100"
                  >
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                    <option value="__custom__">+ Yeni / Liste Dışı Kategori Yaz...</option>
                  </select>
                ) : (
                  <input
                    id="ocr-category"
                    type="text"
                    value={customCategoryInput}
                    onChange={(e) => {
                      setPendingCategoryPrompt(null);
                      setCustomCategoryInput(e.target.value);
                    }}
                    placeholder="Yeni kategori adı yazın"
                    maxLength={40}
                    required
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-teal-500 text-sm font-semibold text-slate-900 dark:text-slate-100"
                  />
                )}
              </div>

              {/* Tutar SECOND */}
              <div>
                <label htmlFor="ocr-amount" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Toplam Tutar
                </label>
                <input
                  id="ocr-amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  required
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <label htmlFor="ocr-type" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  İşlem Türü
                </label>
                <select
                  id="ocr-type"
                  value={type}
                  onChange={(e) => {
                    const next = e.target.value === 'income' ? 'income' : 'expense';
                    setType(next);
                    const nextList = next === 'income' ? incomeCategories : expenseCategories;
                    setUseCustomCategory(false);
                    setCategory(nextList[0] ?? '');
                  }}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="expense">Gider / Fatura</option>
                  <option value="income">Gelir / Dekont</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="ocr-title" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Açıklama / Kurum Adı (İsteğe Bağlı)
                </label>
                <input
                  id="ocr-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={`Boş bırakılırsa "${activeCategoryName || 'Kategori'}" olarak kaydedilir`}
                  maxLength={120}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <label htmlFor="ocr-date" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Fatura Tarihi
                </label>
                <input
                  id="ocr-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <label htmlFor="ocr-account" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Hesap
                </label>
                <select
                  id="ocr-account"
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                >
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {pendingCategoryPrompt && (
              <div
                role="alertdialog"
                aria-label="Yeni Kategori Onayı"
                className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 space-y-3"
              >
                <div className="flex items-start gap-2.5">
                  <FolderPlus className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <p className="text-xs text-slate-800 dark:text-slate-200">
                    &ldquo;<span className="font-bold">{pendingCategoryPrompt}</span>&rdquo; kategori listenizde yok. Kalıcı olarak eklensin mi?
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => persistOcrTransaction(pendingCategoryPrompt, true)}
                    className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold"
                  >
                    Evet, Listeye Ekle ve Kaydet
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => persistOcrTransaction(pendingCategoryPrompt, false)}
                    className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold"
                  >
                    Hayır, Sadece İşlemi Kaydet
                  </button>
                </div>
              </div>
            )}

            {!pendingCategoryPrompt && (
              <button
                type="submit"
                disabled={saving || scanning}
                className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
              >
                {saving ? 'Kaydediliyor...' : 'Dekontuyla Sisteme İşle'}
              </button>
            )}
          </form>
        </section>
      </div>
    </div>
  );
}
