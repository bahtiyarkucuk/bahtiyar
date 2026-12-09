import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_OCR_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_STATEMENT_BINARY_MIMES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);
const ALLOWED_STATEMENT_TEXT_MIMES = new Set([
  'text/csv',
  'text/plain',
  'application/csv',
  'application/vnd.ms-excel',
]);
const MAX_BASE64_LENGTH = 6 * 1024 * 1024; // ~4.5 MB decoded image max
const MAX_STATEMENT_BASE64_LENGTH = 14 * 1024 * 1024; // ~10 MB PDF/image statement max
const MAX_STATEMENT_TEXT_LENGTH = 300_000;

const EXPENSE_CATEGORIES = [
  'Kredi Kartı',
  'Elektrik',
  'Su',
  'Doğalgaz',
  'Cep Telefonu',
  'İnternet',
  'Market',
  'Sigara',
  'Aile & Destek',
  'Kurs & Eğitim',
  'Hesaba Aktarım',
  'Kira & Aidat',
  'Yeme & İçme',
  'Ulaşım & Yakıt',
  'Sağlık',
  'Giyim & Alışveriş',
  'Kredi & Taksit',
  'Diğer Gider',
];

const INCOME_CATEGORIES = [
  'Maaş',
  'Hesapta Kalan',
  'Ek Gelir',
  'Birikim Yatırma',
  'Kart Ödemesi',
  'Yatırım & Faiz',
  'İade & Prim',
  'Diğer Gelir',
];

