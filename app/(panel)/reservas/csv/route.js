// Descarga en CSV de las reservas filtradas. Solo staff.
import { createBookingRepositoryFromEnv } from '../../../../src/integrations/bookingRepository.js';
import { toCsv } from '../../../../src/domain/bookingReport.js';
import { bookingExportColumns } from '../../../../src/web/bookingExport.js';
import { readBookingFilters } from '../../../../src/web/bookingFilters.js';
import { staffScope } from '../../../../src/web/staffAccess.js';
import { displayTimezone } from '../../../../src/web/currentUser.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const scope = await staffScope(params.sede);
  if (!scope) return new Response('No autorizado', { status: 401 });
  const filters = readBookingFilters(params, new Date(), displayTimezone());
  const bookings = (await createBookingRepositoryFromEnv().listBookingsForStaff(filters))
    .filter((b) => scope.selected.includes(Number(b.mentor?.academy_id)));

  const csv = toCsv(bookings, bookingExportColumns().map((c) => ({ header: c.csv, value: c.value })));

  // El BOM hace que Excel abra bien los acentos.
  return new Response(`﻿${csv}`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="reservas-${filters.from}-a-${filters.to}.csv"`,
    },
  });
}
