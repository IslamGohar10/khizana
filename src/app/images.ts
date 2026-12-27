import { UserFacingError } from '../lib/models';
import type { Crop } from './Cropper';

/** يقص الصورة إن طُلب، ويصغّرها لتناسب maxW×maxH، ويحفظها JPEG. */
export async function resizeImage(file: Blob, maxW: number, maxH: number, quality: number, crop: Crop = { left: 0, top: 0, right: 1, bottom: 1 }): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new UserFacingError('تعذّر قراءة الصورة');
  }
  const w = Math.max(1, (crop.right - crop.left) * bitmap.width);
  const h = Math.max(1, (crop.bottom - crop.top) * bitmap.height);
  const scale = Math.min(1, maxW / w, maxH / h);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  canvas.getContext('2d')!.drawImage(bitmap, crop.left * bitmap.width, crop.top * bitmap.height, w, h, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new UserFacingError('تعذّر حفظ الصورة'))), 'image/jpeg', quality),
  );
}
