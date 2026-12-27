// يرسم الفائدة صورةً للمشاركة بألوان التطبيق وخطوطه، ويطول ارتفاعها مع النص.
import type { NoteInput } from '../lib/models';
import type { NoteSource } from '../lib/notes';
import { UserFacingError } from '../lib/models';

const W = 1080;
const INNER = 860;
const MAX_H = 15_000; // حد مساحة الرسم في متصفحات الهاتف
const [GREEN, GOLD, TITLE, TEXT] = ['#263b33', '#d8b878', '#e6c88c', '#f7efdf'];
const amiri = (size: number, weight = 400) => `${weight} ${size}px Amiri, serif`;
const cairo = (size: number, weight = 400) => `${weight} ${size}px Cairo, sans-serif`;

/** يقسم النص على أسطر لا تتجاوز [width]. الكلمة الأطول من السطر تُقسم. */
export function wrapText(text: string, width: number, measure: (s: string) => number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (let word of paragraph.split(/\s+/).filter(Boolean)) {
      if (line && measure(`${line} ${word}`) <= width) {
        line += ` ${word}`;
        continue;
      }
      if (line) lines.push(line);
      while (measure(word) > width && word.length > 1) {
        let n = word.length - 1;
        while (n > 1 && measure(word.slice(0, n)) > width) n--;
        lines.push(word.slice(0, n));
        word = word.slice(n);
      }
      line = word;
    }
    lines.push(line);
  }
  return lines;
}

export async function renderNote(note: NoteInput, source: NoteSource, photo?: Blob, comment?: string): Promise<Blob> {
  // الخطوط لا تُحمَّل للرسم من نفسها
  await Promise.all([amiri(40), amiri(40, 700), cairo(40), cairo(40, 700)].map((f) => document.fonts.load(f, 'نص text ١٢')));
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const blocks: { height: number; draw: (y: number) => void }[] = [];
  const gap = (height: number) => blocks.push({ height, draw: () => {} });
  const put = (line: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = 'center') => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.direction = 'rtl';
    ctx.textBaseline = 'middle';
    ctx.fillText(line, x, y);
  };
  const text = (t: string, font: string, color: string, lineHeight: number) => {
    ctx.font = font;
    for (const line of wrapText(t, INNER, (s) => ctx.measureText(s).width)) {
      blocks.push({ height: lineHeight, draw: (y) => put(line, W / 2, y + lineHeight / 2, font, color) });
    }
  };

  text(note.title, cairo(46, 700), TITLE, 74);
  gap(36);

  if (note.kind === 'poetry' && note.verses?.length) {
    const COL = (INNER - 40) / 2;
    ctx.font = amiri(50);
    const widest = Math.max(...note.verses.flatMap(([a, b]) => (b ? [a, b] : [])).map((s) => ctx.measureText(s).width), 1);
    const size = Math.min(50, Math.floor((50 * COL) / widest));
    for (const [a, b] of note.verses) {
      const both = a && b;
      if (both && size >= 28) {
        blocks.push({
          height: 92,
          draw: (y) => {
            put(a, W / 2 + 20 + COL / 2, y + 46, amiri(size), TEXT);
            put(b, W / 2 - 20 - COL / 2, y + 46, amiri(size), TEXT);
          },
        });
      } else {
        // شطر واحد، أو أبيات أطول من أن تُقرأ في عمودين
        for (const part of [a, b].filter(Boolean)) text(part, amiri(48), TEXT, 84);
        gap(16);
      }
    }
    gap(24);
  } else if (note.kind !== 'poetry' && note.text) {
    const size = note.text.length > 1500 ? 42 : note.text.length > 500 ? 50 : 60;
    text(note.text, amiri(size), TEXT, size * 1.85);
    gap(24);
  }

  const bitmap = photo && (await createImageBitmap(photo));
  if (bitmap) {
    const height = (bitmap.height * INNER) / bitmap.width;
    blocks.push({ height, draw: (y) => ctx.drawImage(bitmap, (W - INNER) / 2, y, INNER, height) });
    gap(40);
  }
  if (comment) {
    text('تعليقي', cairo(32, 700), TITLE, 54);
    text(comment, cairo(36), TEXT, 62);
    gap(24);
  }
  blocks.push({
    height: 50,
    draw: (y) => {
      ctx.fillStyle = GOLD;
      ctx.fillRect(W / 2 - 80, y + 20, 160, 2);
    },
  });
  const from = [source.title, source.writer].filter(Boolean).join('، ');
  if (from) text(from, cairo(36, 700), TEXT, 60);
  if (source.place) text(source.place, cairo(34), TEXT, 56);
  gap(20);
  text('الخزانة الجوهرية', amiri(38, 700), TITLE, 64);

  const MARGIN = 100;
  const height = blocks.reduce((n, b) => n + b.height, 0) + MARGIN * 2;
  // shortcut: نص طويل جداً تصغر صورته كلها حتى تناسب حد المتصفح؛ تُقسم على عدة صور إن احتاج المستخدم ذلك
  const scale = Math.min(1, MAX_H / height);
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(height * scale);
  ctx.scale(scale, scale);
  ctx.fillStyle = GREEN;
  ctx.fillRect(0, 0, W, height);
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 3;
  ctx.strokeRect(36, 36, W - 72, height - 72);
  let y = MARGIN;
  for (const b of blocks) {
    b.draw(y);
    y += b.height;
  }
  bitmap?.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new UserFacingError('تعذّر إنشاء الصورة'))), photo ? 'image/jpeg' : 'image/png', 0.92),
  );
}
