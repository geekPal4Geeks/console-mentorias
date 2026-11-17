-- Enlaces de mentoría reservados y solicitudes de los mentores para dar un servicio.

-- Estado del perfil en 4Geeks (ACTIVE, UNLISTED, INVITED, INNACTIVE), para mostrárselo al mentor.
alter table mentors add column if not exists bc_status text;

-- Abreviatura de cada servicio para armar el slug (nombre-apellido-abrev). La define el staff.
create table if not exists service_abbreviations (
  service_id bigint primary key,
  abbrev text not null unique check (abbrev ~ '^[a-z0-9]+$'),
  updated_at timestamptz not null default now()
);

-- Slug reservado para cada persona y servicio, aunque todavía no tenga agenda en 4Geeks.
create table if not exists mentor_links (
  id bigint generated always as identity primary key,
  email text not null,
  user_id bigint,
  service_id bigint not null,
  slug text not null unique,
  created_at timestamptz not null default now(),
  unique (email, service_id)
);

-- Pedidos de un mentor para activar un servicio o sumar uno nuevo.
create table if not exists mentorship_requests (
  id uuid primary key default gen_random_uuid(),
  user_id bigint not null,
  email text not null,
  name text,
  academy_id int,
  service_id bigint not null,
  service_name text,
  slug text not null,
  kind text not null check (kind in ('activar', 'nuevo')),
  status text not null default 'pendiente' check (status in ('pendiente', 'aprobada', 'rechazada')),
  note text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by text
);
-- Un solo pedido pendiente por persona y servicio.
create unique index if not exists mentorship_requests_pending_idx
  on mentorship_requests (email, service_id) where status = 'pendiente';

alter table service_abbreviations enable row level security;
alter table mentor_links enable row level security;
alter table mentorship_requests enable row level security;

notify pgrst, 'reload schema';
