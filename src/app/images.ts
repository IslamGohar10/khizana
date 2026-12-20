import { UserFacingError } from '../lib/models';

/** يصغّر الصورة لتناسب maxW×maxH ويحفظها JPEG. */
export async function resizeImage(file: Blob, maxW: number, maxH: number, quality: number): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new UserFacingError('تعذّر قراءة الصورة');
  }
  const scale = Math.min(1, maxW / bitmap.width, maxH / bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new UserFacingError('تعذّر حفظ الصورة'))), 'image/jpeg', quality),
  );
}
