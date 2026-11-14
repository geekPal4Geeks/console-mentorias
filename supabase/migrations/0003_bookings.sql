-- Reservas: identificar al mentor por su usuario de 4Geeks y evitar reservas dobles.

alter table mentors add column user_id bigint;           -- id del usuario de 4Geeks del mentor
create unique index mentors_user_idx on mentors (user_id) where user_id is not null;

-- Un mentor no puede tener dos reservas abiertas que empiecen a la misma hora.
create unique index bookings_no_double_idx on bookings (mentor_id, starts_at)
  where status in ('booked', 'confirmed');

-- Disponibilidad: un bloque por día y tipo de mentoría es suficiente para empezar.
alter table availability_rules add constraint availability_rules_one_per_day unique (booking_type_id, weekday, start_time);
