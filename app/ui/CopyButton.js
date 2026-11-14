'use client';

import { useState } from 'react';

// Copia un texto (un link) al portapapeles y lo confirma por un momento.
export default function CopyButton({ text, label = 'Copiar' }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button type="button" className="copy-button" onClick={copy} aria-label={`${label}: ${text}`}>
      <span aria-live="polite">{copied ? '✓ Copiado' : label}</span>
    </button>
  );
}
