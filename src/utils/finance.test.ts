import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDebtsCsv,
  buildTransactionsCsv,
  computeAccountBalance,
  computeCategoryBreakdown,
  computeCheckingSummary,
  computeCreditCardSummary,
  computeDebtMetrics,
  computeDebtPortfolioSummary,
  computeInterestProjection,
  computeMonthlySummary,
  computeSavingsSummary,
  computeTotalRemainingBalance,
  computeYearlyReport,
  evaluateSpendingAlerts,
  filterByProfile,
  getCategoryColor,
  isCategoryInList,
  isDecemberMonth,
  mergeCategories,
  normalizeCategoryName,
  normalizeExtractedStatementItems,
  pruneOrphanedReceipts,
  sanitizeCsvCell,
  splitDecemberTransactions,
  validateDebtInput,
  validateTransactionInput,
} from './finance';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type Account,
  type BudgetLimit,
  type DebtRecord,
  type Transaction,
} from '../types/finance';
import { buildSeedData } from './seedData';

const sampleAccounts: Account[] = [
  { id: 'acc-bank', ownerId: 'u1', profileId: 'prof-1', name: 'Maaş Hesabı', accountType: 'bank', initialBalance: 10000, institution: 'Garanti BBVA' },
  { id: 'acc-cash', ownerId: 'u1', profileId: 'prof-1', name: 'Nakit', accountType: 'cash', initialBalance: 1500, institution: 'Cüzdan' },
  { id: 'acc-other', ownerId: 'u1', profileId: 'prof-2', name: 'Diğer Aile', accountType: 'bank', initialBalance: 50000, institution: 'İş Bankası' },
];

const sampleTransactions: Transaction[] = [
  {
    id: 'tx-1',
    ownerId: 'u1',
    profileId: 'prof-1',
    type: 'income',
    amount: 45000,
    category: 'Maaş',
    title: 'Aylık Maaş',
    notes: '',
    date: '2026-12-01',
    accountId: 'acc-bank',
    isRecurring: true,
    billStatus: 'none',
    hasReceipt: false,
    receiptId: '',
    receiptName: '',
    source: 'manual',
  },
  {
    id: 'tx-2',
    ownerId: 'u1',
    profileId: 'prof-1',
    type: 'expense',
    amount: 15000,
    category: 'Kira & Aidat',
    title: 'Ev Kirası',
    notes: '',
    date: '2026-12-02',
    accountId: 'acc-bank',
    isRecurring: true,
    billStatus: 'paid',
    hasReceipt: true,
    receiptId: 'rec-1',
    receiptName: 'kira-dekont.jpg',
    source: 'recurring',
  },
  {
    id: 'tx-3',
    ownerId: 'u1',
    profileId: 'prof-1',
    type: 'expense',
    amount: 4500,
    category: 'Market',
    title: 'Haftalık Market',
    notes: '',
    date: '2026-12-04',
    accountId: 'acc-bank',
    isRecurring: false,
    billStatus: 'none',
    hasReceipt: false,
    receiptId: '',
    receiptName: '',
    source: 'ocr',
  },
  {
    id: 'tx-4',
    ownerId: 'u1',
    profileId: 'prof-1',
    type: 'expense',
    amount: 1200,
    category: 'Faturalar',
    title: 'Elektrik Faturası',
    notes: '',
    date: '2026-12-06',
    accountId: 'acc-bank',
    isRecurring: true,
    billStatus: 'pending',
    hasReceipt: false,
    receiptId: '',
    receiptName: '',
    source: 'recurring',
  },
  {
    id: 'tx-5',
    ownerId: 'u1',
    profileId: 'prof-1',
    type: 'expense',
    amount: 500,
    category: 'Yeme & İçme',
    title: 'Kahve & Öğle Yemeği',
    notes: '',
    date: '2026-11-20',
    accountId: 'acc-cash',
    isRecurring: false,
    billStatus: 'none',
    hasReceipt: false,
    receiptId: '',
    receiptName: '',
    source: 'manual',
  },
  {
    id: 'tx-6',
    ownerId: 'u1',
    profileId: 'prof-2',
    type: 'income',
    amount: 80000,
    category: 'Maaş',
    title: 'Arslan Ailesi Maaş',
    notes: '',
    date: '2026-12-01',
    accountId: 'acc-other',
    isRecurring: true,
    billStatus: 'none',
    hasReceipt: false,
    receiptId: '',
    receiptName: '',
    source: 'manual',
  },
];

