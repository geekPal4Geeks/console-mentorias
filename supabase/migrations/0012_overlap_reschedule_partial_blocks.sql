-- 1) Un mentor (la persona, con todos sus perfiles) no puede tener dos reservas abiertas que se pisen,
--    aunque empiecen a horas distintas o sean de perfiles distintos.
create extension if not exists btree_gist;

alter table bookings add column mentor_user_id bigint;   -- usuario de 4Geeks del mentor al reservar
update bookings b set mentor_user_id = m.user_id from mentors m where m.id = b.mentor_id;

-- Si un perfil no tiene usuario, se usa su id en negativo para que igual no se pise consigo mismo.
alter table bookings add constraint bookings_no_overlap exclude using gist (
  (coalesce(mentor_user_id, -mentor_id)) with =,
  tstzrange(starts_at, ends_at) with &&
) where (status in ('booked', 'confirmed'));

-- 2) Reprogramar en un solo paso: o se libera la vieja y se crea la nueva, o no cambia nada.
--    Devuelve el id de la reserva nueva. Errores: P0001 'not_reschedulable' si la vieja ya no se puede mover;
--    23P01 / 23505 si el horario nuevo ya está tomado.
create or replace function reschedule_booking(
  p_old_id uuid,
  p_mentee_id bigint,
  p_mentor_id bigint,
  p_mentor_user_id bigint,
  p_booking_type_id bigint,
  p_mentee_email text,
  p_mentee_name text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_topic text,
  p_mentee_timezone text
) returns uuid
language plpgsql
set search_path = public
as $$
declare
  new_id uuid;
begin
  update bookings set status = 'rescheduled'
    where id = p_old_id and mentee_id = p_mentee_id
      and status in ('booked', 'confirmed') and starts_at > now();
  if not found then
    raise exception 'not_reschedulable' using errcode = 'P0001';
  end if;

  insert into bookings (mentor_id, mentor_user_id, booking_type_id, mentee_id, mentee_email, mentee_name, starts_at, ends_at, topic, mentee_timezone)
    values (p_mentor_id, p_mentor_user_id, p_booking_type_id, p_mentee_id, p_mentee_email, p_mentee_name, p_starts_at, p_ends_at, p_topic, p_mentee_timezone)
    returning id into new_id;

  update bookings set rescheduled_to = new_id where id = p_old_id;
  insert into booking_events (booking_id, event_type, detail) values
    (p_old_id, 'rescheduled', jsonb_build_object('to', new_id)),
    (new_id, 'created', jsonb_build_object('by', 'student', 'rescheduled_from', p_old_id));
  return new_id;
end;
$$;

-- Solo el servidor (clave secreta) puede llamarla.
revoke execute on function reschedule_booking(uuid, bigint, bigint, bigint, bigint, text, text, timestamptz, timestamptz, text, text) from public, anon, authenticated;
grant execute on function reschedule_booking(uuid, bigint, bigint, bigint, bigint, text, text, timestamptz, timestamptz, text, text) to service_role;

-- 3) Bloqueos por horas: además de días enteros, un bloqueo puede tener hora de inicio y fin
--    (en la zona horaria del mentor). Sin horas = día entero. Puede haber varios bloqueos el mismo día.
alter table mentor_blocked_dates
  add column start_time time,
  add column end_time time,
  add constraint mentor_blocked_dates_times check (
    (start_time is null and end_time is null) or (start_time is not null and end_time is not null and end_time > start_time)
  );
alter table mentor_blocked_dates drop constraint if exists mentor_blocked_dates_user_id_blocked_on_key;
create index if not exists mentor_blocked_dates_user_idx on mentor_blocked_dates (user_id, blocked_on);
