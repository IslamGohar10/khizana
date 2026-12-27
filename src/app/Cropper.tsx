import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Icon, toast } from './ui';

/** حدود القص كنسب من 0 إلى 1. */
export interface Crop {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
const MIN = 0.05;
const CORNERS = [
  ['top', 'right', 'أعلى اليمين'],
  ['top', 'left', 'أعلى اليسار'],
  ['bottom', 'right', 'أسفل اليمين'],
  ['bottom', 'left', 'أسفل اليسار'],
] as const;

export function Cropper({ file, onDone, onCancel }: { file: Blob; onDone: (crop: Crop) => void; onCancel: () => void }) {
  const [url, setUrl] = useState<string>();
  const [crop, setCrop] = useState<Crop>({ left: 0, top: 0, right: 1, bottom: 1 });
  const box = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  useEffect(() => dialog.current?.showModal(), []);

  const move = (v: 'top' | 'bottom', h: 'left' | 'right', x: number, y: number) =>
    setCrop((c) => ({
      ...c,
      [h]: h === 'left' ? Math.min(Math.max(0, x), c.right - MIN) : Math.max(Math.min(1, x), c.left + MIN),
      [v]: v === 'top' ? Math.min(Math.max(0, y), c.bottom - MIN) : Math.max(Math.min(1, y), c.top + MIN),
    }));
  const onPointerMove = (e: PointerEvent, v: 'top' | 'bottom', h: 'left' | 'right') => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const r = box.current!.getBoundingClientRect();
    move(v, h, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  };
  const onKeyDown = (e: KeyboardEvent, v: 'top' | 'bottom', h: 'left' | 'right') => {
    const step = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] }[e.key];
    if (!step) return;
    e.preventDefault();
    move(v, h, crop[h] + step[0], crop[v] + step[1]);
  };
  const pct = (n: number) => `${n * 100}%`;
  const area = { left: pct(crop.left), top: pct(crop.top), width: pct(crop.right - crop.left), height: pct(crop.bottom - crop.top) };

  return (
    <dialog
      ref={dialog}
      className="cropper"
      aria-label="قص الصورة"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
    >
      <div className="crop-box" ref={box}>
        {url && (
          <img
            src={url}
            alt=""
            draggable={false}
            onError={() => {
              toast('تعذّر قراءة الصورة');
              onCancel();
            }}
          />
        )}
        <div className="crop-shade">
          <div style={area} />
        </div>
        {CORNERS.map(([v, h, label]) => (
          <button
            key={label}
            type="button"
            className="crop-handle"
            aria-label={`${label}، حرّكه بالأسهم`}
            style={{ left: pct(crop[h]), top: pct(crop[v]) }}
            onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
            onPointerMove={(e) => onPointerMove(e, v, h)}
            onKeyDown={(e) => onKeyDown(e, v, h)}
          />
        ))}
      </div>
      <p>حرّك الزوايا لتحديد الفقرة</p>
      <div className="crop-actions">
        <button type="button" className="btn" onClick={() => onDone(crop)}>
          <Icon name="check" /> استخدام الصورة
        </button>
        <button type="button" className="btn outline" onClick={onCancel}>
          إلغاء
        </button>
      </div>
    </dialog>
  );
}