const prof1Accounts = filterByProfile(sampleAccounts, 'prof-1');
const prof1Transactions = filterByProfile(sampleTransactions, 'prof-1');

test('filterByProfile isolates accounts and transactions per tracked profile', () => {
  assert.equal(prof1Accounts.length, 2);
  assert.equal(prof1Transactions.length, 5);
  const prof2Accs = filterByProfile(sampleAccounts, 'prof-2');
  const prof2Txs = filterByProfile(sampleTransactions, 'prof-2');
  assert.equal(computeTotalRemainingBalance(prof2Accs, prof2Txs), 130000);
});

test('computeAccountBalance ignores pending bills until paid', () => {
  const bankBalance = computeAccountBalance(prof1Accounts[0], prof1Transactions);
  // 10000 + 45000 - 15000 - 4500 = 35500 (pending 1200 not subtracted yet)
  assert.equal(bankBalance, 35500);

  const totalBalance = computeTotalRemainingBalance(prof1Accounts, prof1Transactions);
  // 35500 + (1500 - 500) = 36500
  assert.equal(totalBalance, 36500);
});

test('computeMonthlySummary summarizes income, paid expenses, and pending bills', () => {
  const summary = computeMonthlySummary(prof1Transactions, '2026-12');
  assert.equal(summary.totalIncome, 45000);
  assert.equal(summary.totalExpense, 19500);
  assert.equal(summary.netBalance, 25500);
  assert.equal(summary.paidBillsCount, 1);
  assert.equal(summary.pendingBillsCount, 1);
  assert.equal(summary.pendingBillsTotal, 1200);
});

test('computeCategoryBreakdown sorts descending and sums to 100%', () => {
  const breakdown = computeCategoryBreakdown(prof1Transactions, '2026-12', 'expense', true);
  assert.equal(breakdown.length, 3);
  assert.equal(breakdown[0].category, 'Kira & Aidat');
  assert.equal(breakdown[0].amount, 15000);
  const totalPct = breakdown.reduce((s, item) => s + item.percentage, 0);
  assert.ok(Math.abs(totalPct - 100) <= 0.2);
});

test('evaluateSpendingAlerts detects warning and exceeded limits accurately', () => {
  const budgets: BudgetLimit[] = [
    { id: 'b-market', ownerId: 'u1', profileId: 'prof-1', category: 'Market', monthlyLimit: 4000, alertThreshold: 80 },
    { id: 'b-bills', ownerId: 'u1', profileId: 'prof-1', category: 'Faturalar', monthlyLimit: 1400, alertThreshold: 80 },
  ];
  const alerts = evaluateSpendingAlerts(prof1Transactions, budgets, 22000, '2026-12');
  assert.equal(alerts.length, 3);
  assert.equal(alerts[0].severity, 'exceeded');
  assert.equal(alerts[0].category, 'Market');
  assert.equal(alerts[1].scope, 'global');
  assert.equal(alerts[1].severity, 'warning');
});

test('computeYearlyReport aggregates all 12 months accurately', () => {
  const yearly = computeYearlyReport(prof1Transactions, 2026);
  assert.equal(yearly.months.length, 12);
  assert.equal(yearly.months[10].expense, 500); // November
  assert.equal(yearly.months[11].income, 45000); // December
  assert.equal(yearly.months[11].expense, 19500);
  assert.equal(yearly.totalIncome, 45000);
  assert.equal(yearly.totalExpense, 20000);
  assert.equal(yearly.netSavings, 25000);
});

test('validateTransactionInput rejects invalid amounts and oversized fields', () => {
  assert.ok(
    validateTransactionInput({
      title: 'Test',
      amount: 0,
      category: 'Market',
      date: '2026-12-01',
      accountId: 'acc-bank',
    }) !== null,
  );
  assert.ok(
    validateTransactionInput({
      title: '',
      amount: 100,
      category: 'Market',
      date: '2026-12-01',
      accountId: 'acc-bank',
    }) !== null,
  );
  assert.equal(
    validateTransactionInput({
      title: 'Market Alışverişi',
      amount: 245.5,
      category: 'Market',
      date: '2026-12-01',
      accountId: 'acc-bank',
    }),
    null,
  );
});

