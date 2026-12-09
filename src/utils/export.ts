import type {
  Account,
  CategoryBreakdownItem,
  CurrencyCode,
  DebtRecord,
  Transaction,
} from '../types/finance';
import { buildDebtsCsv, buildTransactionsCsv, formatCurrency } from './finance';

export function downloadCsvReport(
  transactions: Transaction[],
  accounts: Account[],
  currency: CurrencyCode,
  fileName: string,
): void {
  const csvContent = buildTransactionsCsv(transactions, accounts, currency);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName.endsWith('.csv') ? fileName : `${fileName}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadDebtsCsvReport(debts: DebtRecord[], fileName: string): void {
  const csvContent = buildDebtsCsv(debts);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName.endsWith('.csv') ? fileName : `${fileName}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface PdfSummaryInput {
  totalIncome: number;
  totalExpense: number;
  netBalance: number;
  remainingCash: number;
}

/**
 * Generates a crisp multi-page A4 PDF using high-DPI Canvas pages embedded into jsPDF.
 * Rendering via Canvas ensures 100% accurate Turkish diacritics (ğ, ü, ş, ı, İ, ö, ç).
 */
export async function downloadPdfReport(
  reportTitle: string,
  periodSubtitle: string,
  summary: PdfSummaryInput,
  categories: CategoryBreakdownItem[],
  transactions: Transaction[],
  accounts: Account[],
  currency: CurrencyCode,
  fileName: string,
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const accountMap = new Map(accounts.map((a) => [a.id, a.name]));
  const pageWidthPx = 1240;
  const pageHeightPx = 1754; // A4 @ 150 DPI
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const createCanvasPage = () => {
    const canvas = document.createElement('canvas');
    canvas.width = pageWidthPx;
    canvas.height = pageHeightPx;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, pageWidthPx, pageHeightPx);
    return { canvas, ctx };
  };

  // Page 1: Header, KPIs, Category Breakdown & Start of Transactions
  let { canvas, ctx } = createCanvasPage();

  // Header band
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, pageWidthPx, 176);

  ctx.fillStyle = '#14B8A6';
  ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Nakitİzi Finansal Rapor', 72, 64);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 40px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(reportTitle, 72, 118);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`${periodSubtitle}  ·  Oluşturma: ${new Date().toLocaleDateString('tr-TR')}`, 72, 152);

  // KPI Grid (4 boxes)
  const kpis = [
    { label: 'Banka / Kasa Kalan', value: formatCurrency(summary.remainingCash, currency), accent: '#0D9488' },
    { label: 'Dönem Geliri', value: formatCurrency(summary.totalIncome, currency), accent: '#16A34A' },
    { label: 'Dönem Gideri', value: formatCurrency(summary.totalExpense, currency), accent: '#E11D48' },
    { label: 'Net Fark', value: formatCurrency(summary.netBalance, currency), accent: '#0284C7' },
  ];

  const cardW = 256;
  const cardGap = 24;
  kpis.forEach((kpi, idx) => {
    const x = 72 + idx * (cardW + cardGap);
    const y = 216;
    ctx.fillStyle = '#F8FAFC';
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, cardW, 124, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#64748B';
    ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(kpi.label, x + 20, y + 42);

    ctx.fillStyle = kpi.accent;
    ctx.font = '700 26px "JetBrains Mono", monospace';
    ctx.fillText(kpi.value, x + 20, y + 90);
  });

  // Category Breakdown Section
  let cursorY = 392;
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 26px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Kategori Bazlı Gider Dağılımı', 72, cursorY);
  cursorY += 32;

  if (categories.length === 0) {
    ctx.fillStyle = '#64748B';
    ctx.font = '500 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Bu dönemde gider kaydı bulunmuyor.', 72, cursorY + 24);
    cursorY += 64;
  } else {
    const topCats = categories.slice(0, 7);
    for (const cat of topCats) {
      ctx.fillStyle = cat.color;
      ctx.beginPath();
      ctx.arc(84, cursorY + 18, 8, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#1E293B';
      ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(cat.category, 106, cursorY + 25);

      ctx.fillStyle = '#64748B';
      ctx.font = '500 18px "JetBrains Mono", monospace';
      ctx.fillText(`%${cat.percentage.toFixed(1)} (${cat.count} işlem)`, 420, cursorY + 25);

      ctx.fillStyle = '#0F172A';
      ctx.font = '700 20px "JetBrains Mono", monospace';
      const valStr = formatCurrency(cat.amount, currency);
      const metrics = ctx.measureText(valStr);
      ctx.fillText(valStr, pageWidthPx - 72 - metrics.width, cursorY + 25);

      // Bar
      ctx.fillStyle = '#F1F5F9';
      ctx.fillRect(106, cursorY + 38, pageWidthPx - 178, 8);
      ctx.fillStyle = cat.color;
      const barW = Math.max(8, ((pageWidthPx - 178) * Math.min(100, cat.percentage)) / 100);
      ctx.fillRect(106, cursorY + 38, barW, 8);

      cursorY += 62;
    }
  }

  // Transactions Table Header
  cursorY += 28;
  const drawTableHeader = (yPos: number) => {
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('İşlem Hareketleri', 72, yPos);

    const headY = yPos + 24;
    ctx.fillStyle = '#F1F5F9';
    ctx.fillRect(72, headY, pageWidthPx - 144, 44);

    ctx.fillStyle = '#475569';
    ctx.font = '700 17px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Tarih', 88, headY + 28);
    ctx.fillText('Açıklama', 228, headY + 28);
    ctx.fillText('Kategori', 580, headY + 28);
    ctx.fillText('Hesap', 790, headY + 28);
    ctx.fillText('Tutar', pageWidthPx - 160, headY + 28);
    return headY + 56;
  };

  cursorY = drawTableHeader(cursorY);

  const sortedTx = [...transactions].sort((a, b) => b.date.localeCompare(a.date));
  const pages: HTMLCanvasElement[] = [canvas];

  for (let i = 0; i < sortedTx.length; i += 1) {
    if (cursorY > pageHeightPx - 110) {
      const next = createCanvasPage();
      canvas = next.canvas;
      ctx = next.ctx;
      pages.push(canvas);
      cursorY = drawTableHeader(84);
    }

    const tx = sortedTx[i];
    ctx.fillStyle = '#334155';
    ctx.font = '500 18px "JetBrains Mono", monospace';
    ctx.fillText(tx.date, 88, cursorY + 22);

    ctx.fillStyle = '#0F172A';
    ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
    const titleShort = tx.title.length > 26 ? `${tx.title.slice(0, 25)}…` : tx.title;
    ctx.fillText(titleShort, 228, cursorY + 22);

    ctx.fillStyle = '#475569';
    ctx.font = '500 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(tx.category.slice(0, 18), 580, cursorY + 22);

    const accName = accountMap.get(tx.accountId) ?? 'Hesap';
    ctx.fillText(accName.slice(0, 14), 790, cursorY + 22);

    ctx.fillStyle = tx.type === 'income' ? '#16A34A' : '#E11D48';
    ctx.font = '700 18px "JetBrains Mono", monospace';
    const sign = tx.type === 'income' ? '+' : '-';
    const amountText = `${sign}${formatCurrency(tx.amount, currency)}`;
    const m = ctx.measureText(amountText);
    ctx.fillText(amountText, pageWidthPx - 84 - m.width, cursorY + 22);

    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(72, cursorY + 38, pageWidthPx - 144, 1);
    cursorY += 46;
  }

  pages.forEach((pCanvas, idx) => {
    const pCtx = pCanvas.getContext('2d')!;
    pCtx.fillStyle = '#94A3B8';
    pCtx.font = '500 16px "Plus Jakarta Sans", sans-serif';
    pCtx.fillText(`Nakitİzi Güvenli Finansal Rapor · Sayfa ${idx + 1} / ${pages.length}`, 72, pageHeightPx - 42);

    if (idx > 0) doc.addPage();
    const imgData = pCanvas.toDataURL('image/jpeg', 0.92);
    doc.addImage(imgData, 'JPEG', 0, 0, 210, 297);
  });

  doc.save(fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`);
}
