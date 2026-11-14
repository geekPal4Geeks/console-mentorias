-- Recordatorio por Slack antes de cada mentoría (por defecto 2 h antes), con botones Confirmar / Cancelar.
-- `reminder_sent_at` evita mandarlo dos veces; las confirmaciones usan las columnas que ya existían
-- (`student_confirmed_at`, `mentor_confirmed_at`).
alter table bookings add column reminder_sent_at timestamptz;

create index if not exists bookings_reminder_idx on bookings (starts_at)
  where status in ('booked', 'confirmed') and reminder_sent_at is null;
