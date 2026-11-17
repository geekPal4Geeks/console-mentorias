// Columnas de las descargas de la liquidación, compartidas por el CSV y el Excel.
// `csv`: encabezado técnico del CSV (no cambiar: puede haber planillas que lo lean); `label`: encabezado del Excel.
import { payrollByPerson, ADJUSTMENT_KINDS } from '../domain/payroll.js';
import { academyName } from '../domain/academies.js';
import { localDate } from '../domain/availability.js';
import { PAY_STATUS_LABEL } from './payrollView.js';

const PAID = new Set(['paid', 'unheld_paid']);

export function payrollExport({ rows, adjustments, personOf, zone, period }) {
  return {
    resumen: {
      name: 'Resumen',
      rows: payrollByPerson(rows, personOf, adjustments),
      columns: [
        { csv: 'mentor', label: 'Mentor', value: (p) => p.name, width: 28 },
        { csv: 'email', label: 'Email', value: (p) => p.email, width: 32 },
        { csv: 'sede', label: 'Sede', value: (p) => academyName(p.academyId) },
        { csv: 'mentorias_realizadas_a_pagar', label: 'Realizadas a pagar', value: (p) => p.paid, format: 'number' },
        { csv: 'no_realizadas_a_pagar', label: 'No realizadas a pagar', value: (p) => p.unheldPaid, format: 'number' },
        { csv: 'horas_extra', label: 'Horas extra', value: (p) => p.extraHours, format: 'number' },
        { csv: 'total_horas', label: 'Total horas', value: (p) => p.totalHours, format: 'number' },
        { csv: 'importe_horas_extra', label: 'Importe horas extra', value: (p) => Object.entries(p.extraAmounts).map(([currency, value]) => `${value} ${currency}`.trim()).join(' + ') },
        { csv: 'ausencias_dias', label: 'Ausencias (días)', value: (p) => p.absenceDays, format: 'number' },
        { csv: 'no_corresponden', label: 'No corresponden', value: (p) => p.notDue, format: 'number' },
        { csv: 'no_realizadas', label: 'No realizadas', value: (p) => p.notHeld, format: 'number' },
        { csv: 'periodo_desde', label: 'Periodo desde', value: () => period.from, format: 'date' },
        { csv: 'periodo_hasta', label: 'Periodo hasta', value: () => period.to, format: 'date' },
      ],
    },
    detalle: {
      name: 'Detalle',
      rows,
      columns: [
        { csv: 'mentor', label: 'Mentor', value: (r) => personOf(r.mentorId).name, width: 28 },
        { csv: 'email_mentor', label: 'Email del mentor', value: (r) => personOf(r.mentorId).email, width: 32 },
        { csv: 'sede', label: 'Sede', value: (r) => academyName(personOf(r.mentorId).academyId) },
        { csv: 'fecha', label: 'Fecha', value: (r) => localDate(r.at, zone), format: 'date' },
        { csv: 'inicio_utc', label: 'Inicio (UTC)', value: (r) => new Date(r.at).toISOString(), format: 'datetime', width: 18 },
        { csv: 'alumno', label: 'Alumno', value: (r) => r.studentName, width: 28 },
        { csv: 'tipo', label: 'Tipo', value: (r) => r.service?.name, width: 24 },
        { csv: 'minutos', label: 'Minutos', value: (r) => r.minutes, format: 'number' },
        { csv: 'estado', label: 'Estado', value: (r) => PAY_STATUS_LABEL[r.status], width: 24 },
        { csv: 'motivo', label: 'Motivo', value: (r) => r.reason, width: 40 },
        { csv: 'horas_a_pagar', label: 'Horas a pagar', value: (r) => (PAID.has(r.status) ? 1 : 0), format: 'number' },
      ],
    },
    ajustes: {
      name: 'Ajustes',
      rows: adjustments,
      columns: [
        { csv: 'fecha', label: 'Fecha', value: (a) => a.occurred_on, format: 'date' },
        { csv: 'mentor', label: 'Mentor', value: (a) => a.mentor_name, width: 28 },
        { csv: 'email_mentor', label: 'Email del mentor', value: (a) => a.mentor_email, width: 32 },
        { csv: 'sede_que_paga', label: 'Sede que paga', value: (a) => academyName(a.academy_id) },
        { csv: 'tipo', label: 'Tipo', value: (a) => ADJUSTMENT_KINDS[a.kind] },
        { csv: 'cantidad', label: 'Cantidad', value: (a) => a.quantity, format: 'number' },
        { csv: 'unidad', label: 'Unidad', value: (a) => (a.kind === 'absence' ? 'días' : 'horas') },
        { csv: 'valor_hora', label: 'Valor de la hora', value: (a) => a.hourly_rate, format: 'number' },
        { csv: 'moneda', label: 'Moneda', value: (a) => a.currency },
        { csv: 'comentario', label: 'Comentario', value: (a) => a.comment, width: 40 },
        { csv: 'cargado_por', label: 'Cargado por', value: (a) => a.created_by_email, width: 30 },
      ],
    },
  };
}

/** Columnas para toCsv (encabezados técnicos). */
export const csvColumns = (sheet) => sheet.columns.map((c) => ({ header: c.csv, value: c.value }));
/** Hoja para buildWorkbook (encabezados legibles). */
export const excelSheet = (sheet) => ({ name: sheet.name, rows: sheet.rows, columns: sheet.columns.map((c) => ({ ...c, header: c.label })) });