test('sanitizeCsvCell neutralizes spreadsheet formula injection', () => {
  assert.equal(sanitizeCsvCell('=HYPERLINK("http://evil")'), `"'=HYPERLINK(""http://evil"")"`);
  assert.equal(sanitizeCsvCell('+1234'), `'+1234`);
  const csv = buildTransactionsCsv(prof1Transactions.slice(0, 1), prof1Accounts, 'TRY');
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('Aylık Maaş'));
});

test('expense categories include utility bills and custom category detection works case-insensitively', () => {
  for (const required of ['Elektrik', 'Su', 'Doğalgaz', 'Cep Telefonu', 'İnternet']) {
    assert.ok(EXPENSE_CATEGORIES.includes(required as (typeof EXPENSE_CATEGORIES)[number]));
  }
  assert.equal(normalizeCategoryName('  Apartman   Aidatı  '), 'Apartman Aidatı');
  assert.equal(isCategoryInList('elektrik', EXPENSE_CATEGORIES), true);
  assert.equal(isCategoryInList('İNTERNET', EXPENSE_CATEGORIES), true);
  assert.equal(isCategoryInList('Evcil Hayvan', EXPENSE_CATEGORIES), false);

  const merged = mergeCategories(EXPENSE_CATEGORIES, ['Evcil Hayvan', 'elektrik', 'Otopark']);
  assert.ok(merged.includes('Evcil Hayvan'));
  assert.ok(merged.includes('Otopark'));
  assert.equal(merged.filter((c) => c.toLocaleLowerCase('tr-TR') === 'elektrik').length, 1);
  assert.ok(getCategoryColor('Evcil Hayvan').startsWith('#'));
});

test('Küçük Ailesi December 2026 seed data matches Excel totals exactly', () => {
  assert.ok(INCOME_CATEGORIES.includes('Hesapta Kalan'));
  for (const cat of ['Kredi Kartı', 'Elektrik', 'Su', 'Doğalgaz', 'Cep Telefonu', 'İnternet', 'Sigara', 'Aile & Destek', 'Kurs & Eğitim', 'Hesaba Aktarım']) {
    assert.ok(EXPENSE_CATEGORIES.includes(cat as (typeof EXPENSE_CATEGORIES)[number]));
  }

  const seed = buildSeedData('2026-12');
  const kucukAccounts = filterByProfile(seed.accounts, 'prof_kucuk');
  const kucukTxs = filterByProfile(seed.transactions, 'prof_kucuk');

  const summary = computeMonthlySummary(kucukTxs, '2026-12');
  assert.equal(summary.totalIncome, 121259.65);
  assert.equal(summary.totalExpense, 96752.44);
  assert.equal(summary.netBalance, 24507.21);

  const remaining = computeTotalRemainingBalance(kucukAccounts, kucukTxs);
  assert.equal(remaining, 24507.21);
});

test('non-December data cleanup helpers and seed data keep only December records', () => {
  assert.equal(isDecemberMonth('2026-12-01'), true);
  assert.equal(isDecemberMonth('2026-11-30'), false);
  assert.equal(isDecemberMonth('2026-01-15'), false);

  const { kept, removed } = splitDecemberTransactions(sampleTransactions);
  assert.equal(removed.length, 1);
  assert.equal(removed[0].id, 'tx-5');
  assert.equal(kept.every((t) => isDecemberMonth(t.date)), true);

  const prunedReceipts = pruneOrphanedReceipts(
    {
      'rec-1': { id: 'rec-1' },
      'rec-orphan': { id: 'rec-orphan' },
    },
    kept,
  );
  assert.deepEqual(Object.keys(prunedReceipts), ['rec-1']);

  const seedNovCall = buildSeedData('2026-11');
  assert.equal(seedNovCall.transactions.every((t) => isDecemberMonth(t.date)), true);
});

