// Descargas de la liquidación de un periodo: resumen por mentor, detalle de cada mentoría o ajustes. Solo staff.
import { toCsv } from '../../../../src/domain/bookingReport.js';
import { academyName } from '../../../../src/domain/academies.js';
import { staffScope } from '../../../../src/web/staffAccess.js';
import { readPayrollQuery, loadStaffPayroll } from '../../../../src/web/payrollView.js';
import { payrollExport, csvColumns } from '../../../../src/web/payrollExport.js';

export const dynamic = 'force-dynamic';

const FILES = ['resumen', 'detalle', 'ajustes'];

export async function GET(request) {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const scope = await staffScope(params.sede);
  if (!scope) return new Response('No autorizado', { status: 401 });

  const { zone, type, month, period } = readPayrollQuery(params);
  const { rows, adjustments, personOf } = await loadStaffPayroll({ period, zone, academyIds: scope.selected });
  const file = FILES.includes(params.archivo) ? params.archivo : 'resumen';

  const sheets = payrollExport({ rows, adjustments, personOf, zone, period });
  const sheet = sheets[file];
  const csv = toCsv(sheet.rows, csvColumns(sheet));

  const cut = type === 'monthly' ? 'mes-calendario' : 'academico';
  const sede = scope.value ? `-${academyName(scope.value).normalize('NFD').toLowerCase().replace(/[^a-z]/g, '')}` : '';
  // El BOM hace que Excel abra bien los acentos.
  return new Response(`﻿${csv}`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="liquidacion-${cut}-${month}${sede}-${file}.csv"`,
    },
  });
}
