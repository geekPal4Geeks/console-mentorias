'use client';

import { useState } from 'react';
import Link from 'next/link';
import { monthGrid, parseMonth, monthKey, addMonths } from '../../../../src/domain/calendarView.js';

const WEEKDAYS = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];

function monthTitle({ year, month }) {
  const text = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', month: 'long', year: 'numeric' })
    .format(new Date(Date.UTC(year, month - 1, 15)));
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function firstDayOfMonth(days, month) {
  const prefix = monthKey(month);
  return Object.keys(days).sort().find((d) => d.startsWith(prefix)) ?? null;
}

// Calendario + horarios. Todos los turnos de la ventana ya vienen del servidor,
// así que cambiar de día o de mes es instantáneo (no recarga la página).
// `preview`: el mentor mirando su propia agenda; ve los turnos pero no puede reservarlos.
export default function BookingPicker({ days, today, minMonth, maxMonth, initialMonth, initialDay, confirmBase, windowDays, preview = false }) {
  const [month, setMonth] = useState(parseMonth(initialMonth));
  const [day, setDay] = useState(initialDay);

  // Deja la selección en la URL (para recargar o compartir) sin pedir nada al servidor.
  function syncUrl(nextMonth, nextDay) {
    const url = new URL(window.location.href);
    url.searchParams.set('mes', monthKey(nextMonth));
    if (nextDay) url.searchParams.set('dia', nextDay);
    else url.searchParams.delete('dia');
    window.history.replaceState(null, '', url);
  }

  function selectDay(date) {
    setDay(date);
    syncUrl(month, date);
  }

  function goMonth(delta) {
    const next = addMonths(month, delta);
    const nextDay = firstDayOfMonth(days, next);
    setMonth(next);
    setDay(nextDay);
    syncUrl(next, nextDay);
  }

  const canPrev = monthKey(addMonths(month, -1)) >= minMonth;
  const canNext = monthKey(addMonths(month, 1)) <= maxMonth;
  const selected = day ? days[day] : null;

  return (
    <>
      <div className="booking-calendar">
        <h2 className="booking-step">Elige un día</h2>
        <div className="month-nav">
          {canPrev
            ? <button type="button" onClick={() => goMonth(-1)} aria-label="Mes anterior">‹</button>
            : <span aria-hidden="true">‹</span>}
          <span className="month-title" aria-live="polite">{monthTitle(month)}</span>
          {canNext
            ? <button type="button" onClick={() => goMonth(1)} aria-label="Mes siguiente">›</button>
            : <span aria-hidden="true">›</span>}
        </div>
        <table className="month-grid">
          <thead><tr>{WEEKDAYS.map((w) => <th key={w} scope="col">{w}</th>)}</tr></thead>
          <tbody>
            {monthGrid(month).map((week, i) => (
              <tr key={i}>
                {week.map((date, j) => {
                  if (!date) return <td key={j} />;
                  const label = Number(date.slice(8));
                  const info = days[date];
                  return (
                    <td key={j}>
                      {info ? (
                        <button
                          type="button"
                          onClick={() => selectDay(date)}
                          className={`day-cell is-available${date === day ? ' is-selected' : ''}`}
                          aria-pressed={date === day}
                          aria-label={`${info.title}, con horarios`}
                        >
                          {label}
                        </button>
                      ) : (
                        <span className={`day-cell${date === today ? ' is-today' : ''}`}>{label}</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {Object.keys(days).length === 0 && <p className="text-muted">No hay horarios libres en los próximos {windowDays} días.</p>}
      </div>

      <div className="booking-times">
        {selected ? (
          <>
            <h2 className="booking-step capitalize">{selected.title}</h2>
            <div className="time-list">
              {selected.slots.map((slot) => {
                const q = new URLSearchParams(confirmBase.query);
                q.set('inicio', slot.startsAt);
                if (preview) return <span key={slot.startsAt} className="time-button is-preview">{slot.time}</span>;
                return (
                  <Link key={slot.startsAt} className="time-button" href={`${confirmBase.path}?${q}`} prefetch={false}>
                    {slot.time}
                  </Link>
                );
              })}
            </div>
          </>
        ) : (
          <p className="text-muted">Elige un día marcado para ver los horarios.</p>
        )}
      </div>
    </>
  );
}
