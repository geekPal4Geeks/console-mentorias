-- Mentores y TA de la base "Iberoamerican Mentors" de Notion. Solo se copian datos de identificación
-- y estado: la base también tiene dirección, fecha de nacimiento, datos de pago y contratos, que no salen de Notion.
-- "Estado" es un emoji: 🔋 = activo.

create table notion_mentors (
  notion_page_id text primary key,
  name text,
  email text,                 -- "Correo", en minúsculas
  status text,                -- "Estado": 🔋 activo, 🪫, ⏸️, ⛔️, 🙅, 💡
  roles text[] not null default '{}',   -- "Rol": Teacher, TA, Senior Mentor…
  academy_ids int[] not null default '{}',
  bc_user_id int,             -- "4Geeks ID"
  slack_id text,
  synced_at timestamptz not null default now()
);
create index notion_mentors_email_idx on notion_mentors (email);

alter table notion_mentors enable row level security;
notify pgrst, 'reload schema';
