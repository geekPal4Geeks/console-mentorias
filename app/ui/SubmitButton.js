'use client';

import { useFormStatus } from 'react-dom';

// Botón de enviar que se bloquea y cambia de texto mientras el formulario se está enviando
// ("Reservando…"), para que nadie haga doble clic ni se quede sin saber si pasó algo.
export default function SubmitButton({ children, pendingLabel, className = 'btn-primary', ...rest }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending} aria-busy={pending} {...rest}>
      {pending ? (pendingLabel ?? children) : children}
    </button>
  );
}
