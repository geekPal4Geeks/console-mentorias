// Descarga en CSV de las reservas filtradas. Solo staff.
import { createBookingRepositoryFromEnv } from '../../../../src/integrations/bookingRepository.js';
import { STATUS_LABELS, toCsv } from '../../../../src/domain/bookingReport.js';
import { readBookingFilters } from '../../../../src/web/bookingFilters.js';
import { isStaffRequest } from '../../../../src/web/staffAccess.js';
import { displayTimezone } from '../../../../src/web/currentUser.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  if (!(await isStaffRequest())) return new Response('No autorizado', { status: 401 });

  const params = Object.fromEntries(new URL(request.url).searchParams);
  const filters = readBookingFilters(params, new Date(), displayTimezone());
  const bookings = await createBookingRepositoryFromEnv().listBookingsForStaff(filters);

  const csv = toCsv(bookings, [
    { header: 'inicio_utc', value: (b) => b.starts_at },
    { header: 'fin_utc', value: (b) => b.ends_at },
    { header: 'alumno', value: (b) => b.mentee_name },
    { header: 'email_alumno', value: (b) => b.mentee_email },
    { header: 'mentor', value: (b) => b.mentor?.name || b.mentor?.slug },
    { header: 'tipo', value: (b) => b.booking_type?.name },
    { header: 'estado', value: (b) => STATUS_LABELS[b.status] ?? b.status },
    { header: 'cancelada_en_utc', value: (b) => b.cancelled_at },
    { header: 'reservada_en_utc', value: (b) => b.created_at },
  ]);

  // El BOM hace que Excel abra bien los acentos.
  return new Response(`﻿${csv}`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="reservas-${filters.from}-a-${filters.to}.csv"`,
    },
  });
}
