'use client';

import ErrorView from '../ui/ErrorView.js';

// Next.js muestra esto cuando una página de esta sección falla (por ejemplo, si no responde la base).
export default function Error({ error, retry }) {
  return <ErrorView error={error} retry={retry} homeHref="/mis-reservas" />;
}
