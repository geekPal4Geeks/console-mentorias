-- Inasistencias de cada alumno según la asistencia que se pasa en 4Geeks.
-- Las calcula la sincronización de proyectos (/api/cron/sync-projects) cada vez que corre.
-- Mientras estén vacías (p. ej. en prework), la app muestra las de Notion (absences). La copia de Notion no las toca.
alter table students add column if not exists absences_4geeks integer;
alter table students add column if not exists absences_4geeks_at timestamptz;
