import { apiFetch } from './apiClient';

/**
 * Re-encodes uploaded image files through an offscreen canvas to strip EXIF,
 * camera serials, and embedded GPS metadata before storing in the vault.
 */
export async function stripMetadataAndCompress(
  file: File,
  maxDimension = 1400,
  quality = 0.86
): Promise<{ dataUrl: string; mimeType: 'image/jpeg' | 'image/png'; sizeBytes: number }> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('รองรับเฉพาะไฟล์ภาพ JPEG, PNG หรือ WEBP');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ภาพได้'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('ไฟล์ภาพไม่ถูกต้องหรือเสียหาย'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('ไม่สามารถประมวลผลภาพในเบราว์เซอร์ได้'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const mimeType: 'image/jpeg' | 'image/png' =
          file.type === 'image/png' && file.size < 900_000 ? 'image/png' : 'image/jpeg';
        const dataUrl = canvas.toDataURL(mimeType, quality);
        const base64Part = dataUrl.split(',')[1] || '';
        const sizeBytes = Math.round((base64Part.length * 3) / 4);
        resolve({ dataUrl, mimeType, sizeBytes });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Fetches an image URL (same-origin asset, protected R2 proxy, or data URL) and returns raw bytes
 * and inferred dimensions for embedding inside Word (.docx) documents.
 */
export async function loadImageBytesForDocx(
  url: string
): Promise<{ bytes: Uint8Array; type: 'jpg' | 'png'; width: number; height: number } | null> {
  try {
    let dataUrl = url;
    if (!url.startsWith('data:')) {
      const res = url.startsWith('/api/evidence/') ? await apiFetch(url) : await fetch(url);
      if (!res.ok) return null;
      const blob = await res.blob();
      dataUrl = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = () => reject(new Error('blob read failed'));
        r.readAsDataURL(blob);
      });
    }

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('image decode failed'));
      el.src = dataUrl;
    });

    const isPng = dataUrl.startsWith('data:image/png');
    const base64 = dataUrl.split(',')[1] || '';
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    return {
      bytes,
      type: isPng ? 'png' : 'jpg',
      width: img.naturalWidth || 800,
      height: img.naturalHeight || 600,
    };
  } catch {
    return null;
  }
}
