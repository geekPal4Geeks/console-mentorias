-- El status de BreatheCode no es confiable: se guarda la evidencia de presencia.
-- Se vacía la tabla porque la primera sincronización guardó historial fuera de los 60 días;
-- se vuelve a llenar con `npm run sync`.

truncate table mentorship_sessions;

alter table mentorship_sessions
  add column occurred_at timestamptz,          -- primera marca de tiempo disponible
  add column mentor_left_at timestamptz,
  add column has_summary boolean not null default false,
  add column mentor_present boolean not null default false,
  add column mentee_present boolean not null default false;

drop index if exists mentorship_sessions_mentor_idx;
create index mentorship_sessions_mentor_idx on mentorship_sessions (mentor_id, occurred_at);
