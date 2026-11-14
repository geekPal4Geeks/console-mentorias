-- Días que un mentor no atiende (vacaciones, un día libre). Son de la persona: valen para todos sus perfiles.
create table mentor_blocked_dates (
  id bigint generated always as identity primary key,
  user_id bigint not null,          -- usuario de 4Geeks del mentor
  blocked_on date not null,         -- fecha en la zona horaria del mentor
  note text,
  created_at timestamptz not null default now(),
  unique (user_id, blocked_on)
);
alter table mentor_blocked_dates enable row level security;
