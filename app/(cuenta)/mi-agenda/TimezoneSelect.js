'use client';

import { useEffect, useState } from 'react';

// Selector de zona horaria. Detecta la del navegador: si el mentor todavía no guardó ninguna, la propone;
// si guardó otra distinta, ofrece cambiarla con un clic.
export default function TimezoneSelect({ zones, saved, fallback }) {
  const [value, setValue] = useState(saved || fallback);
  const [detected, setDetected] = useState(null);

  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!tz) return;
    setDetected(tz);
    if (!saved) setValue(tz);
  }, [saved]);

  const options = zones.includes(value) ? zones : [value, ...zones];

  return (
    <>
      <label className="field">
        <span className="field-label">Tu zona horaria</span>
        <select className="field-input" name="timezone" value={value} onChange={(event) => setValue(event.target.value)}>
          {options.map((z) => <option key={z} value={z}>{z.replaceAll('_', ' ')}</option>)}
        </select>
      </label>
      {detected && detected !== value && (
        <button type="button" className="link-button tz-hint" onClick={() => setValue(detected)}>
          Usar la de este dispositivo: {detected.replaceAll('_', ' ')}
        </button>
      )}
    </>
  );
}
