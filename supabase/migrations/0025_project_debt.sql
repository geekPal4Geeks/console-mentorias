-- Proyectos sin entregar de cada alumno, separados en obligatorios y opcionales (campo `mandatory` de 4Geeks).
-- Los calcula la sincronización de proyectos (/api/cron/sync-projects) cada vez que corre.
-- Mientras estén vacíos, la app sigue mostrando el total que viene de Notion (projects_undelivered).
alter table students add column if not exists projects_pending_mandatory integer;
alter table students add column if not exists projects_pending_optional integer;
alter table students add column if not exists projects_pending_at timestamptz;
