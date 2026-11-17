-- Proyectos entregados que esperan corrección, por cohorte. Sale de 4Geeks (no está en Notion) y se calcula
-- en segundo plano (npm run sync:projects o /api/cron/sync-projects), porque las cohortes con micro-cohortes
-- necesitan una consulta por cada una.
alter table cohorts add column projects_to_review int;
alter table cohorts add column projects_to_review_at timestamptz;
