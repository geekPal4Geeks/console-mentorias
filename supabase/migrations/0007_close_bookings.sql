-- Horas de anticipación para que una cancelación del alumno cuente "a tiempo", por tipo de mentoría.
-- Vacío = regla por defecto en el código: 6 h para mock interviews, 1 h para el resto.
alter table booking_types add column late_cancellation_hours int check (late_cancellation_hours is null or late_cancellation_hours >= 0);

-- Para cerrar reservas rápido.
create index if not exists bookings_open_starts_idx on bookings (starts_at) where status in ('booked', 'confirmed');
create index if not exists mentorship_sessions_booking_idx on mentorship_sessions (booking_id);
