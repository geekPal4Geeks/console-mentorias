// Columnas de la descarga de reservas, compartidas por el CSV y el Excel.
import { STATUS_LABELS } from '../domain/bookingReport.js';

export function bookingExportColumns() {
  return [
    { csv: 'inicio_utc', label: 'Inicio (UTC)', value: (b) => b.starts_at, format: 'datetime', width: 18 },
    { csv: 'fin_utc', label: 'Fin (UTC)', value: (b) => b.ends_at, format: 'datetime', width: 18 },
    { csv: 'alumno', label: 'Alumno', value: (b) => b.mentee_name, width: 28 },
    { csv: 'email_alumno', label: 'Email del alumno', value: (b) => b.mentee_email, width: 32 },
    { csv: 'mentor', label: 'Mentor', value: (b) => b.mentor?.name || b.mentor?.slug, width: 28 },
    { csv: 'tipo', label: 'Tipo', value: (b) => b.booking_type?.name, width: 24 },
    { csv: 'estado', label: 'Estado', value: (b) => STATUS_LABELS[b.status] ?? b.status, width: 26 },
    { csv: 'cancelada_en_utc', label: 'Cancelada (UTC)', value: (b) => b.cancelled_at, format: 'datetime', width: 18 },
    { csv: 'reservada_en_utc', label: 'Reservada (UTC)', value: (b) => b.created_at, format: 'datetime', width: 18 },
  ];
}
