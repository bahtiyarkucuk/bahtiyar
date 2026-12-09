import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BatteryCharging,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  Cloud,
  CloudUpload,
  Coins,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Landmark,
  Lock,
  LogOut,
  Moon,
  Palette,
  Percent,
  PiggyBank,
  Plus,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sun,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import type { User } from '../firebase';
import {
  ACCOUNT_TYPE_LABELS,
  DEBT_ASSET_LABELS,
  DEFAULT_DEBT_RATES,
  type Account,
  type AccountType,
  type BackupLog,
  type BudgetLimit,
  type CurrencyCode,
  type DebtAssetType,
  type DebtRecord,
  type SpendingAlert,
  type TrackedProfile,
  type Transaction,
  type TransactionType,
  type UserSettings,
} from '../types/finance';
import {
  computeAccountBalance,
  computeCategoryBreakdown,
  computeDebtMetrics,
  computeDebtPortfolioSummary,
  computeInterestProjection,
  computeMonthlySummary,
  formatAssetQuantity,
  formatCurrency,
} from '../utils/finance';
import { generateSafeId } from '../utils/security';

type SettingsSection = 'profiles' | 'accounts' | 'limits' | 'debts' | 'cloud';

interface CustomCategoriesStore {
  expense: string[];
  income: string[];
}

interface SettingsAndSecurityViewProps {
  user: User | null;
  cloudLoading: boolean;
  cloudError: string | null;
  backups: BackupLog[];
  settings: UserSettings;
  profiles: TrackedProfile[];
  activeProfileId: string;
  selectedMonth: string;
  onChangeMonth: (monthKey: string) => void;
  accounts: Account[];
  transactions: Transaction[];
  budgets: BudgetLimit[];
  alerts: SpendingAlert[];
  expenseCategories: string[];
  customCategories: CustomCategoriesStore;
  onRemoveCustomCategory: (txType: TransactionType, categoryName: string) => void;
  masked: boolean;
  onSelectProfile: (profileId: string) => void;
  onAddProfile: (name: string) => Promise<void> | void;
  onRenameProfile: (profileId: string, name: string) => Promise<void> | void;
  onDeleteProfile: (profileId: string) => Promise<void> | void;
  onToggleMasked: () => void;
  onUpdateSettings: (next: UserSettings) => Promise<void> | void;
  onSignInGoogle: () => Promise<void>;
  onSignOutGoogle: () => Promise<void>;
  onSyncBackupNow: () => Promise<void>;
  onSaveAccount: (acc: Account, isNew: boolean) => Promise<void> | void;
  onDeleteAccount: (accountId: string) => Promise<void> | void;
  onSaveBudget: (budget: BudgetLimit, isNew: boolean) => Promise<void> | void;
  onDeleteBudget: (budgetId: string) => Promise<void> | void;
  onSetPin: (pin: string) => Promise<void>;
  onDisablePin: () => Promise<void>;
  onExportJsonBackup: () => void;
  onRestoreJsonBackup: (file: File) => Promise<void>;
  nonDecemberCount: number;
  onPurgeNonDecemberData: () => Promise<number>;
  debts: DebtRecord[];
  debtRates: Record<DebtAssetType, number>;
  onUpdateDebtRates: (rates: Record<DebtAssetType, number>) => void;
  onAddDebt: () => void;
  onEditDebt: (debt: DebtRecord) => void;
  onSaveDebt: (debt: DebtRecord) => Promise<void> | void;
  onDeleteDebt: (debtId: string) => Promise<void> | void;
}

const RATE_PRESETS = [31, 35, 40, 45] as const;
const ADMIN_DEBT_ASSET_KEYS: DebtAssetType[] = [
  'USD',
  'EUR',
  'XAU_GRAM',
  'XAU_QUARTER',
  'XAU_HALF',
  'XAU_FULL',
];