test('computeInterestProjection calculates %31 daily, 30-day, and yearly returns accurately', () => {
  const res = computeInterestProjection({
    principal: 100000,
    annualRate: 31,
    days: 30,
    withholdingRate: 0,
  });
  // 100000 * 0.31 / 365 = 84.9315 -> 84.93
  assert.equal(res.dailyGross, 84.93);
  assert.equal(res.dailyNet, 84.93);
  // 84.9315068 * 30 = 2547.945 -> 2547.95
  assert.equal(res.periodGross, 2547.95);
  assert.equal(res.monthlyGross, 2547.95);
  assert.equal(res.yearlyGross, 31000);
  assert.equal(res.finalBalanceNet, 102547.95);

  const taxed = computeInterestProjection({
    principal: 100000,
    annualRate: 31,
    days: 1,
    withholdingRate: 10,
  });
  // 84.9315 * 0.9 = 76.438 -> 76.44
  assert.equal(taxed.dailyNet, 76.44);
});

test('checking, credit card, and savings summaries track account-specific movements accurately', () => {
  const testAccounts: Account[] = [
    { id: 'v1', ownerId: 'u1', profileId: 'p1', name: 'Vadesiz', accountType: 'bank', initialBalance: 5000, institution: 'Enpara' },
    { id: 'c1', ownerId: 'u1', profileId: 'p1', name: 'Kart', accountType: 'card', initialBalance: 0, institution: 'Bonus' },
    { id: 's1', ownerId: 'u1', profileId: 'p1', name: 'Birikim', accountType: 'savings', initialBalance: 10000, institution: 'Enpara', interestRate: 31 },
  ];

  const testTxs: Transaction[] = [
    {
      id: 't1', ownerId: 'u1', profileId: 'p1', type: 'income', amount: 20000, category: 'Maaş',
      title: 'Maaş', notes: '', date: '2026-12-01', accountId: 'v1', isRecurring: false,
      billStatus: 'none', hasReceipt: false, receiptId: '', receiptName: '', source: 'manual',
    },
    {
      id: 't2', ownerId: 'u1', profileId: 'p1', type: 'expense', amount: 3500, category: 'Market',
      title: 'Migros', notes: '', date: '2026-12-02', accountId: 'c1', isRecurring: false,
      billStatus: 'none', hasReceipt: false, receiptId: '', receiptName: '', source: 'ocr',
    },
    {
      id: 't3', ownerId: 'u1', profileId: 'p1', type: 'income', amount: 1500, category: 'Kart Ödemesi',
      title: 'Borç Ödeme', notes: '', date: '2026-12-05', accountId: 'c1', isRecurring: false,
      billStatus: 'none', hasReceipt: false, receiptId: '', receiptName: '', source: 'manual',
    },
    {
      id: 't4', ownerId: 'u1', profileId: 'p1', type: 'income', amount: 30000, category: 'Birikim Yatırma',
      title: 'Hesaba Aktarım', notes: '', date: '2026-12-08', accountId: 's1', isRecurring: false,
      billStatus: 'none', hasReceipt: false, receiptId: '', receiptName: '', source: 'manual',
    },
    {
      id: 't5', ownerId: 'u1', profileId: 'p1', type: 'expense', amount: 5000, category: 'Hesaba Aktarım',
      title: 'Acil Çekim', notes: '', date: '2026-12-10', accountId: 's1', isRecurring: false,
      billStatus: 'none', hasReceipt: false, receiptId: '', receiptName: '', source: 'manual',
    },
  ];

  const checking = computeCheckingSummary([testAccounts[0]], testTxs, '2026-12');
  assert.equal(checking.currentBalance, 25000);
  assert.equal(checking.periodIncome, 20000);
  assert.equal(checking.periodExpense, 0);

  const card = computeCreditCardSummary([testAccounts[1]], testTxs, '2026-12');
  assert.equal(card.periodSpend, 3500);
  assert.equal(card.periodPayments, 1500);
  assert.equal(card.currentDebt, 2000);

  const savings = computeSavingsSummary([testAccounts[2]], testTxs, '2026-12');
  assert.equal(savings.currentBalance, 35000);
  assert.equal(savings.periodDeposited, 30000);
  assert.equal(savings.periodWithdrawn, 5000);
  assert.equal(savings.netChange, 25000);
});

