-- Índices para las consultas más usadas que todavía no tenían uno.
-- Solo agregan índices: no cambian datos. Se pueden aplicar en cualquier momento.

-- Historial de una reserva (detalle en Reservas).
create index if not exists booking_events_booking_idx on booking_events (booking_id, occurred_at);

-- Reservas de un mentor en un rango de fechas, en cualquier estado (historial de Mi agenda, Mis mentorías y pago, Liquidación).
-- Los índices que ya había solo cubren las reservas abiertas.
create index if not exists bookings_mentor_starts_idx on bookings (mentor_id, starts_at);

-- Listado y exportación de Reservas por rango de fechas, en cualquier estado.
create index if not exists bookings_starts_idx on bookings (starts_at);

-- Horarios de cada tipo de mentoría y tipos de cada mentor (página de reserva del alumno y Mi agenda).
create index if not exists availability_rules_type_idx on availability_rules (booking_type_id);
create index if not exists booking_types_mentor_idx on booking_types (mentor_id);
