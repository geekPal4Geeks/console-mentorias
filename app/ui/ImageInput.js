'use client';

import { useState } from 'react';

// Selector de imágenes que achica las fotos grandes en el navegador antes de enviarlas
// (lado mayor de 1600 px, en WebP). Así un comentario con varias capturas pesa poco
// y entra en el límite de envío del servidor. Los GIF se mandan tal cual para no perder la animación.
const MAX_SIDE = 1600;

async function shrink(file) {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 400 * 1024) return file;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.85));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.webp', { type: 'image/webp' });
  } catch {
    return file;
  }
}

export default function ImageInput({ name, accept, maxCount, hint }) {
  const [status, setStatus] = useState('');

  async function onChange(event) {
    const input = event.currentTarget;
    const files = [...(input.files ?? [])];
    if (!files.length) { setStatus(''); return; }
    if (files.length > maxCount) {
      setStatus(`Elegiste ${files.length}: solo se pueden adjuntar ${maxCount}.`);
      return;
    }
    setStatus('Preparando las imágenes…');
    const ready = await Promise.all(files.map(shrink));
    const transfer = new DataTransfer();
    ready.forEach((f) => transfer.items.add(f));
    input.files = transfer.files;
    const kb = Math.round(ready.reduce((sum, f) => sum + f.size, 0) / 1024);
    setStatus(`${ready.length} ${ready.length === 1 ? 'imagen lista' : 'imágenes listas'} (${kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`}).`);
  }

  return (
    <>
      <input className="field-input" type="file" name={name} accept={accept} multiple onChange={onChange} />
      <span className="field-hint" aria-live="polite">{status || hint}</span>
    </>
  );
}
