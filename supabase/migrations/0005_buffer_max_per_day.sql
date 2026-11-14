-- Como en Calendly: cada tipo de mentoría tiene su margen entre turnos y su máximo por día.
alter table booking_types
  add column buffer_minutes int not null default 0 check (buffer_minutes >= 0),
  add column max_per_day int check (max_per_day is null or max_per_day > 0);
