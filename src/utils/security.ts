export function generateSafeId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20) || 'id';
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `${cleanPrefix}_${rand}`;
}

export async function sha256Hex(input: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hashPin(pin: string, salt: string): Promise<string> {
  return sha256Hex(`kasadefteri_pin_v1:${salt}:${pin}`);
}

export async function verifyPin(pin: string, salt: string, storedHash: string): Promise<boolean> {
  const computed = await hashPin(pin, salt);
  if (computed.length !== storedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < computed.length; i += 1) {
    diff |= computed.charCodeAt(i) ^ storedHash.charCodeAt(i);
  }
  return diff === 0;
}

export async function computePayloadChecksum(payload: unknown): Promise<string> {
  const hash = await sha256Hex(JSON.stringify(payload));
  return hash.slice(0, 32);
}

/**
 * Compresses receipt/invoice image client-side so it fits comfortably
 * inside Firestore's strict 200KB receipt rule limit and 1MB doc cap.
 */
export function compressReceiptImage(
  file: File,
  maxWidth = 960,
  quality = 0.72,
): Promise<{ dataUrl: string; mimeType: string; base64Data: string }> {
  return new Promise((resolve, reject) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      reject(new Error('Lütfen JPEG, PNG veya WebP formatında bir görsel seçin.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Dosya okunamadı.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Görsel dosyası bozuk veya desteklenmiyor.'));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Tarayıcı görsel işleme bağlamı oluşturulamadı.'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        let q = quality;
        let dataUrl = canvas.toDataURL('image/jpeg', q);
        while (dataUrl.length > 185000 && q > 0.35) {
          q -= 0.1;
          dataUrl = canvas.toDataURL('image/jpeg', q);
        }
        if (dataUrl.length > 195000) {
          reject(new Error('Görsel sıkıştırıldıktan sonra bile bulut sınırını aşıyor. Daha küçük bir görsel seçin.'));
          return;
        }
        const base64Data = dataUrl.replace(/^data:image\/jpeg;base64,/, '');
        resolve({ dataUrl, mimeType: 'image/jpeg', base64Data });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