// Simple sliding-window rate limiter for OCR calls
const ocrRequestsByIp = new Map<string, number[]>();
const OCR_WINDOW_MS = 60_000;
const OCR_MAX_PER_WINDOW = 20;

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const timestamps = (ocrRequestsByIp.get(ip) ?? []).filter((t) => now - t < OCR_WINDOW_MS);
  if (timestamps.length >= OCR_MAX_PER_WINDOW) {
    ocrRequestsByIp.set(ip, timestamps);
    return false;
  }
  timestamps.push(now);
  ocrRequestsByIp.set(ip, timestamps);
  return true;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Security headers
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    res.setHeader('X-XSS-Protection', '0');
    next();
  });

  app.use(express.json({ limit: '16mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/ocr/receipt', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Çok fazla tarama isteği gönderildi. Lütfen bir dakika bekleyip tekrar deneyin.',
      });
      return;
    }

    const body = req.body as { mimeType?: unknown; base64Data?: unknown } | undefined;
    const mimeType = typeof body?.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
    const base64DataRaw = typeof body?.base64Data === 'string' ? body.base64Data.trim() : '';

    if (!ALLOWED_OCR_MIMES.has(mimeType)) {
      res.status(400).json({
        error: 'Desteklenmeyen dosya formatı. Lütfen JPEG, PNG veya WebP görseli yükleyin.',
      });
      return;
    }

    if (!base64DataRaw || base64DataRaw.length > MAX_BASE64_LENGTH) {
      res.status(400).json({
        error: 'Görsel boyutu geçersiz veya çok büyük (en fazla 4 MB).',
      });
      return;
    }

    const cleanBase64 = base64DataRaw.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
    if (!/^[A-Za-z0-9+/=]+$/.test(cleanBase64)) {
      res.status(400).json({
        error: 'Geçersiz base64 görsel verisi.',
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'OCR servisi için GEMINI_API_KEY yapılandırılmamış. Ayarlar > Secrets panelinden anahtarınızı ekleyin.',
      });
      return;
    }

    const todayIso = new Date().toISOString().slice(0, 10);

    try {
      const requestPayload = {
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: cleanBase64,
              },
            },
            {
              text:
                `Bu bir fatura, fiş veya banka dekontu görselidir. Görseldeki finansal bilgileri analiz et ve Türkçe olarak çıkar.\n` +
                `- Toplam tutarı (amount) pozitif sayı olarak ver (ör. 450.75). Para birimi TRY varsayılır.\n` +
                `- Tarihi YYYY-MM-DD formatında ver (bulunamazsa ${todayIso}).\n` +
                `- Tür (type): Gider/harcama/fatura ise "expense", maaş/gelen havale/ek gelir ise "income".\n` +
                `- Kategori (category): Giderse şu listeden en uygununu seç: ${EXPENSE_CATEGORIES.join(', ')}. Gelirse şu listeden seç: ${INCOME_CATEGORIES.join(', ')}.\n` +
                `- Başlık (title): Kısa, net işletme veya ödeme adı (örn. "Migros Market Alışverişi", "İSKİ Su Faturası").\n` +
                `- Notlar (notes): Varsa kalem özeti, fatura no veya KDV bilgisi (en fazla 200 karakter).\n` +
                `- Güven seviyesi (confidence): "high", "medium" veya "low".`,
            },
          ],
        },
        config: {
          systemInstruction:
            'Sen hassas çalışan bir Türkçe fatura, fiş ve banka dekontu OCR veri çıkarma asistanısın. Sadece görselde gördüğün gerçek değerleri JSON şemasına uygun döndür.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: 'İşletme veya işlem başlığı' },
              merchant: { type: Type.STRING, description: 'Kurum veya mağaza adı' },
              amount: { type: Type.NUMBER, description: 'Toplam tutar (pozitif sayı)' },
              date: { type: Type.STRING, description: 'YYYY-MM-DD formatında tarih' },
              type: { type: Type.STRING, description: 'expense veya income' },
              category: { type: Type.STRING, description: 'Eşleşen kategori adı' },
              notes: { type: Type.STRING, description: 'Fatura veya dekont detay özeti' },
              confidence: { type: Type.STRING, description: 'high, medium veya low' },
            },
            required: ['title', 'amount', 'date', 'type', 'category', 'notes', 'confidence'],
          },
        },
      };

      let response: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
      let lastErr: unknown = null;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          response = await ai.models.generateContent(requestPayload);
          break;
        } catch (err) {
          lastErr = err;
          const msg = err instanceof Error ? err.message : String(err);
          const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('429');
          if (!isTransient || attempt === 2) {
            throw err;
          }
          await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
        }
      }

      if (!response) {
        throw lastErr ?? new Error('OCR yanıtı alınamadı.');
      }

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText) as Record<string, unknown>;

      const txType = parsed.type === 'income' ? 'income' : 'expense';
      const validCategories = txType === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
      const rawCat = typeof parsed.category === 'string' ? parsed.category.trim() : '';
      const category = validCategories.includes(rawCat)
        ? rawCat
        : txType === 'income'
          ? 'Diğer Gelir'
          : 'Diğer Gider';

      const amountNum = Number(parsed.amount);
      const amount = Number.isFinite(amountNum) && amountNum > 0 ? Math.round(amountNum * 100) / 100 : 0;

      const rawDate = typeof parsed.date === 'string' ? parsed.date.trim() : '';
      const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : todayIso;

      const title =
        typeof parsed.title === 'string' && parsed.title.trim().length > 0
          ? parsed.title.trim().slice(0, 120)
          : typeof parsed.merchant === 'string' && parsed.merchant.trim().length > 0
            ? parsed.merchant.trim().slice(0, 120)
            : 'Taranan Fatura';

      const notes =
        typeof parsed.notes === 'string' ? parsed.notes.trim().slice(0, 350) : '';

      const confidence =
        parsed.confidence === 'high' || parsed.confidence === 'medium' || parsed.confidence === 'low'
          ? parsed.confidence
          : 'medium';

      res.json({
        title,
        amount,
        date,
        type: txType,
        category,
        notes,
        confidence,
      });
    } catch (error) {
      console.error('OCR processing error:', error);
      const message = error instanceof Error ? error.message : 'Bilinmeyen OCR hatası';
      if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
        res.status(403).json({
          error: 'Gemini API anahtarı geçersiz veya yetkisiz. Lütfen Settings > Secrets panelini kontrol edin.',
        });
        return;
      }
      if (message.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: 'Gemini API kota sınırına ulaşıldı. Lütfen biraz bekleyin veya anahtarınızı kontrol edin.',
        });
        return;
      }
      if (message.includes('503') || message.includes('UNAVAILABLE')) {
        res.status(503).json({
          error: 'Yapay zeka OCR servisi şu anda yoğun. Lütfen birkaç saniye sonra tekrar deneyin veya sağdaki alandan bilgileri elle kaydedin.',
        });
        return;
      }
      res.status(502).json({
        error: 'Fatura okunurken beklenmeyen bir hata oluştu. Bilgileri sağdaki formdan elle düzenleyip kaydedebilirsiniz.',
      });
    }
  });

  app.post('/api/ocr/statement', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Çok fazla ekstre tarama isteği gönderildi. Lütfen bir dakika bekleyip tekrar deneyin.',
      });
      return;
    }

    const body = req.body as
      | { mimeType?: unknown; base64Data?: unknown; textContent?: unknown }
      | undefined;
    const mimeType = typeof body?.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
    const base64DataRaw = typeof body?.base64Data === 'string' ? body.base64Data.trim() : '';
    const textContent = typeof body?.textContent === 'string' ? body.textContent.trim() : '';

    const isBinary = ALLOWED_STATEMENT_BINARY_MIMES.has(mimeType);
    const isText = ALLOWED_STATEMENT_TEXT_MIMES.has(mimeType);

    if (!isBinary && !isText) {
      res.status(400).json({
        error: 'Desteklenmeyen ekstre formatı. PDF, JPEG/PNG/WebP görseli veya CSV/TXT dosyası yükleyin.',
      });
      return;
    }

    let cleanBase64 = '';
    if (isBinary) {
      if (!base64DataRaw || base64DataRaw.length > MAX_STATEMENT_BASE64_LENGTH) {
        res.status(400).json({
          error: 'Ekstre dosyası geçersiz veya çok büyük (en fazla 10 MB).',
        });
        return;
      }
      cleanBase64 = base64DataRaw.replace(/^data:[a-zA-Z0-9/+.-]+;base64,/, '');
      if (!/^[A-Za-z0-9+/=]+$/.test(cleanBase64)) {
        res.status(400).json({
          error: 'Geçersiz base64 ekstre dosya verisi.',
        });
        return;
      }
    } else if (!textContent || textContent.length > MAX_STATEMENT_TEXT_LENGTH) {
      res.status(400).json({
        error: 'Metin/CSV ekstre içeriği boş veya çok büyük.',
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Ekstre okuma servisi için GEMINI_API_KEY yapılandırılmamış. Ayarlar > Secrets panelinden anahtarınızı ekleyin.',
      });
      return;
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const statementPrompt =
      `Bu bir kredi kartı hesap ekstresidir. Ekstredeki tüm gerçek harcama, taksit ve varsa karta yapılan ödeme/iade satırlarını eksiksiz çıkar.\n` +
      `- Toplam dönem borcu / devreden bakiye / asgari ödeme özet satırlarını İŞLEM OLARAK EKLEME; sadece tekil harcama ve kart ödeme/iade hareketlerini çıkar.\n` +
      `- Tutar (amount): Pozitif sayı (ör. 1245.90).\n` +
      `- Tarih (date): YYYY-MM-DD formatında işlem tarihi (yıl eksikse ${todayIso.slice(0, 4)} varsay, hiç yoksa ${todayIso}).\n` +
      `- Tür (type): Harcama/taksit/nakit çekim/aidat ise "expense", karta yapılan borç ödemesi veya iade/puan düşümü ise "income".\n` +
      `- Kategori (category): "expense" için şu listeden en uygununu seç: ${EXPENSE_CATEGORIES.join(', ')}. "income" için şu listeden seç: ${INCOME_CATEGORIES.join(', ')}.\n` +
      `- Başlık (title): Kısa, net işyeri veya işlem açıklaması (en fazla 100 karakter).\n` +
      `- Notlar (notes): Taksit bilgisi (ör. "3/6 taksit") veya ek detay varsa yaz, yoksa boş bırak.`;

    try {
      const contentsPart = isBinary
        ? [
            {
              inlineData: {
                mimeType,
                data: cleanBase64,
              },
            },
            { text: statementPrompt },
          ]
        : [{ text: `${statementPrompt}\n\nEKSTRE METNİ:\n${textContent}` }];

      const requestPayload = {
        model: 'gemini-4-hydrogen',
        contents: { parts: contentsPart },
        config: {
          systemInstruction:
            'Sen hassas çalışan bir Türkçe banka/kredi kartı ekstresi veri çıkarma asistanısın. Yalnızca ekstrede gördüğün gerçek işlem satırlarını JSON şemasına uygun döndür; asla uydurma veri ekleme.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              statementLabel: {
                type: Type.STRING,
                description: 'Kart adı veya ekstre dönemi özeti (ör. Enpara Kredi Kartı Aralık 2026)',
              },
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    date: { type: Type.STRING, description: 'YYYY-MM-DD formatında tarih' },
                    title: { type: Type.STRING, description: 'İşyeri veya harcama açıklaması' },
                    amount: { type: Type.NUMBER, description: 'Pozitif tutar' },
                    type: { type: Type.STRING, description: 'expense veya income' },
                    category: { type: Type.STRING, description: 'Kategori adı' },
                    notes: { type: Type.STRING, description: 'Taksit veya ek not' },
                  },
                  required: ['date', 'title', 'amount', 'type', 'category', 'notes'],
                },
              },
            },
            required: ['statementLabel', 'items'],
          },
        },
      };

      let response: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
      let lastErr: unknown = null;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          response = await ai.models.generateContent(requestPayload);
          break;
        } catch (err) {
          lastErr = err;
          const msg = err instanceof Error ? err.message : String(err);
          const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('429');
          if (!isTransient || attempt === 2) {
            throw err;
          }
          await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
        }
      }

      if (!response) {
        throw lastErr ?? new Error('Ekstre yanıtı alınamadı.');
      }

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText) as {
        statementLabel?: unknown;
        items?: unknown;
      };

      const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
      const items = rawItems
        .map((raw) => {
          if (!raw || typeof raw !== 'object') return null;
          const item = raw as Record<string, unknown>;
          const txType = item.type === 'income' ? 'income' : 'expense';
          const validCats = txType === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
          const rawCat = typeof item.category === 'string' ? item.category.trim() : '';
          const category = validCats.includes(rawCat)
            ? rawCat
            : txType === 'income'
              ? 'Kart Ödemesi'
              : 'Diğer Gider';
          const amtNum = Number(item.amount);
          const amount = Number.isFinite(amtNum) && amtNum > 0 ? Math.round(amtNum * 100) / 100 : 0;
          if (amount <= 0) return null;

          const rawDate = typeof item.date === 'string' ? item.date.trim() : '';
          const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : todayIso;
          const title =
            typeof item.title === 'string' && item.title.trim().length > 0
              ? item.title.trim().slice(0, 120)
              : category;
          const notes = typeof item.notes === 'string' ? item.notes.trim().slice(0, 250) : '';

          return { date, title, amount, type: txType, category, notes };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      const statementLabel =
        typeof parsed.statementLabel === 'string' && parsed.statementLabel.trim().length > 0
          ? parsed.statementLabel.trim().slice(0, 100)
          : 'Kredi Kartı Ekstresi';

      res.json({ statementLabel, items });
    } catch (error) {
      console.error('Statement OCR error:', error);
      const message = error instanceof Error ? error.message : 'Bilinmeyen ekstre hatası';
      if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
        res.status(403).json({
          error: 'Gemini API anahtarı geçersiz veya yetkisiz. Lütfen Settings > Secrets panelini kontrol edin.',
        });
        return;
      }
      if (message.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: 'Gemini API kota sınırına ulaşıldı. Lütfen biraz bekleyin veya anahtarınızı kontrol edin.',
        });
        return;
      }
      if (message.includes('503') || message.includes('UNAVAILABLE')) {
        res.status(503).json({
          error: 'Ekstre okuma servisi şu anda yoğun. Lütfen birkaç saniye sonra tekrar deneyin.',
        });
        return;
      }
      res.status(502).json({
        error: 'Ekstre okunurken beklenmeyen bir hata oluştu. Lütfen dosya formatını kontrol edip tekrar deneyin.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KasaDefteri server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
