// Descarga en Excel de las reservas filtradas (mismas columnas que el CSV). Solo staff.
import { createBookingRepositoryFromEnv } from '../../../../src/integrations/bookingRepository.js';
import { bookingExportColumns } from '../../../../src/web/bookingExport.js';
import { readBookingFilters } from '../../../../src/web/bookingFilters.js';
import { staffScope } from '../../../../src/web/staffAccess.js';
import { displayTimezone } from '../../../../src/web/currentUser.js';
import { buildWorkbook, xlsxResponse } from '../../../../src/web/spreadsheet.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const scope = await staffScope(params.sede);
  if (!scope) return new Response('No autorizado', { status: 401 });
  const filters = readBookingFilters(params, new Date(), displayTimezone());
  const bookings = (await createBookingRepositoryFromEnv().listBookingsForStaff(filters))
    .filter((b) => scope.selected.includes(Number(b.mentor?.academy_id)));

  const columns = bookingExportColumns().map((c) => ({ header: c.label, value: c.value, format: c.format, width: c.width }));
  const buffer = await buildWorkbook([{ name: 'Reservas', rows: bookings, columns }]);
  return xlsxResponse(buffer, `reservas-${filters.from}-a-${filters.to}.xlsx`);
}
