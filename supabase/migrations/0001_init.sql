-- Esquema inicial de console-mentorias.
-- Los ids de BreatheCode se guardan tal cual para integrar con la plataforma después.

create table mentors (
  id bigint primary key,                 -- id del mentor en BreatheCode
  academy_id int not null,
  slug text not null unique,
  email text not null,
  name text,
  timezone text,                         -- BreatheCode lo trae vacío; lo define el mentor
  google_connected boolean not null default false,
  active boolean not null default true,
  synced_at timestamptz not null default now()
);

create table booking_types (
  id bigint generated always as identity primary key,
  mentor_id bigint not null references mentors(id),
  service_id bigint not null,            -- servicio de BreatheCode
  service_slug text not null,
  name text not null,
  duration_minutes int not null,
  tolerance_minutes int not null default 10,
  counts_for_monthly_limit boolean not null default true,
  active boolean not null default true,
  unique (mentor_id, service_id)
);

create table availability_rules (
  id bigint generated always as identity primary key,
  booking_type_id bigint not null references booking_types(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),  -- 0 = domingo
  start_time time not null,
  end_time time not null check (end_time > start_time),
  min_notice_hours int not null default 12,
  max_per_day int
);

create type booking_status as enum (
  'booked', 'confirmed', 'rescheduled',
  'cancelled_by_student_on_time', 'cancelled_by_student_late', 'cancelled_by_mentor',
  'completed', 'completed_late',
  'student_no_show', 'mentor_no_show', 'both_no_show'
);

create table bookings (
  id uuid primary key default gen_random_uuid(),
  mentor_id bigint not null references mentors(id),
  booking_type_id bigint not null references booking_types(id),
  mentee_id bigint not null,             -- id del alumno en BreatheCode
  mentee_email text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status booking_status not null default 'booked',
  cancelled_at timestamptz,
  rescheduled_to uuid references bookings(id),
  student_confirmed_at timestamptz,
  mentor_confirmed_at timestamptz,
  created_at timestamptz not null default now()
);

create index bookings_open_idx on bookings (mentor_id, starts_at) where status in ('booked', 'confirmed');
create index bookings_mentee_idx on bookings (mentee_id, starts_at);

create table mentorship_sessions (
  id bigint primary key,                 -- id de la sesión en BreatheCode
  mentor_id bigint not null references mentors(id),
  service_id bigint,
  mentee_id bigint,                      -- vacío = entró solo el mentor
  bc_status text,
  started_at timestamptz,
  ended_at timestamptz,
  mentor_joined_at timestamptz,
  mentee_left_at timestamptz,
  booking_id uuid references bookings(id), -- vacío = sesión sin reserva
  synced_at timestamptz not null default now()
);

create index mentorship_sessions_mentor_idx on mentorship_sessions (mentor_id, started_at);

create table booking_events (
  id bigint generated always as identity primary key,
  booking_id uuid not null references bookings(id),
  event_type text not null,              -- created, reminder_sent, confirmed, cancelled, closed…
  occurred_at timestamptz not null default now(),
  detail jsonb
);

-- Todo el acceso pasa por el servidor con la clave secreta: sin políticas para anon ni authenticated.
alter table mentors enable row level security;
alter table booking_types enable row level security;
alter table availability_rules enable row level security;
alter table bookings enable row level security;
alter table mentorship_sessions enable row level security;
alter table booking_events enable row level security;
