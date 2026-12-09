import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  Account,
  BackupLog,
  BudgetLimit,
  DebtAssetType,
  DebtRecord,
  ReceiptAttachment,
  TrackedProfile,
  Transaction,
  UserSettings,
} from '../types/finance';
import { computePayloadChecksum, generateSafeId } from './security';

function tsToIso(val: unknown): string {
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export async function ensureUserProfileCloud(
  uid: string,
  displayName: string,
  defaults: UserSettings,
): Promise<UserSettings> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        displayName: String(data.displayName || displayName).slice(0, 100),
        currency: data.currency === 'USD' || data.currency === 'EUR' ? data.currency : 'TRY',
        theme: data.theme === 'dark' ? 'dark' : 'light',
        monthlyGlobalLimit: Number(data.monthlyGlobalLimit ?? defaults.monthlyGlobalLimit),
        pinEnabled: Boolean(data.pinEnabled),
      };
    }

    const safeName = (displayName || defaults.displayName || 'Kullanıcı').trim().slice(0, 100);
    await setDoc(ref, {
      uid,
      displayName: safeName,
      currency: defaults.currency,
      theme: defaults.theme,
      monthlyGlobalLimit: Math.max(0, defaults.monthlyGlobalLimit),
      pinEnabled: Boolean(defaults.pinEnabled),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return { ...defaults, displayName: safeName };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveUserSettingsCloud(uid: string, settings: UserSettings): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: (settings.displayName || 'Kullanıcı').trim().slice(0, 100),
      currency: settings.currency,
      theme: settings.theme,
      monthlyGlobalLimit: Math.max(0, Number(settings.monthlyGlobalLimit) || 0),
      pinEnabled: Boolean(settings.pinEnabled),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchUserCloudData(uid: string): Promise<{
  profiles: TrackedProfile[];
  accounts: Account[];
  transactions: Transaction[];
  budgets: BudgetLimit[];
  debts: DebtRecord[];
  backups: BackupLog[];
}> {
  const profilesPath = `users/${uid}/profiles`;
  const accountsPath = `users/${uid}/accounts`;
  const txPath = `users/${uid}/transactions`;
  const budgetsPath = `users/${uid}/budgets`;
  const debtsPath = `users/${uid}/debts`;
  const backupsPath = `users/${uid}/backups`;

  let profiles: TrackedProfile[] = [];
  let accounts: Account[] = [];
  let transactions: Transaction[] = [];
  let budgets: BudgetLimit[] = [];
  let debts: DebtRecord[] = [];
  let backups: BackupLog[] = [];

  try {
    const qProf = query(collection(db, profilesPath), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(qProf);
    profiles = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        ownerId: String(data.ownerId),
        name: String(data.name),
        createdAt: tsToIso(data.createdAt),
        updatedAt: tsToIso(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, profilesPath);
  }

  const fallbackProfileId = profiles[0]?.id || 'prof_kucuk';

  try {
    const qAcc = query(collection(db, accountsPath), where('ownerId', '==', uid), limit(100));
    const snap = await getDocs(qAcc);
    accounts = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        ownerId: String(data.ownerId),
        profileId: String(data.profileId || fallbackProfileId),
        name: String(data.name),
        accountType: data.accountType,
        initialBalance: Number(data.initialBalance) || 0,
        institution: String(data.institution || ''),
        ...(typeof data.interestRate === 'number' ? { interestRate: data.interestRate } : {}),
        createdAt: tsToIso(data.createdAt),
        updatedAt: tsToIso(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, accountsPath);
  }

  try {
    const qTx = query(
      collection(db, txPath),
      where('ownerId', '==', uid),
      orderBy('date', 'desc'),
      limit(500),
    );
    const snap = await getDocs(qTx);
    transactions = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        ownerId: String(data.ownerId),
        profileId: String(data.profileId || fallbackProfileId),
        type: data.type === 'income' ? 'income' : 'expense',
        amount: Number(data.amount) || 0,
        category: String(data.category),
        title: String(data.title),
        notes: String(data.notes || ''),
        date: String(data.date),
        accountId: String(data.accountId),
        isRecurring: Boolean(data.isRecurring),
        billStatus: data.billStatus || 'none',
        hasReceipt: Boolean(data.hasReceipt),
        receiptId: String(data.receiptId || ''),
        receiptName: String(data.receiptName || ''),
        source: data.source || 'manual',
        createdAt: tsToIso(data.createdAt),
        updatedAt: tsToIso(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, txPath);
  }

  try {
    const qBud = query(collection(db, budgetsPath), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(qBud);
    budgets = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        ownerId: String(data.ownerId),
        profileId: String(data.profileId || fallbackProfileId),
        category: String(data.category),
        monthlyLimit: Number(data.monthlyLimit) || 0,
        alertThreshold: Number(data.alertThreshold) || 80,
        createdAt: tsToIso(data.createdAt),
        updatedAt: tsToIso(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, budgetsPath);
  }

  try {
    const qBkp = query(
      collection(db, backupsPath),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(15),
    );
    const snap = await getDocs(qBkp);
    backups = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        ownerId: String(data.ownerId),
        label: String(data.label),
        transactionCount: Number(data.transactionCount) || 0,
        accountCount: Number(data.accountCount) || 0,
        checksum: String(data.checksum || ''),
        createdAt: tsToIso(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, backupsPath);
  }

  try {
    const qDebts = query(collection(db, debtsPath), where('ownerId', '==', uid), limit(150));
    const snap = await getDocs(qDebts);
    debts = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        ownerId: String(data.ownerId),
        profileId: String(data.profileId || fallbackProfileId),
        lenderName: String(data.lenderName || ''),
        purpose: String(data.purpose || ''),
        assetType: (data.assetType as DebtAssetType) || 'TRY',
        quantity: Number(data.quantity) || 0,
        paidQuantity: Number(data.paidQuantity) || 0,
        conversionRate: Number(data.conversionRate) || 1,
        convertedTryTotal: Number(data.convertedTryTotal) || 0,
        date: String(data.date || ''),
        dueDate: String(data.dueDate || ''),
        status: data.status === 'closed' ? 'closed' : 'open',
        closedAt: String(data.closedAt || ''),
        notes: String(data.notes || ''),
        createdAt: tsToIso(data.createdAt),
        updatedAt: tsToIso(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, debtsPath);
  }

  return { profiles, accounts, transactions, budgets, debts, backups };
}

export async function saveProfileCloud(
  uid: string,
  profile: TrackedProfile,
  isNew: boolean,
  defaultAccount?: Account,
): Promise<void> {
  const path = `users/${uid}/profiles/${profile.id}`;
  try {
    const batch = writeBatch(db);
    const profRef = doc(db, 'users', uid, 'profiles', profile.id);
    if (isNew) {
      batch.set(profRef, {
        id: profile.id,
        ownerId: uid,
        name: profile.name.trim().slice(0, 80),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (defaultAccount) {
        const accRef = doc(db, 'users', uid, 'accounts', defaultAccount.id);
        batch.set(accRef, {
          id: defaultAccount.id,
          ownerId: uid,
          profileId: profile.id,
          name: defaultAccount.name.trim().slice(0, 60),
          accountType: defaultAccount.accountType,
          initialBalance: Number(defaultAccount.initialBalance) || 0,
          institution: (defaultAccount.institution || '').trim().slice(0, 60),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } else {
      await updateDoc(profRef, {
        name: profile.name.trim().slice(0, 80),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteProfileCloud(uid: string, profileId: string): Promise<void> {
  const path = `users/${uid}/profiles/${profileId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'profiles', profileId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveAccountCloud(uid: string, account: Account, isNew: boolean): Promise<void> {
  const path = `users/${uid}/accounts/${account.id}`;
  try {
    const ref = doc(db, 'users', uid, 'accounts', account.id);
    if (isNew) {
      await setDoc(ref, {
        id: account.id,
        ownerId: uid,
        profileId: account.profileId,
        name: account.name.trim().slice(0, 60),
        accountType: account.accountType,
        initialBalance: Number(account.initialBalance) || 0,
        institution: (account.institution || '').trim().slice(0, 60),
        ...(typeof account.interestRate === 'number' ? { interestRate: account.interestRate } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name: account.name.trim().slice(0, 60),
        accountType: account.accountType,
        initialBalance: Number(account.initialBalance) || 0,
        institution: (account.institution || '').trim().slice(0, 60),
        ...(typeof account.interestRate === 'number' ? { interestRate: account.interestRate } : {}),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteAccountCloud(uid: string, accountId: string): Promise<void> {
  const path = `users/${uid}/accounts/${accountId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'accounts', accountId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveTransactionCloud(
  uid: string,
  tx: Transaction,
  isNew: boolean,
  receipt?: ReceiptAttachment | null,
): Promise<void> {
  const path = `users/${uid}/transactions/${tx.id}`;
  try {
    const batch = writeBatch(db);
    const txRef = doc(db, 'users', uid, 'transactions', tx.id);

    if (isNew) {
      batch.set(txRef, {
        id: tx.id,
        ownerId: uid,
        profileId: tx.profileId,
        type: tx.type,
        amount: Math.round(tx.amount * 100) / 100,
        category: tx.category.trim().slice(0, 40),
        title: tx.title.trim().slice(0, 120),
        notes: (tx.notes || '').trim().slice(0, 400),
        date: tx.date,
        accountId: tx.accountId,
        isRecurring: Boolean(tx.isRecurring),
        billStatus: tx.billStatus,
        hasReceipt: Boolean(tx.hasReceipt),
        receiptId: (tx.receiptId || '').slice(0, 128),
        receiptName: (tx.receiptName || '').slice(0, 120),
        source: tx.source,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(txRef, {
        type: tx.type,
        amount: Math.round(tx.amount * 100) / 100,
        category: tx.category.trim().slice(0, 40),
        title: tx.title.trim().slice(0, 120),
        notes: (tx.notes || '').trim().slice(0, 400),
        date: tx.date,
        accountId: tx.accountId,
        isRecurring: Boolean(tx.isRecurring),
        billStatus: tx.billStatus,
        hasReceipt: Boolean(tx.hasReceipt),
        receiptId: (tx.receiptId || '').slice(0, 128),
        receiptName: (tx.receiptName || '').slice(0, 120),
        updatedAt: serverTimestamp(),
      });
    }

    if (receipt && tx.hasReceipt && tx.receiptId) {
      const recRef = doc(db, 'users', uid, 'receipts', receipt.id);
      batch.set(recRef, {
        id: receipt.id,
        ownerId: uid,
        transactionId: tx.id,
        fileName: receipt.fileName.slice(0, 120),
        mimeType: receipt.mimeType.slice(0, 40),
        dataUrl: receipt.dataUrl.slice(0, 200000),
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function updateTransactionBillStatusCloud(
  uid: string,
  txId: string,
  billStatus: 'paid' | 'pending' | 'none',
): Promise<void> {
  const path = `users/${uid}/transactions/${txId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'transactions', txId), {
      billStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTransactionCloud(uid: string, tx: Transaction): Promise<void> {
  const path = `users/${uid}/transactions/${tx.id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'transactions', tx.id));
    if (tx.hasReceipt && tx.receiptId) {
      await deleteDoc(doc(db, 'users', uid, 'receipts', tx.receiptId));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteTransactionsBatchCloud(uid: string, txs: Transaction[]): Promise<void> {
  if (txs.length === 0) return;
  const path = `users/${uid}/transactions`;
  try {
    let batch = writeBatch(db);
    let opCount = 0;

    for (const tx of txs) {
      batch.delete(doc(db, 'users', uid, 'transactions', tx.id));
      opCount += 1;
      if (tx.hasReceipt && tx.receiptId) {
        batch.delete(doc(db, 'users', uid, 'receipts', tx.receiptId));
        opCount += 1;
      }
      if (opCount >= 400) {
        await batch.commit();
        batch = writeBatch(db);
        opCount = 0;
      }
    }

    if (opCount > 0) {
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchReceiptCloud(uid: string, receiptId: string): Promise<ReceiptAttachment | null> {
  const path = `users/${uid}/receipts/${receiptId}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'receipts', receiptId));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      id: String(d.id || snap.id),
      ownerId: String(d.ownerId),
      transactionId: String(d.transactionId),
      fileName: String(d.fileName),
      mimeType: String(d.mimeType),
      dataUrl: String(d.dataUrl),
      createdAt: tsToIso(d.createdAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveBudgetCloud(uid: string, budget: BudgetLimit, isNew: boolean): Promise<void> {
  const path = `users/${uid}/budgets/${budget.id}`;
  try {
    const ref = doc(db, 'users', uid, 'budgets', budget.id);
    if (isNew) {
      await setDoc(ref, {
        id: budget.id,
        ownerId: uid,
        profileId: budget.profileId,
        category: budget.category.trim().slice(0, 40),
        monthlyLimit: Math.max(0, Number(budget.monthlyLimit) || 0),
        alertThreshold: Math.min(100, Math.max(10, Number(budget.alertThreshold) || 80)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        category: budget.category.trim().slice(0, 40),
        monthlyLimit: Math.max(0, Number(budget.monthlyLimit) || 0),
        alertThreshold: Math.min(100, Math.max(10, Number(budget.alertThreshold) || 80)),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteBudgetCloud(uid: string, budgetId: string): Promise<void> {
  const path = `users/${uid}/budgets/${budgetId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'budgets', budgetId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveDebtCloud(uid: string, debt: DebtRecord, isNew: boolean): Promise<void> {
  const path = `users/${uid}/debts/${debt.id}`;
  try {
    const ref = doc(db, 'users', uid, 'debts', debt.id);
    const qty = Math.max(0.0001, Number(debt.quantity) || 0);
    const paidQty = Math.min(qty, Math.max(0, Number(debt.paidQuantity) || 0));
    const rate = debt.assetType === 'TRY' ? 1 : Math.max(0.0001, Number(debt.conversionRate) || 1);
    const convertedTry = Math.round(qty * rate * 100) / 100;

    if (isNew) {
      await setDoc(ref, {
        id: debt.id,
        ownerId: uid,
        profileId: debt.profileId,
        lenderName: debt.lenderName.trim().slice(0, 80),
        purpose: (debt.purpose || '').trim().slice(0, 80),
        assetType: debt.assetType,
        quantity: qty,
        paidQuantity: paidQty,
        conversionRate: rate,
        convertedTryTotal: convertedTry,
        date: debt.date,
        dueDate: (debt.dueDate || '').slice(0, 10),
        status: debt.status === 'closed' ? 'closed' : 'open',
        closedAt: (debt.closedAt || '').slice(0, 10),
        notes: (debt.notes || '').trim().slice(0, 400),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        lenderName: debt.lenderName.trim().slice(0, 80),
        purpose: (debt.purpose || '').trim().slice(0, 80),
        assetType: debt.assetType,
        quantity: qty,
        paidQuantity: paidQty,
        conversionRate: rate,
        convertedTryTotal: convertedTry,
        date: debt.date,
        dueDate: (debt.dueDate || '').slice(0, 10),
        status: debt.status === 'closed' ? 'closed' : 'open',
        closedAt: (debt.closedAt || '').slice(0, 10),
        notes: (debt.notes || '').trim().slice(0, 400),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteDebtCloud(uid: string, debtId: string): Promise<void> {
  const path = `users/${uid}/debts/${debtId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'debts', debtId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncAllLocalToCloud(
  uid: string,
  profiles: TrackedProfile[],
  accounts: Account[],
  transactions: Transaction[],
  budgets: BudgetLimit[],
  receipts: Record<string, ReceiptAttachment>,
  label = 'Bulut Yedeği',
  debts: DebtRecord[] = [],
): Promise<BackupLog> {
  const path = `users/${uid}/backups`;
  try {
    const batch = writeBatch(db);

    for (const prof of profiles) {
      batch.set(doc(db, 'users', uid, 'profiles', prof.id), {
        id: prof.id,
        ownerId: uid,
        name: prof.name.trim().slice(0, 80),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const acc of accounts) {
      batch.set(doc(db, 'users', uid, 'accounts', acc.id), {
        id: acc.id,
        ownerId: uid,
        profileId: acc.profileId,
        name: acc.name.trim().slice(0, 60),
        accountType: acc.accountType,
        initialBalance: Number(acc.initialBalance) || 0,
        institution: (acc.institution || '').trim().slice(0, 60),
        ...(typeof acc.interestRate === 'number' ? { interestRate: acc.interestRate } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const bud of budgets) {
      batch.set(doc(db, 'users', uid, 'budgets', bud.id), {
        id: bud.id,
        ownerId: uid,
        profileId: bud.profileId,
        category: bud.category.trim().slice(0, 40),
        monthlyLimit: Math.max(0, Number(bud.monthlyLimit) || 0),
        alertThreshold: Math.min(100, Math.max(10, Number(bud.alertThreshold) || 80)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const tx of transactions.slice(0, 250)) {
      batch.set(doc(db, 'users', uid, 'transactions', tx.id), {
        id: tx.id,
        ownerId: uid,
        profileId: tx.profileId,
        type: tx.type,
        amount: Math.round(tx.amount * 100) / 100,
        category: tx.category.trim().slice(0, 40),
        title: tx.title.trim().slice(0, 120),
        notes: (tx.notes || '').trim().slice(0, 400),
        date: tx.date,
        accountId: tx.accountId,
        isRecurring: Boolean(tx.isRecurring),
        billStatus: tx.billStatus,
        hasReceipt: Boolean(tx.hasReceipt),
        receiptId: (tx.receiptId || '').slice(0, 128),
        receiptName: (tx.receiptName || '').slice(0, 120),
        source: tx.source,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const rec of Object.values(receipts).slice(0, 50)) {
      batch.set(doc(db, 'users', uid, 'receipts', rec.id), {
        id: rec.id,
        ownerId: uid,
        transactionId: rec.transactionId,
        fileName: rec.fileName.slice(0, 120),
        mimeType: rec.mimeType.slice(0, 40),
        dataUrl: rec.dataUrl.slice(0, 200000),
        createdAt: serverTimestamp(),
      });
    }

    for (const d of debts.slice(0, 100)) {
      const qty = Math.max(0.0001, Number(d.quantity) || 0);
      const paidQty = Math.min(qty, Math.max(0, Number(d.paidQuantity) || 0));
      const rate = d.assetType === 'TRY' ? 1 : Math.max(0.0001, Number(d.conversionRate) || 1);
      const convertedTry = Math.round(qty * rate * 100) / 100;
      batch.set(doc(db, 'users', uid, 'debts', d.id), {
        id: d.id,
        ownerId: uid,
        profileId: d.profileId,
        lenderName: d.lenderName.trim().slice(0, 80),
        purpose: (d.purpose || '').trim().slice(0, 80),
        assetType: d.assetType,
        quantity: qty,
        paidQuantity: paidQty,
        conversionRate: rate,
        convertedTryTotal: convertedTry,
        date: d.date,
        dueDate: (d.dueDate || '').slice(0, 10),
        status: d.status === 'closed' ? 'closed' : 'open',
        closedAt: (d.closedAt || '').slice(0, 10),
        notes: (d.notes || '').trim().slice(0, 400),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const checksum = await computePayloadChecksum({
      profiles: profiles.length,
      accounts: accounts.length,
      transactions: transactions.map((t) => ({ id: t.id, amount: t.amount, date: t.date })),
    });

    const backupId = generateSafeId('bkp');
    batch.set(doc(db, 'users', uid, 'backups', backupId), {
      id: backupId,
      ownerId: uid,
      label: label.slice(0, 100),
      transactionCount: transactions.length,
      accountCount: accounts.length,
      checksum,
      createdAt: serverTimestamp(),
    });

    await batch.commit();

    return {
      id: backupId,
      ownerId: uid,
      label,
      transactionCount: transactions.length,
      accountCount: accounts.length,
      checksum,
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