export function SettingsAndSecurityView({
  user,
  cloudLoading,
  cloudError,
  backups,
  settings,
  profiles,
  activeProfileId,
  selectedMonth,
  onChangeMonth,
  accounts,
  transactions,
  budgets,
  alerts,
  expenseCategories,
  customCategories,
  onRemoveCustomCategory,
  masked,
  onSelectProfile,
  onAddProfile,
  onRenameProfile,
  onDeleteProfile,
  onToggleMasked,
  onUpdateSettings,
  onSignInGoogle,
  onSignOutGoogle,
  onSyncBackupNow,
  onSaveAccount,
  onDeleteAccount,
  onSaveBudget,
  onDeleteBudget,
  onSetPin,
  onDisablePin,
  onExportJsonBackup,
  onRestoreJsonBackup,
  nonDecemberCount,
  onPurgeNonDecemberData,
  debts,
  debtRates,
  onUpdateDebtRates,
  onAddDebt,
  onEditDebt,
  onSaveDebt,
  onDeleteDebt,
}: SettingsAndSecurityViewProps) {
  const [section, setSection] = useState<SettingsSection>('profiles');

  // Profile form state
  const [newProfileName, setNewProfileName] = useState('');
  const [editingProfileId, setEditingProfileId] = useState<string | null>(null);
  const [editingProfileName, setEditingProfileName] = useState('');

  // Savings rate configurator state
  const savingsAccounts = useMemo(
    () => accounts.filter((a) => a.accountType === 'savings'),
    [accounts],
  );
  const [selectedSavingsId, setSelectedSavingsId] = useState<string>(
    () => savingsAccounts[0]?.id ?? '',
  );
  const targetSavingsAccount = useMemo(
    () => savingsAccounts.find((a) => a.id === selectedSavingsId) ?? savingsAccounts[0],
    [savingsAccounts, selectedSavingsId],
  );
  const activeSavingsRate = targetSavingsAccount?.interestRate ?? 31;
  const [savingsRateInput, setSavingsRateInput] = useState<string>(String(activeSavingsRate));
  const [savingsRateMsg, setSavingsRateMsg] = useState<string | null>(null);
  const [savingRate, setSavingRate] = useState(false);

  useEffect(() => {
    if (targetSavingsAccount) {
      setSelectedSavingsId(targetSavingsAccount.id);
      setSavingsRateInput(String(targetSavingsAccount.interestRate ?? 31));
    } else {
      setSavingsRateInput('31');
    }
  }, [targetSavingsAccount?.id, targetSavingsAccount?.interestRate, targetSavingsAccount]);

  // Account inline edit state
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);
  const [editAccName, setEditAccName] = useState('');
  const [editAccInstitution, setEditAccInstitution] = useState('');
  const [editAccInitial, setEditAccInitial] = useState('0');
  const [editAccRate, setEditAccRate] = useState('31');

  // Add Account state
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<AccountType>('bank');
  const [accInstitution, setAccInstitution] = useState('');
  const [accInitial, setAccInitial] = useState('0');
  const [accInterestRate, setAccInterestRate] = useState('31');
  const [accountMsg, setAccountMsg] = useState<string | null>(null);

  // Add Budget Limit state
  const [bgtCategory, setBgtCategory] = useState<string>('Market');
  const [bgtLimit, setBgtLimit] = useState('5000');
  const [bgtThreshold, setBgtThreshold] = useState('80');

  // Global limit
  const [globalLimitInput, setGlobalLimitInput] = useState(String(settings.monthlyGlobalLimit));
  useEffect(() => {
    setGlobalLimitInput(String(settings.monthlyGlobalLimit));
  }, [settings.monthlyGlobalLimit]);

  // PIN & System feedback state
  const [newPin, setNewPin] = useState('');
  const [pinMsg, setPinMsg] = useState<string | null>(null);
  const [notifStatus, setNotifStatus] = useState<string | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [confirmPurge, setConfirmPurge] = useState(false);
  const [purging, setPurging] = useState(false);

  // Debt Admin state
  const [debtAdminFilter, setDebtAdminFilter] = useState<'all' | 'open' | 'closed'>('all');
  const [rateDraft, setRateDraft] = useState<Record<DebtAssetType, string>>(() => ({
    USD: String(debtRates.USD ?? DEFAULT_DEBT_RATES.USD),
    EUR: String(debtRates.EUR ?? DEFAULT_DEBT_RATES.EUR),
    XAU_GRAM: String(debtRates.XAU_GRAM ?? DEFAULT_DEBT_RATES.XAU_GRAM),
    XAU_QUARTER: String(debtRates.XAU_QUARTER ?? DEFAULT_DEBT_RATES.XAU_QUARTER),
    XAU_HALF: String(debtRates.XAU_HALF ?? DEFAULT_DEBT_RATES.XAU_HALF),
    XAU_FULL: String(debtRates.XAU_FULL ?? DEFAULT_DEBT_RATES.XAU_FULL),
    TRY: '1',
  }));
  const [rateSavedMsg, setRateSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    setRateDraft({
      USD: String(debtRates.USD ?? DEFAULT_DEBT_RATES.USD),
      EUR: String(debtRates.EUR ?? DEFAULT_DEBT_RATES.EUR),
      XAU_GRAM: String(debtRates.XAU_GRAM ?? DEFAULT_DEBT_RATES.XAU_GRAM),
      XAU_QUARTER: String(debtRates.XAU_QUARTER ?? DEFAULT_DEBT_RATES.XAU_QUARTER),
      XAU_HALF: String(debtRates.XAU_HALF ?? DEFAULT_DEBT_RATES.XAU_HALF),
      XAU_FULL: String(debtRates.XAU_FULL ?? DEFAULT_DEBT_RATES.XAU_FULL),
      TRY: '1',
    });
  }, [debtRates]);

  const ownerId = user?.uid ?? 'local';
  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? profiles[0];

  const debtPortfolioSummary = useMemo(() => computeDebtPortfolioSummary(debts), [debts]);
  const filteredAdminDebts = useMemo(() => {
    return debts.filter((d) => {
      if (debtAdminFilter === 'open') return d.status !== 'closed';
      if (debtAdminFilter === 'closed') return d.status === 'closed';
      return true;
    });
  }, [debts, debtAdminFilter]);

  const monthlySummary = useMemo(
    () => computeMonthlySummary(transactions, selectedMonth),
    [transactions, selectedMonth],
  );

  const categorySpendMap = useMemo(() => {
    const items = computeCategoryBreakdown(transactions, selectedMonth, 'expense', true);
    const map = new Map<string, number>();
    for (const item of items) {
      map.set(item.category, item.amount);
    }
    return map;
  }, [transactions, selectedMonth]);

  const parsedSavingsRate = Math.min(
    200,
    Math.max(0, Number(savingsRateInput.replace(',', '.')) || 0),
  );
  const currentSavingsBalance = useMemo(
    () =>
      targetSavingsAccount
        ? Math.max(0, computeAccountBalance(targetSavingsAccount, transactions))
        : 0,
    [targetSavingsAccount, transactions],
  );
  const ratePreviewProjection = useMemo(
    () =>
      computeInterestProjection({
        principal: currentSavingsBalance > 0 ? currentSavingsBalance : 30000,
        annualRate: parsedSavingsRate,
        days: 30,
        withholdingRate: 0,
      }),
    [currentSavingsBalance, parsedSavingsRate],
  );

  const handleCreateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProfileName.trim()) return;
    await onAddProfile(newProfileName.trim());
    setNewProfileName('');
  };

  const handleSaveProfileRename = async (profileId: string) => {
    if (!editingProfileName.trim()) return;
    await onRenameProfile(profileId, editingProfileName.trim());
    setEditingProfileId(null);
    setEditingProfileName('');
  };

  const handleSaveSavingsRate = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = Number(savingsRateInput.replace(',', '.'));
    if (!Number.isFinite(raw) || raw < 0 || raw > 200) {
      setSavingsRateMsg('Lütfen %0 ile %200 arasında geçerli bir yıllık faiz oranı girin.');
      return;
    }
    const cleanRate = Math.round(raw * 100) / 100;
    setSavingRate(true);
    setSavingsRateMsg(null);
    try {
      if (targetSavingsAccount) {
        const cleanedInstitution = (targetSavingsAccount.institution || 'Günlük Vadeli')
          .replace(/\s*\(%\d+(?:[.,]\d+)?\)/g, '')
          .trim() || 'Günlük Vadeli';
        await onSaveAccount(
          {
            ...targetSavingsAccount,
            institution: cleanedInstitution,
            interestRate: cleanRate,
          },
          false,
        );
        setSavingsRateMsg(
          `${targetSavingsAccount.name} için yıllık faiz oranı %${cleanRate} olarak güncellendi.`,
        );
      } else {
        const createdSavings: Account = {
          id: generateSafeId('acc'),
          ownerId,
          profileId: activeProfileId,
          name: 'Birikim Hesabı',
          accountType: 'savings',
          initialBalance: 0,
          institution: 'Genel',
          interestRate: cleanRate,
        };
        await onSaveAccount(createdSavings, true);
        setSelectedSavingsId(createdSavings.id);
        setSavingsRateMsg(
          `Birikim Hesabı oluşturuldu ve yıllık faiz oranı %${cleanRate} olarak ayarlandı.`,
        );
      }
    } finally {
      setSavingRate(false);
    }
  };

  const handleStartEditAccount = (acc: Account) => {
    setEditingAccountId(acc.id);
    setEditAccName(acc.name);
    setEditAccInstitution(acc.institution || '');
    setEditAccInitial(String(acc.initialBalance));
    setEditAccRate(String(acc.interestRate ?? 31));
    setAccountMsg(null);
  };

  const handleSaveEditedAccount = async (acc: Account) => {
    const cleanName = editAccName.trim().slice(0, 60);
    if (!cleanName) return;
    const parsedInitial = Number(editAccInitial.replace(',', '.'));
    const parsedRate = Number(editAccRate.replace(',', '.'));
    const updated: Account = {
      ...acc,
      name: cleanName,
      institution: editAccInstitution.trim().slice(0, 60),
      initialBalance: Number.isFinite(parsedInitial) ? parsedInitial : acc.initialBalance,
      ...(acc.accountType === 'savings'
        ? {
            interestRate:
              Number.isFinite(parsedRate) && parsedRate >= 0 && parsedRate <= 200
                ? Math.round(parsedRate * 100) / 100
                : (acc.interestRate ?? 31),
          }
        : {}),
    };
    await onSaveAccount(updated, false);
    setEditingAccountId(null);
    setAccountMsg(`${updated.name} bilgileri güncellendi.`);
  };

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accName.trim()) return;
    const parsedRate = Number(accInterestRate.replace(',', '.'));
    const safeRate =
      Number.isFinite(parsedRate) && parsedRate >= 0 && parsedRate <= 200
        ? Math.round(parsedRate * 100) / 100
        : 31;
    const acc: Account = {
      id: generateSafeId('acc'),
      ownerId,
      profileId: activeProfileId,
      name: accName.trim().slice(0, 60),
      accountType: accType,
      initialBalance: Number(accInitial.replace(',', '.')) || 0,
      institution: accInstitution.trim().slice(0, 60),
      ...(accType === 'savings' ? { interestRate: safeRate } : {}),
    };
    await onSaveAccount(acc, true);
    setAccName('');
    setAccInstitution('');
    setAccInitial('0');
    setAccInterestRate('31');
    setAccountMsg(`${acc.name} hesabı eklendi.`);
  };

  const handleAddOrUpdateBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const limitNum = Number(bgtLimit.replace(',', '.'));
    if (!Number.isFinite(limitNum) || limitNum <= 0) return;

    const existing = budgets.find((b) => b.category === bgtCategory);
    const budget: BudgetLimit = {
      id: existing?.id ?? generateSafeId('bgt'),
      ownerId,
      profileId: activeProfileId,
      category: bgtCategory,
      monthlyLimit: Math.round(limitNum * 100) / 100,
      alertThreshold: Math.min(100, Math.max(10, Number(bgtThreshold) || 80)),
    };
    await onSaveBudget(budget, !existing);
    setNotifStatus(`${bgtCategory} için aylık limit güncellendi.`);
  };

  const handleSaveGlobalLimit = async () => {
    const val = Math.max(0, Number(globalLimitInput.replace(',', '.')) || 0);
    await onUpdateSettings({ ...settings, monthlyGlobalLimit: val });
    setNotifStatus('Aylık genel harcama limiti güncellendi.');
  };

  const handleRequestBrowserNotifications = async () => {
    if (typeof Notification === 'undefined') {
      setNotifStatus('Bu tarayıcı bildirim özelliğini desteklemiyor; uygulama içi uyarılar aktif.');
      return;
    }
    const perm = await Notification.requestPermission();
    setNotifStatus(
      perm === 'granted'
        ? 'Tarayıcı bildirimleri etkinleştirildi. Limit aşımında anlık uyarı alacaksınız.'
        : 'Bildirim izni verilmedi. Uygulama içi görsel uyarılar çalışmaya devam edecek.',
    );
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(newPin)) {
      setPinMsg('Lütfen tam 4 rakamdan oluşan bir PIN girin.');
      return;
    }
    await onSetPin(newPin);
    setNewPin('');
    setPinMsg('4 haneli güvenlik PIN kilidi etkinleştirildi.');
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await onRestoreJsonBackup(file);
      setBackupMsg('Yedek dosyası başarıyla geri yüklendi.');
    } catch (err) {
      setBackupMsg(err instanceof Error ? err.message : 'Yedek geri yüklenemedi.');
    }
  };

  const handleSaveDebtRates = (e: React.FormEvent) => {
    e.preventDefault();
    const nextRates: Record<DebtAssetType, number> = { ...DEFAULT_DEBT_RATES };
    for (const key of ADMIN_DEBT_ASSET_KEYS) {
      const parsed = Number((rateDraft[key] || '').replace(',', '.'));
      nextRates[key] =
        Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 100) / 100 : DEFAULT_DEBT_RATES[key];
    }
    nextRates.TRY = 1;
    onUpdateDebtRates(nextRates);
    setRateSavedMsg('Varsayılan döviz ve altın bozdurma kurları güncellendi.');
  };

  const handleToggleAdminDebtStatus = async (debt: DebtRecord) => {
    const isClosed = debt.status === 'closed';
    const todayIso = new Date().toISOString().slice(0, 10);
    await onSaveDebt({
      ...debt,
      status: isClosed ? 'open' : 'closed',
      paidQuantity: isClosed ? 0 : debt.quantity,
      closedAt: isClosed ? '' : todayIso,
    });
  };

  const tabs: {
    id: SettingsSection;
    label: string;
    icon: typeof Users;
    activeClass: string;
  }[] = [
    {
      id: 'profiles',
      label: 'Profiller',
      icon: Users,
      activeClass: 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/20',
    },
    {
      id: 'accounts',
      label: 'Hesaplar',
      icon: Landmark,
      activeClass: 'bg-sky-600 text-white shadow-sm shadow-sky-600/20',
    },
    {
      id: 'limits',
      label: 'Limitler',
      icon: Bell,
      activeClass: 'bg-amber-500 text-white shadow-sm shadow-amber-500/20',
    },
    {
      id: 'debts',
      label: 'Borçlar',
      icon: Coins,
      activeClass: 'bg-amber-600 text-white shadow-sm shadow-amber-600/20',
    },
    {
      id: 'cloud',
      label: 'Sistem',
      icon: SlidersHorizontal,
      activeClass: 'bg-teal-600 text-white shadow-sm shadow-teal-600/20',
    },
  ];

  const globalRatio =
    settings.monthlyGlobalLimit > 0
      ? Math.min(100, Math.round((monthlySummary.totalExpense / settings.monthlyGlobalLimit) * 100))
      : 0;
  const globalExceeded =
    settings.monthlyGlobalLimit > 0 && monthlySummary.totalExpense > settings.monthlyGlobalLimit;

  const totalCustomCategories = customCategories.expense.length + customCategories.income.length;

  return (
    <div className="space-y-3">
      {/* Yönetim Özeti Başlığı + Dönem Seçimi + Kompakt Durum Kartları */}
      <section
        aria-label="Takip Bilgisi ve Yönetim Özeti"
        className="p-3 sm:p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2 flex-nowrap">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <SlidersHorizontal className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 leading-none mb-0.5">
                Nakitİzi Yönetim Merkezi
              </p>
              <h1 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 truncate">
                {activeProfile?.name || 'Kişisel Bütçe'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <label
              htmlFor="settings-month-picker"
              className="hidden sm:inline-flex items-center gap-1 text-xs font-bold text-slate-600 dark:text-slate-300"
            >
              <Calendar className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>Dönem</span>
            </label>
            <input
              id="settings-month-picker"
              type="month"
              aria-label="Dönem seçin"
              value={selectedMonth}
              onChange={(e) => e.target.value && onChangeMonth(e.target.value)}
              className="min-h-[34px] sm:min-h-[36px] w-[132px] sm:w-auto px-2.5 py-1 rounded-xl bg-slate-50/70 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-mono font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        {/* Hızlı Durum Göstergeleri */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
          <button
            type="button"
            onClick={() => setSection('profiles')}
            className="text-left px-2.5 py-2 rounded-xl bg-indigo-50/45 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-900/60 hover:border-indigo-300 transition-colors"
          >
            <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              Profiller & Hesap
            </p>
            <p className="text-xs sm:text-sm font-extrabold text-indigo-950 dark:text-slate-100 mt-0.5 truncate">
              {profiles.length} Profil · {accounts.length} Hesap
            </p>
          </button>

          <button
            type="button"
            onClick={() => setSection('accounts')}
            className="text-left px-2.5 py-2 rounded-xl bg-teal-50/45 dark:bg-teal-950/30 border border-teal-200/70 dark:border-teal-900/60 hover:border-teal-400 transition-colors"
          >
            <p className="text-[10px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400">
              Birikim Faiz Oranı
            </p>
            <p className="text-xs sm:text-sm font-extrabold font-mono text-teal-950 dark:text-teal-200 mt-0.5">
              Yıllık %{activeSavingsRate}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setSection('limits')}
            className="text-left px-2.5 py-2 rounded-xl bg-amber-50/45 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/60 hover:border-amber-400 transition-colors"
          >
            <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
              Aylık Genel Limit
            </p>
            <p className="text-xs sm:text-sm font-extrabold font-mono text-amber-950 dark:text-amber-200 mt-0.5 truncate">
              {settings.monthlyGlobalLimit > 0
                ? formatCurrency(settings.monthlyGlobalLimit, settings.currency, masked)
                : 'Limitsiz'}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setSection('debts')}
            className="text-left px-2.5 py-2 rounded-xl bg-amber-50/55 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60 hover:border-amber-400 transition-colors"
          >
            <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
              Açık Borçlar ({debtPortfolioSummary.openCount})
            </p>
            <p className="text-xs sm:text-sm font-extrabold font-mono text-amber-950 dark:text-amber-200 mt-0.5 truncate">
              {formatCurrency(debtPortfolioSummary.totalRemainingTry, settings.currency, masked)}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setSection('cloud')}
            className="col-span-2 lg:col-span-1 text-left px-2.5 py-2 rounded-xl bg-slate-50/80 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-slate-300 transition-colors"
          >
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Güvenlik & Bulut
            </p>
            <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
              {settings.pinEnabled ? 'PIN Açık' : 'PIN Kapalı'} · {user ? 'Bulut Bağlı' : 'Yerel'}
            </p>
          </button>
        </div>
      </section>

      {/* Renkli Yönetim Sekmeleri (Tek Sıra) */}
      <div
        role="tablist"
        aria-label="Ayar kategorileri"
        className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs"
      >
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = section === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSection(t.id)}
              className={`min-h-[34px] px-1 sm:px-2.5 py-1 rounded-lg text-[10px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all whitespace-nowrap ${
                active
                  ? t.activeClass
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. Takip Profilleri */}
      {section === 'profiles' && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-indigo-200/90 dark:border-slate-800 overflow-hidden shadow-xs">
          <div className="px-4 py-3 bg-indigo-50/85 dark:bg-slate-900/80 border-b border-indigo-100 dark:border-slate-800 flex items-center gap-2.5">
            <span className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <Users className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-indigo-950 dark:text-slate-100">
                Takip Edilen Kişi / Aile Profilleri
              </h2>
              <p className="text-[11px] font-medium text-indigo-700/80 dark:text-slate-400">
                Kişisel, aile veya ek bütçe defterlerini ayrı hesaplar ve limitlerle yönetin.
              </p>
            </div>
          </div>

          <div className="p-4 sm:p-5 space-y-4">
            <div className="space-y-2.5">
              {profiles.map((prof) => {
                const isSelected = prof.id === activeProfileId;
                const isEditing = editingProfileId === prof.id;
                return (
                  <div
                    key={prof.id}
                    className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isSelected
                        ? 'bg-indigo-50/60 dark:bg-indigo-950/30 border-indigo-400 dark:border-indigo-700'
                        : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    {isEditing ? (
                      <div className="flex items-center gap-2 flex-1">
                        <input
                          type="text"
                          value={editingProfileName}
                          onChange={(e) => setEditingProfileName(e.target.value)}
                          maxLength={80}
                          aria-label="Profil adını düzenle"
                          className="flex-1 min-h-[40px] px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveProfileRename(prof.id)}
                          className="min-h-[40px] px-3 rounded-lg bg-indigo-600 text-white text-xs font-semibold flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Kaydet</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingProfileId(null)}
                          aria-label="Düzenlemeyi iptal et"
                          className="min-h-[40px] min-w-[40px] rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 flex items-center justify-center"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                            {prof.name}
                          </p>
                          {isSelected && (
                            <span className="px-2 py-0.5 rounded-md bg-indigo-600 text-white text-[10px] font-bold">
                              Aktif
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {isSelected
                            ? `${accounts.length} hesap · ${transactions.length} işlem kaydı aktif`
                            : 'Bu deftere geçmek için yanındaki düğmeye dokunun'}
                        </p>
                      </div>
                    )}

                    {!isEditing && (
                      <div className="flex items-center gap-2 shrink-0">
                        {!isSelected && (
                          <button
                            type="button"
                            onClick={() => onSelectProfile(prof.id)}
                            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold whitespace-nowrap"
                          >
                            Bu Profile Geç
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingProfileId(prof.id);
                            setEditingProfileName(prof.name);
                          }}
                          aria-label={`${prof.name} profilini yeniden adlandır`}
                          className="min-h-[38px] min-w-[38px] rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 flex items-center justify-center"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        {profiles.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onDeleteProfile(prof.id)}
                            aria-label={`${prof.name} profilini sil`}
                            className="min-h-[38px] min-w-[38px] rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 flex items-center justify-center"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <form
              onSubmit={handleCreateProfile}
              className="flex flex-col sm:flex-row sm:items-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800"
            >
              <div className="flex-1">
                <label
                  htmlFor="new-profile-name"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Yeni Takip Profili Adı
                </label>
                <input
                  id="new-profile-name"
                  type="text"
                  value={newProfileName}
                  onChange={(e) => setNewProfileName(e.target.value)}
                  placeholder="Örn. Yılmaz Ailesi Aylık Takip"
                  maxLength={80}
                  required
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm"
                />
              </div>
              <button
                type="submit"
                className="min-h-[42px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Profil Ekle</span>
              </button>
            </form>
          </div>
        </section>
      )}

      {/* 2. Hesaplar & Birikim Faiz Oranı */}
      {section === 'accounts' && (
        <div className="space-y-4">
          {/* Özel Birikim Faiz Oranı Tanımlama Alanı */}
          <section
            aria-label="Birikim Hesabı Faiz Oranı Ayarı"
            className="rounded-2xl bg-white dark:bg-slate-900 border border-teal-300/90 dark:border-teal-800/80 overflow-hidden shadow-xs"
          >
            <div className="px-4 py-3 bg-gradient-to-r from-teal-50 to-emerald-50/70 dark:from-slate-900 dark:to-slate-900 border-b border-teal-100 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-teal-600 text-white flex items-center justify-center shrink-0">
                  <PiggyBank className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-teal-950 dark:text-slate-100">
                    Birikim Hesabı Yıllık Faiz Oranı (%)
                  </h2>
                  <p className="text-[11px] font-medium text-teal-800/80 dark:text-slate-400">
                    Burada tanımladığınız oran günlük faiz hesaplayıcıda ve Birikim özetinde otomatik kullanılır.
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-teal-200 dark:border-teal-700 text-xs font-extrabold font-mono text-teal-700 dark:text-teal-300">
                Geçerli: %{activeSavingsRate}
              </span>
            </div>

            <form onSubmit={handleSaveSavingsRate} className="p-4 sm:p-5 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                {savingsAccounts.length > 1 && (
                  <div className="sm:col-span-4">
                    <label
                      htmlFor="savings-account-select"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Birikim Hesabı
                    </label>
                    <select
                      id="savings-account-select"
                      value={targetSavingsAccount?.id ?? ''}
                      onChange={(e) => setSelectedSavingsId(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-semibold"
                    >
                      {savingsAccounts.map((sa) => (
                        <option key={sa.id} value={sa.id}>
                          {sa.name} (%{sa.interestRate ?? 31})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className={savingsAccounts.length > 1 ? 'sm:col-span-4' : 'sm:col-span-5'}>
                  <label
                    htmlFor="savings-rate-input"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Yıllık Faiz Oranı (%)
                  </label>
                  <div className="relative">
                    <input
                      id="savings-rate-input"
                      type="number"
                      step="0.1"
                      min="0"
                      max="200"
                      value={savingsRateInput}
                      onChange={(e) => {
                        setSavingsRateInput(e.target.value);
                        setSavingsRateMsg(null);
                      }}
                      className="w-full min-h-[42px] pl-3.5 pr-9 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-teal-300 dark:border-teal-700 text-sm font-mono font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                    <Percent className="w-4 h-4 text-teal-600 dark:text-teal-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                <div className={savingsAccounts.length > 1 ? 'sm:col-span-4' : 'sm:col-span-4'}>
                  <span className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Hızlı Oran Seçimi
                  </span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {RATE_PRESETS.map((preset) => {
                      const isMatch = Math.abs(parsedSavingsRate - preset) < 0.01;
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            setSavingsRateInput(String(preset));
                            setSavingsRateMsg(null);
                          }}
                          className={`min-h-[42px] rounded-xl text-xs font-mono font-bold border transition-colors ${
                            isMatch
                              ? 'bg-teal-600 text-white border-teal-600'
                              : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-teal-400'
                          }`}
                        >
                          %{preset}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className={savingsAccounts.length > 1 ? 'sm:col-span-12' : 'sm:col-span-3'}>
                  <button
                    type="submit"
                    disabled={savingRate}
                    className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shadow-xs"
                  >
                    <Check className="w-4 h-4" />
                    <span>{savingRate ? 'Kaydediliyor...' : 'Oranı Kaydet'}</span>
                  </button>
                </div>
              </div>

              {/* Canlı Getiri Önizlemesi */}
              <div className="p-3 rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200/80 dark:border-teal-900/60 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div>
                  <span className="text-[11px] text-teal-800/80 dark:text-teal-300/80">
                    Baz Bakiye {currentSavingsBalance > 0 ? '(Güncel)' : '(Örnek)'}
                  </span>
                  <p className="font-mono font-extrabold text-teal-950 dark:text-slate-100 mt-0.5">
                    {formatCurrency(ratePreviewProjection.principal, settings.currency, masked)}
                  </p>
                </div>
                <div>
                  <span className="text-[11px] text-teal-800/80 dark:text-teal-300/80">
                    Günlük Tahmini Getiri
                  </span>
                  <p className="font-mono font-extrabold text-teal-700 dark:text-teal-300 mt-0.5">
                    +{formatCurrency(ratePreviewProjection.dailyGross, settings.currency, masked)}
                  </p>
                </div>
                <div>
                  <span className="text-[11px] text-teal-800/80 dark:text-teal-300/80">
                    30 Günlük Tahmini Getiri
                  </span>
                  <p className="font-mono font-extrabold text-emerald-700 dark:text-emerald-300 mt-0.5">
                    +{formatCurrency(ratePreviewProjection.monthlyGross, settings.currency, masked)}
                  </p>
                </div>
              </div>

              {savingsRateMsg && (
                <div
                  role="status"
                  className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-200"
                >
                  {savingsRateMsg}
                </div>
              )}
            </form>
          </section>

          {/* Banka Hesapları, Kartlar & Cüzdanlar */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-sky-200/90 dark:border-slate-800 overflow-hidden shadow-xs">
            <div className="px-4 py-3 bg-sky-50/85 dark:bg-slate-900/80 border-b border-sky-100 dark:border-slate-800 flex items-center gap-2.5">
              <span className="w-7 h-7 rounded-lg bg-sky-600 text-white flex items-center justify-center shrink-0">
                <Landmark className="w-4 h-4" />
              </span>
              <div>
                <h2 className="text-sm sm:text-base font-bold text-sky-950 dark:text-slate-100">
                  {activeProfile?.name} · Hesaplar & Kartlar
                </h2>
                <p className="text-[11px] font-medium text-sky-800/80 dark:text-slate-400">
                  Vadesiz hesap, kredi kartı, birikim ve nakit bakiyelerini düzenleyin veya yeni hesap ekleyin.
                </p>
              </div>
            </div>

            <div className="p-4 sm:p-5 space-y-4">
              {accountMsg && (
                <div className="p-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-xs font-semibold text-sky-800 dark:text-sky-200">
                  {accountMsg}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {accounts.map((acc) => {
                  const currentBal = computeAccountBalance(acc, transactions);
                  const isEditing = editingAccountId === acc.id;

                  if (isEditing) {
                    return (
                      <div
                        key={acc.id}
                        className="p-3.5 rounded-xl bg-sky-50/90 dark:bg-slate-950 border-2 border-sky-400 dark:border-sky-700 space-y-2.5"
                      >
                        <div>
                          <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 mb-0.5">
                            Hesap Adı
                          </label>
                          <input
                            type="text"
                            value={editAccName}
                            onChange={(e) => setEditAccName(e.target.value)}
                            maxLength={60}
                            className="w-full min-h-[36px] px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 mb-0.5">
                              Kurum
                            </label>
                            <input
                              type="text"
                              value={editAccInstitution}
                              onChange={(e) => setEditAccInstitution(e.target.value)}
                              maxLength={60}
                              className="w-full min-h-[36px] px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 mb-0.5">
                              Açılış Bakiyesi
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              value={editAccInitial}
                              onChange={(e) => setEditAccInitial(e.target.value)}
                              className="w-full min-h-[36px] px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-mono"
                            />
                          </div>
                        </div>
                        {acc.accountType === 'savings' && (
                          <div>
                            <label className="block text-[10px] font-bold text-teal-700 dark:text-teal-300 mb-0.5">
                              Yıllık Faiz Oranı (%)
                            </label>
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              max="200"
                              value={editAccRate}
                              onChange={(e) => setEditAccRate(e.target.value)}
                              className="w-full min-h-[36px] px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-teal-300 dark:border-teal-700 text-xs font-mono font-bold"
                            />
                          </div>
                        )}
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleSaveEditedAccount(acc)}
                            className="flex-1 min-h-[34px] rounded-lg bg-sky-600 text-white text-xs font-bold flex items-center justify-center gap-1"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Kaydet</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingAccountId(null)}
                            className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-600 dark:text-slate-300"
                          >
                            İptal
                          </button>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={acc.id}
                      className="p-3 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 border-l-[3px] border-l-sky-500 dark:border-slate-800 dark:border-l-sky-500 flex items-start justify-between gap-2 shadow-2xs"
                    >
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                          {acc.name}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {ACCOUNT_TYPE_LABELS[acc.accountType]} ·{' '}
                          {(acc.institution || 'Genel').replace(/\s*\(%\d+(?:[.,]\d+)?\)/g, '').trim() || 'Genel'}
                        </p>
                        <p className="text-sm sm:text-base font-extrabold font-mono tabular-nums text-sky-700 dark:text-sky-400 mt-1">
                          {formatCurrency(currentBal, settings.currency, masked)}
                        </p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                          Açılış: {formatCurrency(acc.initialBalance, settings.currency, masked)}
                          {acc.accountType === 'savings'
                            ? ` · Faiz: %${acc.interestRate ?? 31}`
                            : ''}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStartEditAccount(acc)}
                          aria-label={`${acc.name} hesabını düzenle`}
                          className="min-h-[34px] min-w-[34px] rounded-lg border border-sky-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-sky-700 flex items-center justify-center"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {accounts.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onDeleteAccount(acc.id)}
                            aria-label={`${acc.name} hesabını sil`}
                            className="min-h-[34px] min-w-[34px] rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 flex items-center justify-center"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <form
                onSubmit={handleAddAccount}
                className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5"
              >
                <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Yeni Hesap veya Kart Ekle
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 items-end">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="new-acc-name"
                      className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1"
                    >
                      Hesap Adı
                    </label>
                    <input
                      id="new-acc-name"
                      type="text"
                      value={accName}
                      onChange={(e) => setAccName(e.target.value)}
                      placeholder="Örn. Enpara Birikim"
                      required
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="new-acc-type"
                      className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1"
                    >
                      Hesap Türü
                    </label>
                    <select
                      id="new-acc-type"
                      value={accType}
                      onChange={(e) => setAccType(e.target.value as AccountType)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm"
                    >
                      <option value="bank">Vadesiz Hesap</option>
                      <option value="cash">Nakit Cüzdan</option>
                      <option value="savings">Birikim Hesabı</option>
                      <option value="card">Kredi Kartı</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="new-acc-initial"
                      className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1"
                    >
                      Açılış Bakiyesi
                    </label>
                    <input
                      id="new-acc-initial"
                      type="number"
                      step="0.01"
                      value={accInitial}
                      onChange={(e) => setAccInitial(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-mono"
                    />
                  </div>
                  <div>
                    {accType === 'savings' ? (
                      <>
                        <label
                          htmlFor="new-acc-rate"
                          className="block text-[11px] font-semibold text-teal-700 dark:text-teal-300 mb-1"
                        >
                          Yıllık Faiz (%)
                        </label>
                        <input
                          id="new-acc-rate"
                          type="number"
                          step="0.1"
                          min="0"
                          max="200"
                          value={accInterestRate}
                          onChange={(e) => setAccInterestRate(e.target.value)}
                          className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-teal-300 dark:border-teal-700 text-xs sm:text-sm font-mono"
                        />
                      </>
                    ) : (
                      <>
                        <label
                          htmlFor="new-acc-inst"
                          className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1"
                        >
                          Banka / Kurum
                        </label>
                        <input
                          id="new-acc-inst"
                          type="text"
                          value={accInstitution}
                          onChange={(e) => setAccInstitution(e.target.value)}
                          placeholder="Örn. Garanti BBVA"
                          className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm"
                        />
                      </>
                    )}
                  </div>
                  <button
                    type="submit"
                    className="min-h-[42px] px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Hesap Ekle</span>
                  </button>
                </div>
              </form>
            </div>
          </section>
        </div>
      )}

      {/* 3. Harcama Limitleri & Uyarılar */}
      {section === 'limits' && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-amber-300/90 dark:border-slate-800 overflow-hidden shadow-xs">
          <div className="px-4 py-3 bg-amber-50/90 dark:bg-slate-900/80 border-b border-amber-200/80 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2.5">
              <span className="w-7 h-7 rounded-lg bg-amber-500 text-white flex items-center justify-center shrink-0">
                <Bell className="w-4 h-4" />
              </span>
              <div>
                <h2 className="text-sm sm:text-base font-bold text-amber-950 dark:text-slate-100">
                  Harcama Limitleri & Uyarı Bildirimleri
                </h2>
                <p className="text-[11px] font-medium text-amber-800/80 dark:text-slate-400">
                  {activeProfile?.name} · {selectedMonth} dönemi harcama sınırları
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleRequestBrowserNotifications}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-amber-300 dark:border-slate-700 text-xs font-bold text-amber-900 dark:text-slate-200 hover:bg-amber-100/60"
            >
              Tarayıcı Bildirim İzni Ver
            </button>
          </div>

          <div className="p-4 sm:p-5 space-y-4">
            {alerts.length > 0 && (
              <div
                aria-label="Aktif Harcama Limiti Uyarıları"
                className="p-3.5 rounded-xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 space-y-2.5"
              >
                <div className="flex items-center gap-2 text-xs font-extrabold text-amber-950 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>Aktif Limit Uyarıları ({alerts.length})</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {alerts.map((alert) => {
                    const pct = Math.min(100, Math.round(alert.ratio * 100));
                    const isExceeded = alert.severity === 'exceeded';
                    return (
                      <div
                        key={alert.id}
                        className={`p-3 rounded-xl border bg-white/95 dark:bg-slate-900 space-y-1.5 ${
                          isExceeded
                            ? 'border-rose-300 dark:border-rose-800'
                            : 'border-amber-200 dark:border-amber-800/70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span
                            className={`font-bold truncate ${
                              isExceeded
                                ? 'text-rose-700 dark:text-rose-400'
                                : 'text-amber-800 dark:text-amber-300'
                            }`}
                          >
                            {isExceeded ? 'Limit Aşıldı' : 'Limite Yaklaşıldı'}: {alert.category}
                          </span>
                          <span className="font-mono font-bold text-slate-700 dark:text-slate-300 shrink-0">
                            %{Math.round(alert.ratio * 100)}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${isExceeded ? 'bg-rose-600' : 'bg-amber-500'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <p className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                          {formatCurrency(alert.spent, settings.currency, masked)} /{' '}
                          {formatCurrency(alert.limit, settings.currency, masked)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {notifStatus && (
              <div className="p-3 rounded-xl bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 text-xs font-semibold text-teal-800 dark:text-teal-200">
                {notifStatus}
              </div>
            )}

            {/* Genel Aylık Limit + İlerleme Göstergesi */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
                <div className="flex-1">
                  <label
                    htmlFor="global-limit-input"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Aylık Toplam Harcama Limiti (0 = Limitsiz)
                  </label>
                  <input
                    id="global-limit-input"
                    type="number"
                    min="0"
                    step="100"
                    value={globalLimitInput}
                    onChange={(e) => setGlobalLimitInput(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSaveGlobalLimit}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-teal-600 hover:opacity-90 text-white text-xs font-semibold whitespace-nowrap"
                >
                  Genel Limiti Kaydet
                </button>
              </div>

              {settings.monthlyGlobalLimit > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-600 dark:text-slate-400">
                      Dönem Harcaması:{' '}
                      <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                        {formatCurrency(monthlySummary.totalExpense, settings.currency, masked)}
                      </span>{' '}
                      /{' '}
                      <span className="font-mono">
                        {formatCurrency(settings.monthlyGlobalLimit, settings.currency, masked)}
                      </span>
                    </span>
                    <span
                      className={`font-mono font-extrabold ${
                        globalExceeded
                          ? 'text-rose-600 dark:text-rose-400'
                          : globalRatio >= 80
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      %{Math.round((monthlySummary.totalExpense / settings.monthlyGlobalLimit) * 100)}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        globalExceeded
                          ? 'bg-rose-600'
                          : globalRatio >= 80
                            ? 'bg-amber-500'
                            : 'bg-emerald-600'
                      }`}
                      style={{ width: `${globalRatio}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Kategori Bazlı Limitler */}
            <div className="space-y-2">
              {budgets.map((b) => {
                const spent = categorySpendMap.get(b.category) ?? 0;
                const rawRatio = b.monthlyLimit > 0 ? (spent / b.monthlyLimit) * 100 : 0;
                const pct = Math.min(100, Math.round(rawRatio));
                const exceeded = spent > b.monthlyLimit;
                const warning = !exceeded && rawRatio >= b.alertThreshold;

                return (
                  <div
                    key={b.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
                          {b.category}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                          {formatCurrency(spent, settings.currency, masked)} /{' '}
                          {formatCurrency(b.monthlyLimit, settings.currency, masked)} · Eşik: %{b.alertThreshold}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-xs font-mono font-bold ${
                            exceeded
                              ? 'text-rose-600 dark:text-rose-400'
                              : warning
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          %{Math.round(rawRatio)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onDeleteBudget(b.id)}
                          aria-label={`${b.category} limitini sil`}
                          className="min-h-[36px] min-w-[36px] rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 flex items-center justify-center"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          exceeded
                            ? 'bg-rose-600'
                            : warning
                              ? 'bg-amber-500'
                              : 'bg-teal-600'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <form
              onSubmit={handleAddOrUpdateBudget}
              className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800 items-end"
            >
              <div>
                <label
                  htmlFor="bgt-category-select"
                  className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1"
                >
                  Kategori
                </label>
                <select
                  id="bgt-category-select"
                  value={bgtCategory}
                  onChange={(e) => setBgtCategory(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm"
                >
                  {expenseCategories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="bgt-limit-input"
                  className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1"
                >
                  Aylık Limit
                </label>
                <input
                  id="bgt-limit-input"
                  type="number"
                  min="1"
                  step="50"
                  value={bgtLimit}
                  onChange={(e) => setBgtLimit(e.target.value)}
                  required
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-mono"
                />
              </div>
              <div>
                <label
                  htmlFor="bgt-threshold-input"
                  className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1"
                >
                  Uyarı Eşiği (%)
                </label>
                <input
                  id="bgt-threshold-input"
                  type="number"
                  min="10"
                  max="100"
                  value={bgtThreshold}
                  onChange={(e) => setBgtThreshold(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-mono"
                />
              </div>
              <button
                type="submit"
                className="min-h-[42px] px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Limiti Kaydet</span>
              </button>
            </form>
          </div>
        </section>
      )}

      {/* 4. Borç Takip Yönetimi & Referans Kurlar (Admin) */}
      {section === 'debts' && (
        <div className="space-y-3.5">
          {/* Referans Döviz & Altın Bozdurma Kurları */}
          <section
            aria-label="Varsayılan Döviz ve Altın Kurları"
            className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs"
          >
            <div className="px-4 py-2.5 bg-amber-50/55 dark:bg-slate-900/80 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-amber-500 text-white flex items-center justify-center shrink-0">
                  <Coins className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                    Varsayılan Altın & Döviz Bozdurma Kurları (Admin)
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Yeni borç eklerken otomatik önerilen TL birim değerlerini buradan yönetin.
                  </p>
                </div>
              </div>
            </div>

            <form onSubmit={handleSaveDebtRates} className="p-3 sm:p-4 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                {ADMIN_DEBT_ASSET_KEYS.map((key) => (
                  <div key={key}>
                    <label
                      htmlFor={`admin-rate-${key}`}
                      className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1 truncate"
                    >
                      {DEBT_ASSET_LABELS[key]} (₺)
                    </label>
                    <input
                      id={`admin-rate-${key}`}
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={rateDraft[key]}
                      onChange={(e) => {
                        setRateDraft((prev) => ({ ...prev, [key]: e.target.value }));
                        setRateSavedMsg(null);
                      }}
                      className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl bg-slate-50/80 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-mono font-bold text-slate-900 dark:text-slate-100"
                    />
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between gap-2 flex-wrap">
                {rateSavedMsg ? (
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    {rateSavedMsg}
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Güncellenen kurlar tüm profillerde yeni borç kayıtları için varsayılan gelir.
                  </span>
                )}
                <button
                  type="submit"
                  className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Kurları Kaydet</span>
                </button>
              </div>
            </form>
          </section>

          {/* Borç Kayıtları Admin Tablosu */}
          <section
            aria-label="Borç Kayıtları Yönetimi"
            className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs"
          >
            <div className="px-4 py-2.5 bg-slate-50/70 dark:bg-slate-900/80 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                  {activeProfile?.name} · Borç Kayıtları Yönetimi ({debts.length})
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Açık Kalan:{' '}
                  <strong className="font-mono text-amber-700 dark:text-amber-300">
                    {formatCurrency(debtPortfolioSummary.totalRemainingTry, settings.currency, masked)}
                  </strong>{' '}
                  · Ödenen:{' '}
                  <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                    {formatCurrency(debtPortfolioSummary.totalRepaidTry, settings.currency, masked)}
                  </strong>
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                {(['all', 'open', 'closed'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setDebtAdminFilter(f)}
                    className={`min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                      debtAdminFilter === f
                        ? 'bg-slate-900 dark:bg-amber-600 border-slate-900 dark:border-amber-600 text-white'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {f === 'all' ? 'Tümü' : f === 'open' ? 'Açık' : 'Kapalı'}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={onAddDebt}
                  className="min-h-[30px] px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Borç Ekle</span>
                </button>
              </div>
            </div>

            <div className="p-3 sm:p-4">
              {filteredAdminDebts.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-6">
                  Seçili filtrede borç kaydı bulunmuyor.
                </p>
              ) : (
                <div className="space-y-2">
                  {filteredAdminDebts.map((debt) => {
                    const m = computeDebtMetrics(debt);
                    return (
                      <div
                        key={debt.id}
                        className={`p-2.5 sm:p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                          m.isClosed
                            ? 'bg-slate-50/70 dark:bg-slate-950 border-slate-200 dark:border-slate-800'
                            : 'bg-white dark:bg-slate-950 border-amber-200/80 dark:border-slate-800'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                              {debt.lenderName}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                              {DEBT_ASSET_LABELS[debt.assetType]}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                m.isClosed
                                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              {m.isClosed ? 'Kapandı' : 'Açık'}
                            </span>
                          </div>
                          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                            Alınan: {formatAssetQuantity(debt.quantity, debt.assetType)} · Kalan:{' '}
                            {formatAssetQuantity(m.remainingQuantity, debt.assetType)} · Bozdurma:{' '}
                            {formatCurrency(m.convertedTryTotal, settings.currency, masked)}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleToggleAdminDebtStatus(debt)}
                            className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 border ${
                              m.isClosed
                                ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                                : 'bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-700'
                            }`}
                          >
                            {m.isClosed ? (
                              <>
                                <RotateCcw className="w-3 h-3" />
                                <span>Yeniden Aç</span>
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Kapat</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditDebt(debt)}
                            aria-label={`${debt.lenderName} borcunu düzenle`}
                            className="min-h-[32px] min-w-[32px] rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 flex items-center justify-center"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteDebt(debt.id)}
                            aria-label={`${debt.lenderName} borcunu sil`}
                            className="min-h-[32px] min-w-[32px] rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-600 flex items-center justify-center"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* 5. Uygulama Tercihleri, Özel Kategoriler, Güvenlik & Yedekleme */}
      {section === 'cloud' && (
        <div className="space-y-4">
          {/* Telefona İndir (PWA) */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-indigo-200/90 dark:border-slate-800 overflow-hidden shadow-xs">
            <div className="px-4 py-3 bg-indigo-50/85 dark:bg-slate-900/80 border-b border-indigo-100 dark:border-slate-800 flex items-center justify-between gap-2.5 flex-wrap">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
                  <Smartphone className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-indigo-950 dark:text-slate-100">
                    Telefona İndir & Çevrimdışı Kullan
                  </h2>
                  <p className="text-[11px] font-medium text-indigo-800/80 dark:text-slate-400">
                    Nakitİzi uygulamasını ana ekranınıza kurarak internetsiz de hızlı açın
                  </p>
                </div>
              </div>
              <PWAInstallButton variant="panel" />
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Görünüm & Tercihler */}
            <section className="rounded-2xl bg-white dark:bg-slate-900 border border-violet-200/90 dark:border-slate-800 overflow-hidden shadow-xs">
              <div className="px-4 py-3 bg-violet-50/85 dark:bg-slate-900/80 border-b border-violet-100 dark:border-slate-800 flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-violet-600 text-white flex items-center justify-center shrink-0">
                  <Palette className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-violet-950 dark:text-slate-100">
                    Görünüm & Uygulama Tercihleri
                  </h2>
                  <p className="text-[11px] font-medium text-violet-800/80 dark:text-slate-400">
                    Tema, gizlilik maskelemesi ve varsayılan para birimi
                  </p>
                </div>
              </div>

              <div className="p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2.5">
                    {settings.theme === 'dark' ? (
                      <Moon className="w-4 h-4 text-violet-500 shrink-0" />
                    ) : (
                      <Sun className="w-4 h-4 text-amber-500 shrink-0" />
                    )}
                    <div>
                      <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                        Koyu Tema
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Akşam kullanımı için düşük parlaklıklı arayüz
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.theme === 'dark'}
                    aria-label="Koyu Tema"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        theme: settings.theme === 'dark' ? 'light' : 'dark',
                      })
                    }
                    className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                      settings.theme === 'dark'
                        ? 'bg-violet-600'
                        : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                        settings.theme === 'dark' ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2.5">
                    {masked ? (
                      <EyeOff className="w-4 h-4 text-slate-500 shrink-0" />
                    ) : (
                      <Eye className="w-4 h-4 text-indigo-600 shrink-0" />
                    )}
                    <div>
                      <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                        Bakiyeleri Gizle
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Kart ve raporlardaki tutarları maskele
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={masked}
                    aria-label="Bakiyeleri Gizle"
                    onClick={onToggleMasked}
                    className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                      masked ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                        masked ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2.5">
                    <BatteryCharging className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <div>
                      <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                        Ultra Pil & Bellek Tasarrufu
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Animasyonları ve ağır gölgeleri kapatarak minimum RAM ve pil kullanır
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.ecoMode !== false}
                    aria-label="Ultra Pil & Bellek Tasarrufu"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        ecoMode: settings.ecoMode === false,
                      })
                    }
                    className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                      settings.ecoMode !== false
                        ? 'bg-emerald-600'
                        : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                        settings.ecoMode !== false ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div>
                    <label
                      htmlFor="currency-select"
                      className="text-sm font-semibold text-slate-800 dark:text-slate-200 block"
                    >
                      Para Birimi
                    </label>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Tüm özet ve ekstre raporlarında kullanılır
                    </p>
                  </div>
                  <select
                    id="currency-select"
                    value={settings.currency}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, currency: e.target.value as CurrencyCode })
                    }
                    className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm font-mono font-semibold"
                  >
                    <option value="TRY">TRY (₺)</option>
                    <option value="USD">USD ($)</option>
                    <option value="EUR">EUR (€)</option>
                  </select>
                </div>
              </div>
            </section>

            {/* Güvenlik PIN Kilidi */}
            <section className="rounded-2xl bg-white dark:bg-slate-900 border border-emerald-200/90 dark:border-slate-800 overflow-hidden shadow-xs">
              <div className="px-4 py-3 bg-emerald-50/85 dark:bg-slate-900/80 border-b border-emerald-100 dark:border-slate-800 flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5">
                  <span className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <Lock className="w-4 h-4" />
                  </span>
                  <div>
                    <h2 className="text-sm sm:text-base font-bold text-emerald-950 dark:text-slate-100">
                      Güvenlik PIN Kilidi
                    </h2>
                    <p className="text-[11px] font-medium text-emerald-800/80 dark:text-slate-400">
                      SHA-256 ile korunan açılış kilidi
                    </p>
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                    settings.pinEnabled
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {settings.pinEnabled ? 'Aktif' : 'Kapalı'}
                </span>
              </div>

              <div className="p-4 sm:p-5 space-y-4">
                <form
                  onSubmit={handleSavePin}
                  className="space-y-3 p-3.5 rounded-xl bg-emerald-50/60 dark:bg-slate-950 border border-emerald-200/80 dark:border-slate-800"
                >
                  <label
                    htmlFor="pin-setup-input"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    4 Haneli Güvenlik PIN Kodu
                  </label>

                  <div className="flex items-center gap-2">
                    <input
                      id="pin-setup-input"
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={newPin}
                      onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="••••"
                      className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono tracking-widest"
                    />
                    <button
                      type="submit"
                      className="min-h-[42px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold whitespace-nowrap"
                    >
                      {settings.pinEnabled ? 'Değiştir' : 'Etkinleştir'}
                    </button>
                    {settings.pinEnabled && (
                      <button
                        type="button"
                        onClick={async () => {
                          await onDisablePin();
                          setPinMsg('PIN kilidi kaldırıldı.');
                        }}
                        className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-rose-600 dark:text-rose-400"
                      >
                        Kaldır
                      </button>
                    )}
                  </div>
                  {pinMsg && (
                    <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      {pinMsg}
                    </p>
                  )}
                </form>

                <div className="flex items-start gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <p>
                    Finansal verileriniz kullanıcıya özel Firestore güvenlik kuralları ve sunucu taraflı OCR anahtar izolasyonu ile korunur.
                  </p>
                </div>
              </div>
            </section>
          </div>

          {/* Özel Kategoriler Yönetimi */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 overflow-hidden shadow-xs">
            <div className="px-4 py-3 bg-slate-50 dark:bg-slate-900/80 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-slate-800 dark:bg-slate-700 text-white flex items-center justify-center shrink-0">
                  <Tag className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                    Özel Kategoriler ({totalCustomCategories})
                  </h2>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    İşlem eklerken oluşturduğunuz özel gelir ve gider kategorilerini yönetin.
                  </p>
                </div>
              </div>
            </div>

            <div className="p-4 sm:p-5">
              {totalCustomCategories === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Henüz özel kategori eklenmedi. Gelir veya gider ekleme penceresinden yeni kategori eklediğinizde burada listelenir.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs font-bold text-rose-700 dark:text-rose-400 mb-2">
                      Özel Gider Kategorileri
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {customCategories.expense.length === 0 ? (
                        <span className="text-xs text-slate-400">Yok</span>
                      ) : (
                        customCategories.expense.map((cat) => (
                          <span
                            key={cat}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-800 dark:text-rose-200"
                          >
                            <span>{cat}</span>
                            <button
                              type="button"
                              onClick={() => onRemoveCustomCategory('expense', cat)}
                              aria-label={`${cat} gider kategorisini kaldır`}
                              className="text-rose-500 hover:text-rose-700"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400 mb-2">
                      Özel Gelir Kategorileri
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {customCategories.income.length === 0 ? (
                        <span className="text-xs text-slate-400">Yok</span>
                      ) : (
                        customCategories.income.map((cat) => (
                          <span
                            key={cat}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-200"
                          >
                            <span>{cat}</span>
                            <button
                              type="button"
                              onClick={() => onRemoveCustomCategory('income', cat)}
                              aria-label={`${cat} gelir kategorisini kaldır`}
                              className="text-emerald-600 hover:text-emerald-800"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Bulut Yedekleme & Veri Yönetimi */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-teal-200/90 dark:border-slate-800 overflow-hidden shadow-xs">
            <div className="px-4 py-3 bg-teal-50/85 dark:bg-slate-900/80 border-b border-teal-100 dark:border-slate-800 flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-teal-600 text-white flex items-center justify-center shrink-0">
                  <Cloud className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-teal-950 dark:text-slate-100">
                    Bulut Yedekleme ve Veri Yönetimi
                  </h2>
                  <p className="text-[11px] font-medium text-teal-800/80 dark:text-slate-400">
                    {user
                      ? `Bağlı Hesap: ${user.email}`
                      : 'Cihazlar arası güvenli yedekleme için Google hesabınızla bağlanın'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                {user ? (
                  <>
                    <button
                      type="button"
                      onClick={async () => {
                        await onSyncBackupNow();
                        setBackupMsg('Tüm profiller ve veriler buluta başarıyla yedeklendi.');
                      }}
                      disabled={cloudLoading}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs sm:text-sm font-bold flex items-center gap-2"
                    >
                      <CloudUpload className="w-4 h-4" />
                      <span>{cloudLoading ? 'Yedekleniyor...' : 'Buluta Şimdi Yedekle'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={onSignOutGoogle}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl border border-teal-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center gap-1.5"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Çıkış</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={onSignInGoogle}
                    disabled={cloudLoading}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs sm:text-sm font-bold flex items-center gap-2"
                  >
                    <Cloud className="w-4 h-4" />
                    <span>{cloudLoading ? 'Bağlanıyor...' : 'Google ile Buluta Bağlan'}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="p-4 sm:p-5 space-y-4">
              {cloudError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                  {cloudError}
                </div>
              )}

              {backupMsg && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-300">
                  {backupMsg}
                </div>
              )}

              <div className="flex items-center gap-2.5 flex-wrap">
                <button
                  type="button"
                  onClick={onExportJsonBackup}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Yerel JSON Yedek İndir</span>
                </button>

                <label className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer">
                  <span>JSON Yedeğinden Geri Yükle</span>
                  <input
                    type="file"
                    accept="application/json"
                    onChange={handleRestoreFile}
                    className="sr-only"
                  />
                </label>

                {nonDecemberCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => setConfirmPurge(true)}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/40 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100/70 flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Aralık Dışı Verileri Temizle ({nonDecemberCount})</span>
                  </button>
                ) : (
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 px-2">
                    Yalnızca Aralık verileri aktif
                  </span>
                )}
              </div>

              {confirmPurge && nonDecemberCount > 0 && (
                <div
                  role="alertdialog"
                  aria-label="Aralık dışı verileri silme onayı"
                  className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <p className="text-xs font-semibold text-rose-900 dark:text-rose-200">
                    Aralık ayı dışındaki {nonDecemberCount} işlem kaydı kalıcı olarak temizlensin mi?
                  </p>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmPurge(false)}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      Vazgeç
                    </button>
                    <button
                      type="button"
                      disabled={purging}
                      onClick={async () => {
                        setPurging(true);
                        try {
                          const removed = await onPurgeNonDecemberData();
                          setBackupMsg(`Aralık dışı ${removed} kayıt temizlendi.`);
                          setConfirmPurge(false);
                        } finally {
                          setPurging(false);
                        }
                      }}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                    >
                      {purging ? 'Temizleniyor...' : 'Evet, Temizle'}
                    </button>
                  </div>
                </div>
              )}

              {backups.length > 0 && (
                <div className="pt-2 space-y-2 border-t border-slate-100 dark:border-slate-800">
                  <h3 className="text-xs font-bold text-slate-600 dark:text-slate-400">
                    Son Bulut Yedekleri
                  </h3>
                  <div className="space-y-1.5">
                    {backups.slice(0, 3).map((b) => (
                      <div
                        key={b.id}
                        className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-xs"
                      >
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {b.label} ({b.transactionCount} işlem)
                        </span>
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {new Date(b.createdAt).toLocaleString('tr-TR')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
