-- Conexión de cada mentor (persona) con su Google Calendar.
create table google_connections (
  user_id bigint primary key,            -- usuario de 4Geeks del mentor
  google_email text,
  refresh_token_enc text not null,       -- cifrado con GOOGLE_TOKEN_SECRET
  calendar_id text,                      -- calendario "Mentorías 4Geeks" creado por la app
  connected_at timestamptz not null default now(),
  last_error text
);
alter table google_connections enable row level security;

-- Evento creado en el calendario del mentor (con el alumno invitado).
alter table bookings add column google_calendar_id text;
alter table bookings add column google_event_id text;
