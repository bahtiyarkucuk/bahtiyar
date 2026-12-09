import React, { useState } from 'react';
import { ChevronDown, ChevronUp, FileImage, FolderPlus, Trash2, Upload, X } from 'lucide-react';
import type {
  Account,
  BillStatus,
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

interface TransactionModalProps {
  isOpen: boolean;
  initialData?: Transaction | null;
  defaultType?: TransactionType;
  defaultAccountId?: string;
  accounts: Account[];
  expenseCategories: string[];
  incomeCategories: string[];
  ownerId: string;
  profileId: string;
  onAddCustomCategory: (type: TransactionType, categoryName: string) => void;
  onClose: () => void;
  onSave: (tx: Transaction, receipt: ReceiptAttachment | null) => Promise<void> | void;
}

function getDefaultCategoryForAccount(
  accountType: Account['accountType'] | undefined,
  txType: TransactionType,
  incomeCats: string[],
  expenseCats: string[],
): string {
  const list = txType === 'income' ? incomeCats : expenseCats;
  if (accountType === 'savings') {
    if (txType === 'income' && list.includes('Birikim Yatırma')) return 'Birikim Yatırma';
    if (txType === 'expense' && list.includes('Hesaba Aktarım')) return 'Hesaba Aktarım';
  }
  if (accountType === 'card') {
    if (txType === 'income' && list.includes('Kart Ödemesi')) return 'Kart Ödemesi';
    if (txType === 'expense' && list.includes('Market')) return 'Market';
  }
  return list[0] ?? (txType === 'income' ? 'Maaş' : 'Elektrik');
}

export function TransactionModal({
  isOpen,
  initialData,
  defaultType = 'expense',
  defaultAccountId,
  accounts,
  expenseCategories,
  incomeCategories,
  ownerId,
  profileId,
  onAddCustomCategory,
  onClose,
  onSave,
}: TransactionModalProps) {
  const resolvedDefaultAccountId =
    initialData?.accountId ??
    (defaultAccountId && accounts.some((a) => a.id === defaultAccountId)
      ? defaultAccountId
      : accounts[0]?.id ?? '');
  const resolvedDefaultAccount = accounts.find((a) => a.id === resolvedDefaultAccountId);

  const initialType: TransactionType = initialData?.type ?? defaultType;
  const initialCategories = initialType === 'income' ? incomeCategories : expenseCategories;
  const initialCatValue =
    initialData?.category ??
    getDefaultCategoryForAccount(
      resolvedDefaultAccount?.accountType,
      initialType,
      incomeCategories,
      expenseCategories,
    );
  const initialIsCustom = Boolean(initialData && !isCategoryInList(initialCatValue, initialCategories));

  const [type, setType] = useState<TransactionType>(initialType);
  const [useCustomCategory, setUseCustomCategory] = useState<boolean>(initialIsCustom);
  const [selectedCategory, setSelectedCategory] = useState<string>(
    initialIsCustom ? initialCategories[0] ?? '' : initialCatValue,
  );
  const [customCategoryInput, setCustomCategoryInput] = useState<string>(
    initialIsCustom ? initialCatValue : '',
  );

  const [amount, setAmount] = useState(initialData ? String(initialData.amount) : '');
  const [title, setTitle] = useState(initialData?.title ?? '');
  const [date, setDate] = useState(initialData?.date ?? new Date().toISOString().slice(0, 10));
  const [accountId, setAccountId] = useState(resolvedDefaultAccountId);

  const [showExtras, setShowExtras] = useState(
    Boolean(initialData?.isRecurring || initialData?.hasReceipt || initialData?.notes),
  );
  const [isRecurring, setIsRecurring] = useState(initialData?.isRecurring ?? false);
  const [billStatus, setBillStatus] = useState<BillStatus>(initialData?.billStatus ?? 'none');
  const [notes, setNotes] = useState(initialData?.notes ?? '');

  const [hasReceipt, setHasReceipt] = useState(initialData?.hasReceipt ?? false);
  const [receiptId, setReceiptId] = useState(initialData?.receiptId ?? '');
  const [receiptName, setReceiptName] = useState(initialData?.receiptName ?? '');
  const [newReceipt, setNewReceipt] = useState<ReceiptAttachment | null>(null);

  const [pendingCategoryPrompt, setPendingCategoryPrompt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!isOpen) return null;

  const selectedAccount = accounts.find((a) => a.id === accountId);
  const selectedAccType = selectedAccount?.accountType;

  const incomeActionLabel =
    selectedAccType === 'savings'
      ? 'Para Ekle'
      : selectedAccType === 'card'
        ? 'Kart Ödemesi'
        : 'Gelir';
  const expenseActionLabel =
    selectedAccType === 'savings'
      ? 'Para Çek'
      : selectedAccType === 'card'
        ? 'Kart Harcaması'
        : 'Gider';
  const modalHeaderTitle = initialData
    ? 'İşlemi Düzenle'
    : selectedAccType === 'savings'
      ? type === 'income'
        ? 'Birikim Hesabına Para Ekle'
        : 'Birikim Hesabından Para Çek'
      : selectedAccType === 'card'
        ? type === 'income'
          ? 'Kredi Kartı Ödemesi Ekle'
          : 'Kredi Kartı Harcaması Ekle'
        : type === 'income'
          ? 'Gelir Ekle'
          : 'Gider Ekle';

  const categories = type === 'income' ? incomeCategories : expenseCategories;
  const activeCategoryName = useCustomCategory
    ? normalizeCategoryName(customCategoryInput)
    : normalizeCategoryName(selectedCategory);

  const handleTypeSwitch = (nextType: TransactionType) => {
    setType(nextType);
    setPendingCategoryPrompt(null);
    const list = nextType === 'income' ? incomeCategories : expenseCategories;
    if (!useCustomCategory && !isCategoryInList(selectedCategory, list)) {
      setSelectedCategory(
        getDefaultCategoryForAccount(selectedAccType, nextType, incomeCategories, expenseCategories),
      );
    } else if (!useCustomCategory && !initialData) {
      setSelectedCategory(
        getDefaultCategoryForAccount(selectedAccType, nextType, incomeCategories, expenseCategories),
      );
    }
    if (nextType === 'income') {
      setBillStatus('none');
    }
  };

  const handleAccountChange = (nextAccountId: string) => {
    setAccountId(nextAccountId);
    if (!initialData && !useCustomCategory) {
      const nextAcc = accounts.find((a) => a.id === nextAccountId);
      setSelectedCategory(
        getDefaultCategoryForAccount(
          nextAcc?.accountType,
          type,
          incomeCategories,
          expenseCategories,
        ),
      );
    }
  };

  const handleCategorySelectChange = (val: string) => {
    setPendingCategoryPrompt(null);
    if (val === '__custom__') {
      setUseCustomCategory(true);
      setCustomCategoryInput('');
    } else {
      setUseCustomCategory(false);
      setSelectedCategory(val);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const compressed = await compressReceiptImage(file);
      const txId = initialData?.id ?? generateSafeId('tx');
      const recId = generateSafeId('rec');
      setNewReceipt({
        id: recId,
        ownerId,
        transactionId: txId,
        fileName: file.name.slice(0, 120),
        mimeType: compressed.mimeType,
        dataUrl: compressed.dataUrl,
      });
      setHasReceipt(true);
      setReceiptId(recId);
      setReceiptName(file.name.slice(0, 120));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dekont yüklenemedi.');
    }
  };

  const handleRemoveReceipt = () => {
    setHasReceipt(false);
    setReceiptId('');
    setReceiptName('');
    setNewReceipt(null);
  };

  const persistTransaction = async (finalCategory: string, addCategoryToList: boolean) => {
    const parsedAmount = Number(amount.replace(',', '.'));
    const resolvedTitle = title.trim() || finalCategory;
    const validationMsg = validateTransactionInput({
      title: resolvedTitle,
      amount: parsedAmount,
      category: finalCategory,
      date,
      accountId,
      notes,
    });
    if (validationMsg) {
      setError(validationMsg);
      return;
    }

    if (addCategoryToList && !isCategoryInList(finalCategory, categories)) {
      onAddCustomCategory(type, finalCategory);
    }

    const txId = newReceipt?.transactionId || initialData?.id || generateSafeId('tx');
    const resolvedBillStatus: BillStatus =
      type === 'income' ? 'none' : isRecurring ? (billStatus === 'none' ? 'paid' : billStatus) : 'none';

    const payload: Transaction = {
      id: txId,
      ownerId,
      profileId: initialData?.profileId || profileId,
      type,
      amount: Math.round(parsedAmount * 100) / 100,
      category: finalCategory,
      title: resolvedTitle,
      notes: notes.trim(),
      date,
      accountId,
      isRecurring,
      billStatus: resolvedBillStatus,
      hasReceipt,
      receiptId: hasReceipt ? receiptId : '',
      receiptName: hasReceipt ? receiptName : '',
      source: initialData?.source ?? (isRecurring ? 'recurring' : 'manual'),
    };

    try {
      setSaving(true);
      await onSave(payload, newReceipt);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'İşlem kaydedilirken bir hata oluştu.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!activeCategoryName || activeCategoryName.length > 40) {
      setError('Lütfen geçerli bir kategori seçin veya 1–40 karakter arasında bir kategori adı yazın.');
      return;
    }

    const parsedAmount = Number(amount.replace(',', '.'));
    const resolvedTitle = title.trim() || activeCategoryName;
    const validationMsg = validateTransactionInput({
      title: resolvedTitle,
      amount: parsedAmount,
      category: activeCategoryName,
      date,
      accountId,
      notes,
    });
    if (validationMsg) {
      setError(validationMsg);
      return;
    }

    // If category is not in the list yet, prompt the user for confirmation before saving
    if (!isCategoryInList(activeCategoryName, categories)) {
      setPendingCategoryPrompt(activeCategoryName);
      return;
    }

    await persistTransaction(activeCategoryName, false);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={initialData ? 'İşlemi Düzenle' : type === 'income' ? 'Gelir Ekle' : 'Gider Ekle'}
    >
      <div className="w-full sm:max-w-md bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl max-h-[92vh] flex flex-col shadow-lg">
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3" />

        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            {modalHeaderTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Formu kapat"
            className="min-h-[40px] min-w-[40px] rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* Type Switch */}
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => handleTypeSwitch('income')}
              className={`min-h-[42px] rounded-lg text-sm font-bold transition-colors whitespace-nowrap ${
                type === 'income'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {incomeActionLabel}
            </button>
            <button
              type="button"
              onClick={() => handleTypeSwitch('expense')}
              className={`min-h-[42px] rounded-lg text-sm font-bold transition-colors whitespace-nowrap ${
                type === 'expense'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {expenseActionLabel}
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-300"
            >
              {error}
            </div>
          )}

          {/* 1. FIRST FIELD: Kategori */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="tx-category" className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                1. Kategori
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
                id="tx-category"
                value={selectedCategory}
                onChange={(e) => handleCategorySelectChange(e.target.value)}
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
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
                id="tx-category"
                type="text"
                value={customCategoryInput}
                onChange={(e) => {
                  setPendingCategoryPrompt(null);
                  setCustomCategoryInput(e.target.value);
                }}
                placeholder={
                  type === 'income'
                    ? 'Yeni gelir kategorisi yazın (örn. Kira Geliri)'
                    : 'Yeni gider kategorisi yazın (örn. Otopark, Aidat)'
                }
                aria-label="Yeni veya liste dışı kategori adı"
                maxLength={40}
                required
                autoFocus
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-teal-500 text-sm font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            )}
          </div>

          {/* 2. SECOND FIELD: Tutar */}
          <div>
            <label htmlFor="tx-amount" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              2. Tutar
            </label>
            <input
              id="tx-amount"
              type="number"
              step="0.01"
              min="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              required
              className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          {/* 3. Açıklama (İsteğe bağlı - boş bırakılırsa kategori adı kullanılır) */}
          <div>
            <label htmlFor="tx-title" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Açıklama (İsteğe Bağlı)
            </label>
            <input
              id="tx-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={`Boş bırakılırsa "${activeCategoryName || 'Kategori'}" olarak kaydedilir`}
              maxLength={120}
              className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          {/* 4. Tarih & Hesap */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="tx-date" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Tarih
              </label>
              <input
                id="tx-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>

            <div>
              <label htmlFor="tx-account" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Hesap
              </label>
              <select
                id="tx-account"
                value={accountId}
                onChange={(e) => handleAccountChange(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Optional Extras Toggle (Sabit Ödeme, Dekont, Notlar) */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowExtras((v) => !v)}
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              <span>Sabit Ödeme, Dekont & Not Ekle (İsteğe Bağlı)</span>
              {showExtras ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {showExtras && (
              <div className="p-3.5 space-y-3 border-t border-slate-200 dark:border-slate-800">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Aylık Sabit Ödeme / Düzenli Kalem
                  </span>
                  <input
                    type="checkbox"
                    checked={isRecurring}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setIsRecurring(next);
                      if (next && type === 'expense' && billStatus === 'none') {
                        setBillStatus('paid');
                      }
                    }}
                    className="w-4 h-4 accent-teal-600 rounded"
                  />
                </label>

                {isRecurring && type === 'expense' && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setBillStatus('paid')}
                      className={`min-h-[38px] rounded-lg text-xs font-semibold border transition-colors ${
                        billStatus === 'paid'
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Ödendi
                    </button>
                    <button
                      type="button"
                      onClick={() => setBillStatus('pending')}
                      className={`min-h-[38px] rounded-lg text-xs font-semibold border transition-colors ${
                        billStatus === 'pending'
                          ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-500 text-amber-700 dark:text-amber-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Bekliyor
                    </button>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Dekont / Ödeme Belgesi
                    </span>
                    {hasReceipt && (
                      <button
                        type="button"
                        onClick={handleRemoveReceipt}
                        className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Kaldır</span>
                      </button>
                    )}
                  </div>
                  {hasReceipt ? (
                    <div className="flex items-center gap-2.5 p-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700">
                      {newReceipt ? (
                        <img
                          src={newReceipt.dataUrl}
                          alt="Dekont önizleme"
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-lg object-cover shrink-0"
                        />
                      ) : (
                        <FileImage className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0" />
                      )}
                      <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                        {receiptName || 'Dekont Eklendi'}
                      </span>
                    </div>
                  ) : (
                    <label className="min-h-[40px] px-3 py-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-teal-500 cursor-pointer flex items-center justify-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Dekont Seç (JPEG/PNG)</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleFileChange}
                        className="sr-only"
                      />
                    </label>
                  )}
                </div>

                <textarea
                  rows={2}
                  maxLength={400}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Not ekleyin (isteğe bağlı)..."
                  aria-label="İşlem notu"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
            )}
          </div>

          {/* Inline Category Confirmation Prompt when custom category is not in the list */}
          {pendingCategoryPrompt && (
            <div
              role="alertdialog"
              aria-label="Yeni Kategori Onayı"
              className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <FolderPlus className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    Kategori Listesine Eklensin mi?
                  </p>
                  <p className="text-xs text-slate-700 dark:text-slate-300">
                    &ldquo;<span className="font-bold">{pendingCategoryPrompt}</span>&rdquo; mevcut{' '}
                    {type === 'income' ? 'gelir' : 'gider'} kategorileri listenizde bulunmuyor. Kalıcı olarak kategori listenize eklensin mi?
                  </p>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => persistTransaction(pendingCategoryPrompt, true)}
                  className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold"
                >
                  Evet, Listeye Ekle ve Kaydet
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => persistTransaction(pendingCategoryPrompt, false)}
                  className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold"
                >
                  Hayır, Sadece İşlemi Kaydet
                </button>
              </div>
            </div>
          )}

          {!pendingCategoryPrompt && (
            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                İptal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-sm font-bold transition-colors"
              >
                {saving ? 'Kaydediliyor...' : initialData ? 'Güncelle' : 'Kaydet'}
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