test('normalizeExtractedStatementItems cleans amounts, categories, and dates safely', () => {
  const normalized = normalizeExtractedStatementItems(
    [
      { date: '2026-12-04', title: 'Migros Sanal Market', amount: 1245.556, type: 'expense', category: 'market', notes: '' },
      { date: 'invalid-date', title: 'İade', amount: '250,00', type: 'income', category: 'Bilinmeyen', notes: 'İade' },
      { date: '2026-12-05', title: 'Sıfır Satır', amount: 0, type: 'expense', category: 'Market', notes: '' },
    ],
    '2026-12-01',
    EXPENSE_CATEGORIES,
    INCOME_CATEGORIES,
  );

  assert.equal(normalized.length, 2);
  assert.equal(normalized[0].amount, 1245.56);
  assert.equal(normalized[0].category, 'Market');
  assert.equal(normalized[1].date, '2026-12-01');
  assert.equal(normalized[1].category, 'Kart Ödemesi');
  assert.equal(normalized[1].amount, 250);
});

test('debt metrics, portfolio summary, validation, and CSV export handle FX and gold loans accurately', () => {
  const debts: DebtRecord[] = [
    {
      id: 'd1',
      ownerId: 'u1',
      profileId: 'p1',
      lenderName: 'Ahmet Dayı',
      purpose: 'Ev Alımı',
      assetType: 'XAU_GRAM',
      quantity: 20,
      paidQuantity: 5,
      conversionRate: 3200,
      convertedTryTotal: 64000,
      date: '2026-12-03',
      dueDate: '',
      status: 'open',
      closedAt: '',
      notes: 'Peşinat',
    },
    {
      id: 'd2',
      ownerId: 'u1',
      profileId: 'p1',
      lenderName: 'Hasan Enişte',
      purpose: 'Ev Alımı',
      assetType: 'USD',
      quantity: 1000,
      paidQuantity: 0,
      conversionRate: 35,
      convertedTryTotal: 35000,
      date: '2026-12-05',
      dueDate: '',
      status: 'open',
      closedAt: '',
      notes: '',
    },
    {
      id: 'd3',
      ownerId: 'u1',
      profileId: 'p1',
      lenderName: 'Selma Teyze',
      purpose: 'Ev Alımı',
      assetType: 'XAU_QUARTER',
      quantity: 4,
      paidQuantity: 4,
      conversionRate: 5100,
      convertedTryTotal: 20400,
      date: '2026-12-01',
      dueDate: '',
      status: 'closed',
      closedAt: '2026-12-08',
      notes: 'Kapandı',
    },
  ];

  const m1 = computeDebtMetrics(debts[0]);
  assert.equal(m1.convertedTryTotal, 64000);
  assert.equal(m1.remainingQuantity, 15);
  assert.equal(m1.repaidTryTotal, 16000);
  assert.equal(m1.remainingTryTotal, 48000);
  assert.equal(m1.progressPct, 25);

  const m3 = computeDebtMetrics(debts[2]);
  assert.equal(m3.isClosed, true);
  assert.equal(m3.remainingQuantity, 0);
  assert.equal(m3.remainingTryTotal, 0);
  assert.equal(m3.progressPct, 100);

  const portfolio = computeDebtPortfolioSummary(debts);
  assert.equal(portfolio.totalCount, 3);
  assert.equal(portfolio.openCount, 2);
  assert.equal(portfolio.closedCount, 1);
  assert.equal(portfolio.totalBorrowedTry, 119400);
  assert.equal(portfolio.totalRepaidTry, 36400);
  assert.equal(portfolio.totalRemainingTry, 83000);
  assert.equal(portfolio.openAssetBreakdown.length, 2);
  assert.equal(portfolio.openAssetBreakdown[0].assetType, 'XAU_GRAM');
  assert.equal(portfolio.openAssetBreakdown[0].remainingQuantity, 15);

  assert.ok(
    validateDebtInput({
      lenderName: '',
      assetType: 'USD',
      quantity: 100,
      paidQuantity: 0,
      conversionRate: 35,
      date: '2026-12-01',
    }) !== null,
  );
  assert.ok(
    validateDebtInput({
      lenderName: 'Ali',
      assetType: 'USD',
      quantity: 100,
      paidQuantity: 150,
      conversionRate: 35,
      date: '2026-12-01',
    }) !== null,
  );
  assert.equal(
    validateDebtInput({
      lenderName: 'Ali',
      assetType: 'XAU_GRAM',
      quantity: 10,
      paidQuantity: 2,
      conversionRate: 3150,
      date: '2026-12-01',
    }),
    null,
  );

  const csv = buildDebtsCsv(debts);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('Ahmet Dayı'));
  assert.ok(csv.includes('Gram Altın'));
});
