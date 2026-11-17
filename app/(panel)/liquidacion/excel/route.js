// Liquidación de un periodo en un solo Excel, con tres hojas: Resumen, Detalle y Ajustes. Solo staff.
import { academyName } from '../../../../src/domain/academies.js';
import { staffScope } from '../../../../src/web/staffAccess.js';
import { readPayrollQuery, loadStaffPayroll } from '../../../../src/web/payrollView.js';
import { payrollExport, excelSheet } from '../../../../src/web/payrollExport.js';
import { buildWorkbook, xlsxResponse } from '../../../../src/web/spreadsheet.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const scope = await staffScope(params.sede);
  if (!scope) return new Response('No autorizado', { status: 401 });

  const { zone, type, month, period } = readPayrollQuery(params);
  const { rows, adjustments, personOf } = await loadStaffPayroll({ period, zone, academyIds: scope.selected });
  const sheets = payrollExport({ rows, adjustments, personOf, zone, period });
  const buffer = await buildWorkbook([excelSheet(sheets.resumen), excelSheet(sheets.detalle), excelSheet(sheets.ajustes)]);

  const cut = type === 'monthly' ? 'mes-calendario' : 'academico';
  const sede = scope.value ? `-${academyName(scope.value).normalize('NFD').toLowerCase().replace(/[^a-z]/g, '')}` : '';
  return xlsxResponse(buffer, `liquidacion-${cut}-${month}${sede}.xlsx`);
}
