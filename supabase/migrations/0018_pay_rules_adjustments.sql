-- Liquidación: reglas de pago que edita el staff y ajustes cargados a mano.

-- Servicios (tipos de mentoría) que se pagan, con el nombre exacto que tienen en 4Geeks.
-- Las mock interviews se pagan siempre, salvo excepción por persona.
create table paid_services (
  name text primary key,
  created_at timestamptz not null default now()
);
insert into paid_services (name) values
  ('Full-Stack: Ejercicios'),
  ('Data Science: Ejercicios'),
  ('Full-Stack: Proyectos Finales'),
  ('Ciberseguridad: Ejercicios'),
  ('Ai-Engineering: Ejercicios');

-- Excepciones por persona (por ejemplo, staff que da mentorías en su horario de trabajo).
create table mentor_pay_rules (
  id bigint generated always as identity primary key,
  email text not null unique,             -- email del mentor en 4Geeks, en minúsculas
  name text,
  mode text not null check (mode in ('none', 'only')),  -- none: no se le paga ninguna · only: solo los servicios listados
  services text[] not null default '{}',
  note text,
  updated_by text,
  updated_at timestamptz not null default now()
);

-- Ajustes del periodo: horas extra (por ejemplo, corrección de proyectos) y ausencias del mentor.
create table pay_adjustments (
  id bigint generated always as identity primary key,
  mentor_email text not null,             -- en minúsculas
  mentor_name text,
  academy_id int not null,                -- sede que lo liquida
  kind text not null check (kind in ('extra_hours', 'absence')),
  occurred_on date not null,
  quantity numeric(6,2) not null check (quantity > 0),   -- horas (extra_hours) o días (absence)
  hourly_rate numeric(8,2) check (hourly_rate is null or hourly_rate >= 0),
  currency text,
  comment text not null,
  created_by_email text,
  created_by_name text,
  created_at timestamptz not null default now()
);
create index pay_adjustments_period_idx on pay_adjustments (occurred_on, academy_id);

alter table paid_services enable row level security;
alter table mentor_pay_rules enable row level security;
alter table pay_adjustments enable row level security;
