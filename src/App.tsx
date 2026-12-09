import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Eye,
  EyeOff,
  Home,
  ListOrdered,
  Moon,
  Plus,
  ScanLine,
  Settings,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { BrandLogo } from './components/BrandLogo';
import {
  auth,
  googleProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from './firebase';
import {
  DEFAULT_DEBT_RATES,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type Account,
  type AccountTrackingMode,
  type BackupLog,
  type BudgetLimit,
  type DebtAssetType,
  type DebtRecord,
  type ReceiptAttachment,
  type TrackedProfile,
  type Transaction,
  type TransactionType,
  type UserSettings,
} from './types/finance';
import {
  computeMonthlySummary,
  computeTotalRemainingBalance,
  evaluateSpendingAlerts,
  filterByProfile,
  isCategoryInList,
  isDecemberMonth,
  mergeCategories,
  normalizeCategoryName,
  pruneOrphanedReceipts,
  splitDecemberTransactions,
} from './utils/finance';
import { buildSeedData, DEFAULT_USER_SETTINGS } from './utils/seedData';
import {
  deleteAccountCloud,
  deleteBudgetCloud,
  deleteDebtCloud,
  deleteProfileCloud,
  deleteTransactionCloud,
  deleteTransactionsBatchCloud,
  ensureUserProfileCloud,
  fetchReceiptCloud,
  fetchUserCloudData,
  saveAccountCloud,
  saveBudgetCloud,
  saveDebtCloud,
  saveProfileCloud,
  saveTransactionCloud,
  saveUserSettingsCloud,
  syncAllLocalToCloud,
  updateTransactionBillStatusCloud,
} from './utils/cloudSync';
import { generateSafeId, hashPin, verifyPin } from './utils/security';
import { DashboardView } from './components/DashboardView';
import { PinLockScreen } from './components/PinLockScreen';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

const TransactionsView = lazy(() =>
  import('./components/TransactionsView').then((m) => ({ default: m.TransactionsView })),
);
const OcrScannerView = lazy(() =>
  import('./components/OcrScannerView').then((m) => ({ default: m.OcrScannerView })),
);
const ReportsView = lazy(() =>
  import('./components/ReportsView').then((m) => ({ default: m.ReportsView })),
);
const SettingsAndSecurityView = lazy(() =>
  import('./components/SettingsAndSecurityView').then((m) => ({ default: m.SettingsAndSecurityView })),
);
const TransactionModal = lazy(() =>
  import('./components/TransactionModal').then((m) => ({ default: m.TransactionModal })),
);
const CardStatementModal = lazy(() =>
  import('./components/CardStatementModal').then((m) => ({ default: m.CardStatementModal })),
);
const DebtModal = lazy(() =>
  import('./components/DebtModal').then((m) => ({ default: m.DebtModal })),
);
const ReceiptPreviewModal = lazy(() =>
  import('./components/ReceiptPreviewModal').then((m) => ({ default: m.ReceiptPreviewModal })),
);

type ActiveTab = 'dashboard' | 'transactions' | 'reports' | 'settings';

const SEED_VERSION = '2026-12-accounts-v3';

const STORAGE_KEYS = {
  seedVersion: 'kasadefteri_seed_version_v1',
  profiles: 'kasadefteri_profiles_v1',
  activeProfileId: 'kasadefteri_active_profile_v1',
  accounts: 'kasadefteri_accounts_v1',
  transactions: 'kasadefteri_transactions_v1',
  budgets: 'kasadefteri_budgets_v1',
  debts: 'kasadefteri_debts_v1',
  debtRates: 'kasadefteri_debt_rates_v1',
  receipts: 'kasadefteri_receipts_v1',
  settings: 'kasadefteri_settings_v1',
  customCategories: 'kasadefteri_custom_categories_v1',
  pinHash: 'kasadefteri_pin_hash_v1',
  pinSalt: 'kasadefteri_pin_salt_v1',
};

interface CustomCategoriesStore {
  expense: string[];
  income: string[];
}

function getCurrentYearMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function loadJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function loadOrMigrateInitialState(seed: ReturnType<typeof buildSeedData>) {
  const storedSeedVersion = localStorage.getItem(STORAGE_KEYS.seedVersion);
  const needsMigration = storedSeedVersion !== SEED_VERSION;

  const savedSettings = loadJsonStorage<UserSettings>(STORAGE_KEYS.settings, DEFAULT_USER_SETTINGS);
  const settings: UserSettings =
    needsMigration && savedSettings.monthlyGlobalLimit === 32000
      ? { ...savedSettings, monthlyGlobalLimit: DEFAULT_USER_SETTINGS.monthlyGlobalLimit }
      : savedSettings;

  const savedProfiles = loadJsonStorage<TrackedProfile[]>(STORAGE_KEYS.profiles, []);
  let profiles = savedProfiles.length > 0 ? savedProfiles : seed.profiles;
  if (needsMigration && !profiles.some((p) => p.id === 'prof_kucuk')) {
    const kucukProfile = seed.profiles.find((p) => p.id === 'prof_kucuk');
    if (kucukProfile) profiles = [kucukProfile, ...profiles];
  }

  const savedActiveId = localStorage.getItem(STORAGE_KEYS.activeProfileId);
  const activeProfileId =
    savedActiveId && profiles.some((p) => p.id === savedActiveId)
      ? savedActiveId
      : profiles[0]?.id || seed.profiles[0].id;

  const fallbackProf = profiles[0]?.id || seed.profiles[0].id;

  const isAccountOnlyUpgrade = storedSeedVersion === '2026-12-only-v2';

  const savedAccounts = loadJsonStorage<Account[]>(STORAGE_KEYS.accounts, seed.accounts).map((a) => ({
    ...a,
    profileId: a.profileId || fallbackProf,
  }));
  const existingAccIds = new Set(savedAccounts.map((a) => a.id));
  const missingSeedAccounts = seed.accounts.filter((a) => !existingAccIds.has(a.id));

  const accounts = !needsMigration
    ? savedAccounts
    : isAccountOnlyUpgrade
      ? [...savedAccounts, ...missingSeedAccounts]
      : [
          ...seed.accounts.filter((a) => a.profileId === 'prof_kucuk'),
          ...savedAccounts.filter((a) => a.profileId !== 'prof_kucuk'),
        ];

  const savedTransactions = loadJsonStorage<Transaction[]>(STORAGE_KEYS.transactions, seed.transactions).map((t) => ({
    ...t,
    profileId: t.profileId || fallbackProf,
  }));
  const mergedTransactions = !needsMigration || isAccountOnlyUpgrade
    ? savedTransactions
    : [
        ...seed.transactions.filter((t) => t.profileId === 'prof_kucuk'),
        ...savedTransactions.filter((t) => t.profileId !== 'prof_kucuk'),
      ];
  const transactions = needsMigration
    ? splitDecemberTransactions(mergedTransactions).kept
    : mergedTransactions;

  const savedReceipts = loadJsonStorage<Record<string, ReceiptAttachment>>(STORAGE_KEYS.receipts, {});
  const receipts = needsMigration
    ? pruneOrphanedReceipts(savedReceipts, transactions)
    : savedReceipts;

  const savedBudgets = loadJsonStorage<BudgetLimit[]>(STORAGE_KEYS.budgets, seed.budgets).map((b) => ({
    ...b,
    profileId: b.profileId || fallbackProf,
  }));
  const budgets = needsMigration
    ? [
        ...seed.budgets.filter((b) => b.profileId === 'prof_kucuk'),
        ...savedBudgets.filter((b) => b.profileId !== 'prof_kucuk'),
      ]
    : savedBudgets;

  const hasStoredDebts = localStorage.getItem(STORAGE_KEYS.debts) !== null;
  const debts = hasStoredDebts
    ? loadJsonStorage<DebtRecord[]>(STORAGE_KEYS.debts, []).map((d) => ({
        ...d,
        profileId: d.profileId || fallbackProf,
      }))
    : seed.debts;

  const savedDebtRates = loadJsonStorage<Partial<Record<DebtAssetType, number>>>(
    STORAGE_KEYS.debtRates,
    {},
  );
  const debtRates: Record<DebtAssetType, number> = {
    TRY: 1,
    USD: savedDebtRates.USD ?? DEFAULT_DEBT_RATES.USD,
    EUR: savedDebtRates.EUR ?? DEFAULT_DEBT_RATES.EUR,
    XAU_GRAM: savedDebtRates.XAU_GRAM ?? DEFAULT_DEBT_RATES.XAU_GRAM,
    XAU_QUARTER: savedDebtRates.XAU_QUARTER ?? DEFAULT_DEBT_RATES.XAU_QUARTER,
    XAU_HALF: savedDebtRates.XAU_HALF ?? DEFAULT_DEBT_RATES.XAU_HALF,
    XAU_FULL: savedDebtRates.XAU_FULL ?? DEFAULT_DEBT_RATES.XAU_FULL,
  };

  if (needsMigration) {
    try {
      localStorage.setItem(STORAGE_KEYS.seedVersion, SEED_VERSION);
    } catch {
      // Ignore storage quota errors
    }
  }

  return {
    settings,
    profiles,
    activeProfileId,
    accounts,
    transactions,
    budgets,
    debts,
    debtRates,
    receipts,
  };
}

export default function App() {
  const defaultMonth = useMemo(() => getCurrentYearMonth(), []);
  const seed = useMemo(() => buildSeedData(defaultMonth), [defaultMonth]);
  const initialState = useMemo(() => loadOrMigrateInitialState(seed), [seed]);

  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [trackingMode, setTrackingMode] = useState<AccountTrackingMode>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>('2026-12');

  const [settings, setSettings] = useState<UserSettings>(initialState.settings);
  const [profiles, setProfiles] = useState<TrackedProfile[]>(initialState.profiles);
  const [activeProfileId, setActiveProfileId] = useState<string>(initialState.activeProfileId);
  const [accounts, setAccounts] = useState<Account[]>(initialState.accounts);
  const [transactions, setTransactions] = useState<Transaction[]>(initialState.transactions);
  const [budgets, setBudgets] = useState<BudgetLimit[]>(initialState.budgets);
  const [debts, setDebts] = useState<DebtRecord[]>(initialState.debts);
  const [debtRates, setDebtRates] = useState<Record<DebtAssetType, number>>(initialState.debtRates);

  const [receipts, setReceipts] = useState<Record<string, ReceiptAttachment>>(initialState.receipts);
  const [customCategories, setCustomCategories] = useState<CustomCategoriesStore>(() =>
    loadJsonStorage<CustomCategoriesStore>(STORAGE_KEYS.customCategories, { expense: [], income: [] }),
  );
  const [backups, setBackups] = useState<BackupLog[]>([]);

  const [masked, setMasked] = useState(false);
  const [locked, setLocked] = useState(() => {
    return Boolean(initialState.settings.pinEnabled && localStorage.getItem(STORAGE_KEYS.pinHash));
  });

  // Firebase Auth & Cloud state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);

  // Modals & notifications
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txModalDefaultType, setTxModalDefaultType] = useState<TransactionType>('expense');
  const [txModalDefaultAccountId, setTxModalDefaultAccountId] = useState<string | undefined>(undefined);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [debtModalOpen, setDebtModalOpen] = useState(false);
  const [editingDebt, setEditingDebt] = useState<DebtRecord | null>(null);
  const [ocrModalOpen, setOcrModalOpen] = useState(false);
  const [statementModalOpen, setStatementModalOpen] = useState(false);
  const [newProfileModalOpen, setNewProfileModalOpen] = useState(false);
  const [quickProfileName, setQuickProfileName] = useState('');

  const [previewReceipt, setPreviewReceipt] = useState<ReceiptAttachment | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [toastAlert, setToastAlert] = useState<string | null>(null);
  const previousExceededIdsRef = useRef<Set<string>>(new Set());

  // Sync Tailwind dark class and battery/RAM eco-mode on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings.theme === 'dark');
  }, [settings.theme]);

  useEffect(() => {
    document.documentElement.classList.toggle('eco-mode', settings.ecoMode !== false);
  }, [settings.ecoMode]);

  // Reference-diffed, idle-scheduled localStorage cache persistence
  const savedRefs = useRef<{
    settings?: UserSettings;
    profiles?: TrackedProfile[];
    activeProfileId?: string;
    accounts?: Account[];
    transactions?: Transaction[];
    budgets?: BudgetLimit[];
    debts?: DebtRecord[];
    debtRates?: Record<DebtAssetType, number>;
    receipts?: Record<string, ReceiptAttachment>;
    customCategories?: CustomCategoriesStore;
  }>({});

  useEffect(() => {
    const flushDirtySlices = () => {
      try {
        const prev = savedRefs.current;
        if (prev.settings !== settings) {
          localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
          prev.settings = settings;
        }
        if (prev.profiles !== profiles) {
          localStorage.setItem(STORAGE_KEYS.profiles, JSON.stringify(profiles));
          prev.profiles = profiles;
        }
        if (prev.activeProfileId !== activeProfileId) {
          localStorage.setItem(STORAGE_KEYS.activeProfileId, activeProfileId);
          prev.activeProfileId = activeProfileId;
        }
        if (prev.accounts !== accounts) {
          localStorage.setItem(STORAGE_KEYS.accounts, JSON.stringify(accounts));
          prev.accounts = accounts;
        }
        if (prev.transactions !== transactions) {
          localStorage.setItem(STORAGE_KEYS.transactions, JSON.stringify(transactions));
          prev.transactions = transactions;
        }
        if (prev.budgets !== budgets) {
          localStorage.setItem(STORAGE_KEYS.budgets, JSON.stringify(budgets));
          prev.budgets = budgets;
        }
        if (prev.debts !== debts) {
          localStorage.setItem(STORAGE_KEYS.debts, JSON.stringify(debts));
          prev.debts = debts;
        }
        if (prev.debtRates !== debtRates) {
          localStorage.setItem(STORAGE_KEYS.debtRates, JSON.stringify(debtRates));
          prev.debtRates = debtRates;
        }
        if (prev.receipts !== receipts) {
          localStorage.setItem(STORAGE_KEYS.receipts, JSON.stringify(receipts));
          prev.receipts = receipts;
        }
        if (prev.customCategories !== customCategories) {
          localStorage.setItem(STORAGE_KEYS.customCategories, JSON.stringify(customCategories));
          prev.customCategories = customCategories;
        }
      } catch {
        // Ignore quota errors on local cache
      }
    };

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    let idleId: number | null = null;
    let timerId: number | null = null;

    if (typeof win.requestIdleCallback === 'function') {
      idleId = win.requestIdleCallback(flushDirtySlices, { timeout: 500 });
    } else {
      timerId = window.setTimeout(flushDirtySlices, 150);
    }

    const handlePageHide = () => flushDirtySlices();
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      if (idleId !== null && typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(idleId);
      }
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    };
  }, [settings, profiles, activeProfileId, accounts, transactions, budgets, debts, debtRates, receipts, customCategories]);

  // Auth listener & Cloud hydration
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setBackups([]);
        return;
      }

      setCloudLoading(true);
      setCloudError(null);
      try {
        const cloudSettings = await ensureUserProfileCloud(
          nextUser.uid,
          nextUser.displayName || nextUser.email || 'Kullanıcı',
          settings,
        );
        const cloudData = await fetchUserCloudData(nextUser.uid);

        if (cloudData.accounts.length === 0 && cloudData.transactions.length === 0) {
          const bkp = await syncAllLocalToCloud(
            nextUser.uid,
            profiles.map((p) => ({ ...p, ownerId: nextUser.uid })),
            accounts.map((a) => ({ ...a, ownerId: nextUser.uid })),
            transactions.map((t) => ({ ...t, ownerId: nextUser.uid })),
            budgets.map((b) => ({ ...b, ownerId: nextUser.uid })),
            receipts,
            'İlk Bulut Senkronizasyonu',
            debts.map((d) => ({ ...d, ownerId: nextUser.uid })),
          );
          setBackups([bkp]);
          setProfiles((prev) => prev.map((p) => ({ ...p, ownerId: nextUser.uid })));
          setAccounts((prev) => prev.map((a) => ({ ...a, ownerId: nextUser.uid })));
          setTransactions((prev) => prev.map((t) => ({ ...t, ownerId: nextUser.uid })));
          setBudgets((prev) => prev.map((b) => ({ ...b, ownerId: nextUser.uid })));
          setDebts((prev) => prev.map((d) => ({ ...d, ownerId: nextUser.uid })));
        } else {
          setSettings(cloudSettings);
          if (cloudData.profiles.length > 0) {
            setProfiles(cloudData.profiles);
            setActiveProfileId((prevId) =>
              cloudData.profiles.some((p) => p.id === prevId) ? prevId : cloudData.profiles[0].id,
            );
          }
          setAccounts(cloudData.accounts);

          const cloudCleanKey = `kasadefteri_cloud_dec_clean_v2_${nextUser.uid}`;
          if (!localStorage.getItem(cloudCleanKey)) {
            const { kept, removed } = splitDecemberTransactions(cloudData.transactions);
            if (removed.length > 0) {
              await deleteTransactionsBatchCloud(nextUser.uid, removed);
            }
            localStorage.setItem(cloudCleanKey, 'done');
            setTransactions(kept);
          } else {
            setTransactions(cloudData.transactions);
          }

          setBudgets(cloudData.budgets);
          if (cloudData.debts.length > 0) {
            setDebts(cloudData.debts);
          }
          setBackups(cloudData.backups);
        }
      } catch (err) {
        setCloudError(err instanceof Error ? err.message : 'Bulut verileri yüklenemedi.');
      } finally {
        setCloudLoading(false);
      }
    });
    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Active profile & scoped slices
  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) ?? profiles[0],
    [profiles, activeProfileId],
  );
  const resolvedProfileId = activeProfile?.id ?? profiles[0]?.id ?? 'prof_kucuk';
  const activeProfileName = activeProfile?.name ?? 'Kişisel Bütçe';

  const profileAccounts = useMemo(
    () => filterByProfile(accounts, resolvedProfileId),
    [accounts, resolvedProfileId],
  );
  const profileTransactions = useMemo(
    () => filterByProfile(transactions, resolvedProfileId),
    [transactions, resolvedProfileId],
  );
  const profileBudgets = useMemo(
    () => filterByProfile(budgets, resolvedProfileId),
    [budgets, resolvedProfileId],
  );
  const profileDebts = useMemo(
    () => filterByProfile(debts, resolvedProfileId),
    [debts, resolvedProfileId],
  );

  const expenseCategories = useMemo(
    () => mergeCategories(EXPENSE_CATEGORIES, customCategories.expense),
    [customCategories.expense],
  );
  const incomeCategories = useMemo(
    () => mergeCategories(INCOME_CATEGORIES, customCategories.income),
    [customCategories.income],
  );

  const handleAddCustomCategory = (txType: TransactionType, categoryName: string) => {
    const clean = normalizeCategoryName(categoryName).slice(0, 40);
    if (!clean) return;
    setCustomCategories((prev) => {
      const existingList = txType === 'income' ? incomeCategories : expenseCategories;
      if (isCategoryInList(clean, existingList)) return prev;
      return txType === 'income'
        ? { ...prev, income: [...prev.income, clean] }
        : { ...prev, expense: [...prev.expense, clean] };
    });
  };

  const handleRemoveCustomCategory = (txType: TransactionType, categoryName: string) => {
    setCustomCategories((prev) =>
      txType === 'income'
        ? { ...prev, income: prev.income.filter((c) => c !== categoryName) }
        : { ...prev, expense: prev.expense.filter((c) => c !== categoryName) },
    );
  };

  const totalRemainingCash = useMemo(
    () => computeTotalRemainingBalance(profileAccounts, profileTransactions),
    [profileAccounts, profileTransactions],
  );

  const monthlySummary = useMemo(
    () => computeMonthlySummary(profileTransactions, selectedMonth),
    [profileTransactions, selectedMonth],
  );

  const alerts = useMemo(
    () =>
      evaluateSpendingAlerts(
        profileTransactions,
        profileBudgets,
        settings.monthlyGlobalLimit,
        selectedMonth,
      ),
    [profileTransactions, profileBudgets, settings.monthlyGlobalLimit, selectedMonth],
  );

  // Clear lingering toast when switching tracked profile
  useEffect(() => {
    setToastAlert(null);
  }, [resolvedProfileId]);

  // Real-time alert when a spending limit is newly exceeded
  useEffect(() => {
    const exceededNow = alerts.filter((a) => a.severity === 'exceeded');
    const prevSet = previousExceededIdsRef.current;

    for (const item of exceededNow) {
      const scopedAlertKey = `${resolvedProfileId}:${item.id}`;
      if (!prevSet.has(scopedAlertKey)) {
        setToastAlert(`${activeProfileName}: ${item.message}`);
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          try {
            new Notification('Nakitİzi Limit Uyarısı', {
              body: `${activeProfileName}: ${item.message}`,
            });
          } catch {
            // Ignore notification runtime restrictions
          }
        }
        break;
      }
    }
    previousExceededIdsRef.current = new Set(exceededNow.map((a) => `${resolvedProfileId}:${a.id}`));
  }, [alerts, resolvedProfileId, activeProfileName]);

  const ownerId = user?.uid ?? 'local';

  const handleUpdateSettings = async (next: UserSettings) => {
    setSettings(next);
    if (user && authReady) {
      await saveUserSettingsCloud(user.uid, next);
    }
  };

  // Tracked Profile CRUD
  const handleAddProfile = async (name: string) => {
    const cleanName = name.trim().slice(0, 80);
    if (!cleanName) return;
    const newProfId = generateSafeId('prof');
    const newProfile: TrackedProfile = {
      id: newProfId,
      ownerId,
      name: cleanName,
    };
    const defaultAccount: Account = {
      id: generateSafeId('acc'),
      ownerId,
      profileId: newProfId,
      name: 'Ana Banka Hesabı',
      accountType: 'bank',
      initialBalance: 0,
      institution: 'Banka',
    };

    setProfiles((prev) => [...prev, newProfile]);
    setAccounts((prev) => [...prev, defaultAccount]);
    setActiveProfileId(newProfId);

    if (user && authReady) {
      await saveProfileCloud(user.uid, newProfile, true, defaultAccount);
    }
  };

  const handleRenameProfile = async (profileId: string, name: string) => {
    const cleanName = name.trim().slice(0, 80);
    if (!cleanName) return;
    setProfiles((prev) => prev.map((p) => (p.id === profileId ? { ...p, name: cleanName } : p)));
    const target = profiles.find((p) => p.id === profileId);
    if (user && authReady && target) {
      await saveProfileCloud(user.uid, { ...target, ownerId, name: cleanName }, false);
    }
  };

  const handleDeleteProfile = async (profileId: string) => {
    if (profiles.length <= 1) return;
    const remaining = profiles.filter((p) => p.id !== profileId);
    setProfiles(remaining);
    if (activeProfileId === profileId && remaining[0]) {
      setActiveProfileId(remaining[0].id);
    }
    setAccounts((prev) => prev.filter((a) => a.profileId !== profileId));
    setTransactions((prev) => prev.filter((t) => t.profileId !== profileId));
    setBudgets((prev) => prev.filter((b) => b.profileId !== profileId));
    setDebts((prev) => prev.filter((d) => d.profileId !== profileId));

    if (user && authReady) {
      await deleteProfileCloud(user.uid, profileId);
    }
  };

  const handleSaveTransaction = async (tx: Transaction, newReceipt: ReceiptAttachment | null) => {
    const isNew = !transactions.some((item) => item.id === tx.id);
    const normalizedTx: Transaction = {
      ...tx,
      ownerId,
      profileId: tx.profileId || resolvedProfileId,
    };

    if (newReceipt) {
      const normalizedReceipt = { ...newReceipt, ownerId };
      setReceipts((prev) => ({ ...prev, [normalizedReceipt.id]: normalizedReceipt }));
    }

    setTransactions((prev) =>
      isNew ? [normalizedTx, ...prev] : prev.map((item) => (item.id === normalizedTx.id ? normalizedTx : item)),
    );

    if (user && authReady) {
      await saveTransactionCloud(
        user.uid,
        normalizedTx,
        isNew,
        newReceipt ? { ...newReceipt, ownerId } : null,
      );
    }
  };

  const handleSaveTransactionsBatch = async (batchTxs: Transaction[]) => {
    if (batchTxs.length === 0) return;
    const normalizedBatch = batchTxs.map((tx) => ({
      ...tx,
      ownerId,
      profileId: tx.profileId || resolvedProfileId,
    }));
    setTransactions((prev) => [...normalizedBatch, ...prev]);

    if (user && authReady) {
      for (const tx of normalizedBatch) {
        await saveTransactionCloud(user.uid, tx, true, null);
      }
    }
  };

  const handleApplySavingsInterest = async (
    savingsAccountId: string,
    netAmount: number,
    days: number,
    annualRate: number,
  ) => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const txDate = todayIso.startsWith(selectedMonth) ? todayIso : `${selectedMonth}-15`;
    const tx: Transaction = {
      id: generateSafeId('tx'),
      ownerId,
      profileId: resolvedProfileId,
      type: 'income',
      amount: Math.round(netAmount * 100) / 100,
      category: 'Yatırım & Faiz',
      title: `${days} Günlük Faiz Getirisi (%${annualRate})`,
      notes: 'Günlük birikim faiz hesaplamasından eklendi',
      date: txDate,
      accountId: savingsAccountId,
      isRecurring: false,
      billStatus: 'none',
      hasReceipt: false,
      receiptId: '',
      receiptName: '',
      source: 'manual',
    };
    await handleSaveTransaction(tx, null);
  };

  const handleDeleteTransaction = async (tx: Transaction) => {
    setTransactions((prev) => prev.filter((item) => item.id !== tx.id));
    if (tx.receiptId) {
      setReceipts((prev) => {
        const copy = { ...prev };
        delete copy[tx.receiptId];
        return copy;
      });
    }
    if (user && authReady) {
      await deleteTransactionCloud(user.uid, tx);
    }
  };

  const handleToggleBillStatus = async (tx: Transaction) => {
    const nextStatus: 'paid' | 'pending' = tx.billStatus === 'paid' ? 'pending' : 'paid';
    setTransactions((prev) =>
      prev.map((item) => (item.id === tx.id ? { ...item, billStatus: nextStatus } : item)),
    );
    if (user && authReady) {
      await updateTransactionBillStatusCloud(user.uid, tx.id, nextStatus);
    }
  };

  const handleViewReceipt = async (tx: Transaction) => {
    if (!tx.hasReceipt || !tx.receiptId) return;
    const localMatch = receipts[tx.receiptId];
    if (localMatch) {
      setPreviewReceipt(localMatch);
      return;
    }
    if (user && authReady) {
      setPreviewLoading(true);
      try {
        const fetched = await fetchReceiptCloud(user.uid, tx.receiptId);
        if (fetched) {
          setReceipts((prev) => ({ ...prev, [fetched.id]: fetched }));
          setPreviewReceipt(fetched);
        }
      } finally {
        setPreviewLoading(false);
      }
    }
  };

  const handleSaveAccount = async (acc: Account, isNew: boolean) => {
    const normalized: Account = {
      ...acc,
      ownerId,
      profileId: acc.profileId || resolvedProfileId,
    };
    setAccounts((prev) =>
      isNew ? [...prev, normalized] : prev.map((a) => (a.id === normalized.id ? normalized : a)),
    );
    if (user && authReady) {
      await saveAccountCloud(user.uid, normalized, isNew);
    }
  };

  const handleDeleteAccount = async (accountId: string) => {
    if (profileAccounts.length <= 1) return;
    setAccounts((prev) => prev.filter((a) => a.id !== accountId));
    if (user && authReady) {
      await deleteAccountCloud(user.uid, accountId);
    }
  };

  const handleSaveBudget = async (budget: BudgetLimit, isNew: boolean) => {
    const normalized: BudgetLimit = {
      ...budget,
      ownerId,
      profileId: budget.profileId || resolvedProfileId,
    };
    setBudgets((prev) =>
      isNew ? [...prev, normalized] : prev.map((b) => (b.id === normalized.id ? normalized : b)),
    );
    if (user && authReady) {
      await saveBudgetCloud(user.uid, normalized, isNew);
    }
  };

  const handleDeleteBudget = async (budgetId: string) => {
    setBudgets((prev) => prev.filter((b) => b.id !== budgetId));
    if (user && authReady) {
      await deleteBudgetCloud(user.uid, budgetId);
    }
  };

  const handleSaveDebt = async (debt: DebtRecord) => {
    const isNew = !debts.some((item) => item.id === debt.id);
    const normalized: DebtRecord = {
      ...debt,
      ownerId,
      profileId: debt.profileId || resolvedProfileId,
    };
    setDebts((prev) =>
      isNew ? [normalized, ...prev] : prev.map((d) => (d.id === normalized.id ? normalized : d)),
    );
    if (user && authReady) {
      await saveDebtCloud(user.uid, normalized, isNew);
    }
  };

  const handleDeleteDebt = async (debtId: string) => {
    setDebts((prev) => prev.filter((d) => d.id !== debtId));
    if (user && authReady) {
      await deleteDebtCloud(user.uid, debtId);
    }
  };

  const handleSignInGoogle = async () => {
    setCloudError(null);
    setCloudLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setCloudError(
        err instanceof Error ? err.message : 'Google oturumu açılamadı. Açılır pencere iznini kontrol edin.',
      );
      setCloudLoading(false);
    }
  };

  const handleSignOutGoogle = async () => {
    await signOut(auth);
  };

  const handleSyncBackupNow = async () => {
    if (!user) return;
    setCloudLoading(true);
    setCloudError(null);
    try {
      const bkp = await syncAllLocalToCloud(
        user.uid,
        profiles,
        accounts,
        transactions,
        budgets,
        receipts,
        `Manuel Yedek (${new Date().toLocaleDateString('tr-TR')})`,
        debts,
      );
      setBackups((prev) => [bkp, ...prev]);
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Yedekleme başarısız oldu.');
    } finally {
      setCloudLoading(false);
    }
  };

  const handleSetPin = async (pin: string) => {
    const salt = generateSafeId('salt');
    const hashed = await hashPin(pin, salt);
    localStorage.setItem(STORAGE_KEYS.pinSalt, salt);
    localStorage.setItem(STORAGE_KEYS.pinHash, hashed);
    await handleUpdateSettings({ ...settings, pinEnabled: true });
  };

  const handleDisablePin = async () => {
    localStorage.removeItem(STORAGE_KEYS.pinSalt);
    localStorage.removeItem(STORAGE_KEYS.pinHash);
    await handleUpdateSettings({ ...settings, pinEnabled: false });
  };

  const handleUnlockPin = async (pin: string): Promise<boolean> => {
    const salt = localStorage.getItem(STORAGE_KEYS.pinSalt) || '';
    const storedHash = localStorage.getItem(STORAGE_KEYS.pinHash) || '';
    if (!salt || !storedHash) {
      setLocked(false);
      return true;
    }
    const ok = await verifyPin(pin, salt, storedHash);
    if (ok) setLocked(false);
    return ok;
  };

  const handleExportJsonBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      version: 3,
      settings,
      profiles,
      accounts,
      transactions,
      budgets,
      debts,
      debtRates,
      receipts,
      customCategories,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nakitizi-yedek-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleRestoreJsonBackup = async (file: File) => {
    const text = await file.text();
    const parsed = JSON.parse(text) as {
      profiles?: TrackedProfile[];
      accounts?: Account[];
      transactions?: Transaction[];
      budgets?: BudgetLimit[];
      debts?: DebtRecord[];
      debtRates?: Partial<Record<DebtAssetType, number>>;
      receipts?: Record<string, ReceiptAttachment>;
      settings?: UserSettings;
      customCategories?: CustomCategoriesStore;
    };
    if (!Array.isArray(parsed.accounts) || !Array.isArray(parsed.transactions)) {
      throw new Error('Geçersiz yedek dosyası formatı.');
    }
    const fallbackProf = parsed.profiles?.[0]?.id || resolvedProfileId;
    if (Array.isArray(parsed.profiles) && parsed.profiles.length > 0) {
      setProfiles(parsed.profiles);
      setActiveProfileId(parsed.profiles[0].id);
    }
    setAccounts(parsed.accounts.map((a) => ({ ...a, profileId: a.profileId || fallbackProf })));
    setTransactions(parsed.transactions.map((t) => ({ ...t, profileId: t.profileId || fallbackProf })));
    if (Array.isArray(parsed.budgets)) {
      setBudgets(parsed.budgets.map((b) => ({ ...b, profileId: b.profileId || fallbackProf })));
    }
    if (Array.isArray(parsed.debts)) {
      setDebts(parsed.debts.map((d) => ({ ...d, profileId: d.profileId || fallbackProf })));
    }
    if (parsed.debtRates && typeof parsed.debtRates === 'object') {
      const r = parsed.debtRates;
      setDebtRates({
        TRY: 1,
        USD: r.USD ?? DEFAULT_DEBT_RATES.USD,
        EUR: r.EUR ?? DEFAULT_DEBT_RATES.EUR,
        XAU_GRAM: r.XAU_GRAM ?? DEFAULT_DEBT_RATES.XAU_GRAM,
        XAU_QUARTER: r.XAU_QUARTER ?? DEFAULT_DEBT_RATES.XAU_QUARTER,
        XAU_HALF: r.XAU_HALF ?? DEFAULT_DEBT_RATES.XAU_HALF,
        XAU_FULL: r.XAU_FULL ?? DEFAULT_DEBT_RATES.XAU_FULL,
      });
    }
    if (parsed.receipts && typeof parsed.receipts === 'object') setReceipts(parsed.receipts);
    if (parsed.settings) setSettings(parsed.settings);
    if (parsed.customCategories) setCustomCategories(parsed.customCategories);
  };

  const nonDecemberCount = useMemo(
    () => transactions.filter((tx) => !isDecemberMonth(tx.date)).length,
    [transactions],
  );

  const handlePurgeNonDecemberData = async (): Promise<number> => {
    const { kept, removed } = splitDecemberTransactions(transactions);
    if (removed.length === 0) return 0;
    setTransactions(kept);
    setReceipts((prev) => pruneOrphanedReceipts(prev, kept));
    if (user && authReady) {
      await deleteTransactionsBatchCloud(user.uid, removed);
    }
    return removed.length;
  };

  if (locked) {
    return <PinLockScreen onUnlock={handleUnlockPin} />;
  }

  // Simplified 4-tab structure
  const navItems: { id: ActiveTab; label: string; icon: typeof Home }[] = [
    { id: 'dashboard', label: 'Özet', icon: Home },
    { id: 'transactions', label: 'İşlemler', icon: ListOrdered },
    { id: 'reports', label: 'Raporlar', icon: BarChart3 },
    { id: 'settings', label: 'Ayarlar', icon: Settings },
  ];

  const openNewTxModal = (type: TransactionType, defaultAccountId?: string) => {
    setEditingTx(null);
    setTxModalDefaultType(type);
    setTxModalDefaultAccountId(defaultAccountId);
    setTxModalOpen(true);
  };

  const handleOpenCardStatement = async () => {
    const hasCard = profileAccounts.some((a) => a.accountType === 'card');
    if (!hasCard) {
      const newCard: Account = {
        id: generateSafeId('acc'),
        ownerId,
        profileId: resolvedProfileId,
        name: 'Kredi Kartım',
        accountType: 'card',
        initialBalance: 0,
        institution: 'Kredi Kartı',
      };
      await handleSaveAccount(newCard, true);
    }
    setStatementModalOpen(true);
  };

  const handleQuickProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickProfileName.trim()) return;
    await handleAddProfile(quickProfileName.trim());
    setQuickProfileName('');
    setNewProfileModalOpen(false);
  };

  const openNewDebtModal = () => {
    setEditingDebt(null);
    setDebtModalOpen(true);
  };

  const openEditDebtModal = (debt: DebtRecord) => {
    setEditingDebt(debt);
    setDebtModalOpen(true);
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-56 lg:shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 justify-between sticky top-0 h-screen">
        <div className="space-y-4">
          <div className="px-1">
            <BrandLogo size="md" />
          </div>

          {/* Desktop Tracked Person / Family Profile Switcher */}
          <div className="p-2.5 rounded-2xl bg-indigo-50/70 dark:bg-slate-950 border border-indigo-200/80 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="desktop-profile-select"
                className="text-[11px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5"
              >
                <Users className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Takip Profili</span>
              </label>
              <button
                type="button"
                onClick={() => setNewProfileModalOpen(true)}
                aria-label="Yeni takip profili ekle"
                className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-0.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ekle</span>
              </button>
            </div>
            <select
              id="desktop-profile-select"
              value={resolvedProfileId}
              onChange={(e) => setActiveProfileId(e.target.value)}
              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {profiles.map((prof) => (
                <option key={prof.id} value={prof.id}>
                  {prof.name}
                </option>
              ))}
            </select>
          </div>

          <nav aria-label="Ana Menü" className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full min-h-[42px] px-3 py-2 rounded-xl text-sm font-semibold flex items-center gap-2.5 transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1.5 px-1">
            <label htmlFor="desktop-month-picker" className="block text-xs font-semibold text-slate-500 dark:text-slate-400">
              Aktif Dönem
            </label>
            <input
              id="desktop-month-picker"
              type="month"
              value={selectedMonth}
              onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
              className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <button
            type="button"
            onClick={() => setOcrModalOpen(true)}
            className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-indigo-200 dark:border-slate-700 bg-indigo-50/60 dark:bg-slate-800 hover:bg-indigo-100/70 dark:hover:bg-slate-700 text-indigo-800 dark:text-slate-200 text-xs font-bold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <ScanLine className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span>Fatura Tara (OCR)</span>
          </button>
          <button
            type="button"
            onClick={() => openNewTxModal('expense')}
            className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Hızlı Gider Ekle</span>
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Top Bar */}
        <header className="sticky top-0 z-30 h-13 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3 sm:px-5 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {/* Mobile Logo + Profile Selector */}
            <div className="lg:hidden flex items-center gap-1.5 min-w-0 flex-1">
              <BrandLogo size="sm" showText={false} />
              <select
                aria-label="Takip edilen kişi veya aile seçin"
                value={resolvedProfileId}
                onChange={(e) => setActiveProfileId(e.target.value)}
                className="min-h-[38px] max-w-[210px] w-full px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-slate-100 truncate"
              >
                {profiles.map((prof) => (
                  <option key={prof.id} value={prof.id}>
                    {prof.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setNewProfileModalOpen(true)}
                aria-label="Yeni profil ekle"
                className="min-h-[38px] min-w-[38px] rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800 flex items-center justify-center shrink-0"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            <span className="hidden lg:inline text-sm font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
              {navItems.find((n) => n.id === activeTab)?.label}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton variant="header" />

            <button
              type="button"
              onClick={() => setMasked((m) => !m)}
              aria-label={masked ? 'Bakiyeleri göster' : 'Bakiyeleri gizle'}
              className="min-h-[38px] min-w-[38px] rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center"
            >
              {masked ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() =>
                handleUpdateSettings({
                  ...settings,
                  theme: settings.theme === 'dark' ? 'light' : 'dark',
                })
              }
              aria-label={settings.theme === 'dark' ? 'Açık moda geç' : 'Koyu moda geç'}
              className="min-h-[38px] min-w-[38px] rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center"
            >
              {settings.theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
          </div>
        </header>

        <OfflineIndicator />

        {/* Toast Alert for Newly Exceeded Limit */}
        {toastAlert && (
          <div
            role="alert"
            className="mx-4 sm:mx-6 mt-4 p-3.5 rounded-xl bg-rose-600 text-white text-xs sm:text-sm font-semibold flex items-center justify-between gap-3 shadow-md"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{toastAlert}</span>
            </div>
            <button
              type="button"
              onClick={() => setToastAlert(null)}
              aria-label="Uyarıyı kapat"
              className="min-h-[32px] min-w-[32px] rounded-lg hover:bg-rose-700 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Viewport Content (Expansive Workspace) */}
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-2.5 py-2.5 sm:px-5 sm:py-4 pb-22 lg:pb-6">
          {activeTab === 'dashboard' && (
            <DashboardView
              profileName={activeProfileName}
              selectedMonth={selectedMonth}
              onChangeMonth={setSelectedMonth}
              trackingMode={trackingMode}
              onChangeTrackingMode={setTrackingMode}
              accounts={profileAccounts}
              transactions={profileTransactions}
              debts={profileDebts}
              summary={monthlySummary}
              totalRemainingCash={totalRemainingCash}
              currency={settings.currency}
              masked={masked}
              onAddIncome={(accId) => openNewTxModal('income', accId)}
              onAddExpense={(accId) => openNewTxModal('expense', accId)}
              onAddDebt={openNewDebtModal}
              onEditDebt={openEditDebtModal}
              onSaveDebt={handleSaveDebt}
              onDeleteDebt={handleDeleteDebt}
              onOpenOcr={() => setOcrModalOpen(true)}
              onOpenCardStatement={handleOpenCardStatement}
              onApplySavingsInterest={handleApplySavingsInterest}
              onToggleBillStatus={handleToggleBillStatus}
              onViewReceipt={handleViewReceipt}
              onNavigateTab={(tab) => setActiveTab(tab)}
            />
          )}

          <Suspense fallback={<div className="p-4 text-xs font-medium text-slate-500">Yükleniyor...</div>}>
            {activeTab === 'transactions' && (
              <TransactionsView
                profileName={activeProfileName}
                selectedMonth={selectedMonth}
                onChangeMonth={setSelectedMonth}
                trackingMode={trackingMode}
                onChangeTrackingMode={setTrackingMode}
                transactions={profileTransactions}
                accounts={profileAccounts}
                debts={profileDebts}
                expenseCategories={expenseCategories}
                incomeCategories={incomeCategories}
                currency={settings.currency}
                masked={masked}
                onAddIncome={(accId) => openNewTxModal('income', accId)}
                onAddExpense={(accId) => openNewTxModal('expense', accId)}
                onAddDebt={openNewDebtModal}
                onEditDebt={openEditDebtModal}
                onSaveDebt={handleSaveDebt}
                onDeleteDebt={handleDeleteDebt}
                onOpenOcr={() => setOcrModalOpen(true)}
                onOpenCardStatement={handleOpenCardStatement}
                onApplySavingsInterest={handleApplySavingsInterest}
                onEdit={(tx) => {
                  setEditingTx(tx);
                  setTxModalDefaultType(tx.type);
                  setTxModalDefaultAccountId(tx.accountId);
                  setTxModalOpen(true);
                }}
                onDelete={handleDeleteTransaction}
                onToggleBillStatus={handleToggleBillStatus}
                onViewReceipt={handleViewReceipt}
              />
            )}

            {activeTab === 'reports' && (
              <ReportsView
                profileName={activeProfileName}
                selectedMonth={selectedMonth}
                onChangeMonth={setSelectedMonth}
                trackingMode={trackingMode}
                onChangeTrackingMode={setTrackingMode}
                accounts={profileAccounts}
                transactions={profileTransactions}
                debts={profileDebts}
                currency={settings.currency}
                masked={masked}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsAndSecurityView
                user={user}
                cloudLoading={cloudLoading}
                cloudError={cloudError}
                backups={backups}
                settings={settings}
                profiles={profiles}
                activeProfileId={resolvedProfileId}
                selectedMonth={selectedMonth}
                onChangeMonth={setSelectedMonth}
                accounts={profileAccounts}
                transactions={profileTransactions}
                budgets={profileBudgets}
                alerts={alerts}
                expenseCategories={expenseCategories}
                customCategories={customCategories}
                onRemoveCustomCategory={handleRemoveCustomCategory}
                masked={masked}
                onSelectProfile={setActiveProfileId}
                onAddProfile={handleAddProfile}
                onRenameProfile={handleRenameProfile}
                onDeleteProfile={handleDeleteProfile}
                onToggleMasked={() => setMasked((m) => !m)}
                onUpdateSettings={handleUpdateSettings}
                onSignInGoogle={handleSignInGoogle}
                onSignOutGoogle={handleSignOutGoogle}
                onSyncBackupNow={handleSyncBackupNow}
                onSaveAccount={handleSaveAccount}
                onDeleteAccount={handleDeleteAccount}
                onSaveBudget={handleSaveBudget}
                onDeleteBudget={handleDeleteBudget}
                onSetPin={handleSetPin}
                onDisablePin={handleDisablePin}
                onExportJsonBackup={handleExportJsonBackup}
                onRestoreJsonBackup={handleRestoreJsonBackup}
                nonDecemberCount={nonDecemberCount}
                onPurgeNonDecemberData={handlePurgeNonDecemberData}
                debts={profileDebts}
                debtRates={debtRates}
                onUpdateDebtRates={setDebtRates}
                onAddDebt={openNewDebtModal}
                onEditDebt={openEditDebtModal}
                onSaveDebt={handleSaveDebt}
                onDeleteDebt={handleDeleteDebt}
              />
            )}
          </Suspense>
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (4 crisp items, <= 15% sticky height) */}
      <nav
        aria-label="Mobil Alt Menü"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 pb-safe bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 grid grid-cols-4 items-center"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                isActive
                  ? 'text-indigo-600 dark:text-indigo-400 font-bold'
                  : 'text-slate-500 dark:text-slate-400 font-medium'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[11px] tracking-tight whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Lazy-Loaded Modals */}
      <Suspense fallback={null}>
        {txModalOpen && (
          <TransactionModal
            isOpen={txModalOpen}
            initialData={editingTx}
            defaultType={txModalDefaultType}
            defaultAccountId={txModalDefaultAccountId}
            accounts={profileAccounts}
            expenseCategories={expenseCategories}
            incomeCategories={incomeCategories}
            ownerId={ownerId}
            profileId={resolvedProfileId}
            onAddCustomCategory={handleAddCustomCategory}
            onClose={() => {
              setTxModalOpen(false);
              setEditingTx(null);
              setTxModalDefaultAccountId(undefined);
            }}
            onSave={handleSaveTransaction}
          />
        )}

        {statementModalOpen && (
          <CardStatementModal
            isOpen={statementModalOpen}
            cardAccounts={profileAccounts.filter((a) => a.accountType === 'card')}
            expenseCategories={expenseCategories}
            incomeCategories={incomeCategories}
            ownerId={ownerId}
            profileId={resolvedProfileId}
            defaultMonth={selectedMonth}
            currency={settings.currency}
            onClose={() => setStatementModalOpen(false)}
            onImportTransactions={handleSaveTransactionsBatch}
          />
        )}

        {debtModalOpen && (
          <DebtModal
            isOpen={debtModalOpen}
            initialData={editingDebt}
            ownerId={ownerId}
            profileId={resolvedProfileId}
            currency={settings.currency}
            defaultRates={debtRates}
            onClose={() => {
              setDebtModalOpen(false);
              setEditingDebt(null);
            }}
            onSave={handleSaveDebt}
          />
        )}

        {ocrModalOpen && (
          <div
            className="fixed inset-0 z-50 bg-slate-950/65 flex items-end sm:items-center justify-center p-0 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Fatura ve Dekont Tarama"
          >
            <div className="w-full sm:max-w-4xl bg-slate-50 dark:bg-slate-950 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl max-h-[92vh] flex flex-col shadow-2xl">
              <div className="flex items-center justify-between px-5 py-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-t-2xl">
                <div>
                  <p className="text-xs font-semibold text-teal-600 dark:text-teal-400">{activeProfileName}</p>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                    Akıllı Fatura & Dekont Tarama (OCR)
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setOcrModalOpen(false)}
                  aria-label="OCR tarayıcıyı kapat"
                  className="min-h-[44px] min-w-[44px] rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-4 sm:p-5 overflow-y-auto flex-1">
                <OcrScannerView
                  accounts={profileAccounts}
                  expenseCategories={expenseCategories}
                  incomeCategories={incomeCategories}
                  ownerId={ownerId}
                  profileId={resolvedProfileId}
                  profileName={activeProfileName}
                  onAddCustomCategory={handleAddCustomCategory}
                  onSaveTransaction={handleSaveTransaction}
                  onScanComplete={() => {}}
                  onClose={() => setOcrModalOpen(false)}
                />
              </div>
            </div>
          </div>
        )}

        {(previewReceipt || previewLoading) && (
          <ReceiptPreviewModal
            receipt={previewReceipt}
            loading={previewLoading}
            onClose={() => setPreviewReceipt(null)}
          />
        )}
      </Suspense>

      {/* Quick Add Profile Modal */}
      {newProfileModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Yeni Takip Profili Ekle"
        >
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Yeni Takip Profili Oluştur
              </h2>
              <button
                type="button"
                onClick={() => setNewProfileModalOpen(false)}
                aria-label="Kapat"
                className="min-h-[38px] min-w-[38px] rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Örn: &ldquo;Yılmaz Ailesi Aylık Takip&rdquo; veya &ldquo;Kişisel Hesabım&rdquo;. Her profilin hesapları ve raporları ayrı tutulur.
            </p>
            <form onSubmit={handleQuickProfileSubmit} className="space-y-3">
              <input
                type="text"
                value={quickProfileName}
                onChange={(e) => setQuickProfileName(e.target.value)}
                placeholder="Kişi veya Aile Takip Adı"
                aria-label="Yeni profil adı"
                maxLength={80}
                required
                autoFocus
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm"
              />
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setNewProfileModalOpen(false)}
                  className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  className="flex-1 min-h-[44px] rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold"
                >
                  Oluştur ve Geç
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
