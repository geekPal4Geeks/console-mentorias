-- Parte 7 de la unificación: NPS. Se copia de la base "NPS Por cohorte" de Notion.
-- Cada fila es la encuesta de una cohorte en una fecha. Puntajes de 0 a 10.

create table nps_surveys (
  id bigint generated always as identity primary key,
  notion_page_id text not null unique,
  nps_id text,                            -- "NPS ID" (el id de la encuesta en 4Geeks)
  academy_id int,                         -- sede; sale de la cohorte o, si falta, del campo Academy
  cohort_id bigint references cohorts(id),
  cohort_notion_page_id text,
  cohort_slug text,
  program text,
  program_manager text,
  survey_date date not null,              -- "Date of Creation" o, si falta, el día en que se creó la fila
  teacher_score numeric(4,2),
  cohort_score numeric(4,2),
  academy_score numeric(4,2),
  total_score numeric(4,2),
  participants int,
  participation numeric(5,2),             -- porcentaje de alumnos que respondió
  mentor_bonus boolean not null default false,
  group_bonus boolean not null default false,
  seen boolean not null default false,
  contacted_low boolean not null default false,   -- "Contacted students with low nps"
  summary text,                           -- resumen para el equipo (comentario de la página): lo ven mentor y TA
  report_data text,                       -- reporte con los comentarios de los alumnos: solo staff
  notion_last_edited timestamptz,
  synced_at timestamptz not null default now()
);
create index nps_surveys_date_idx on nps_surveys (survey_date desc);
create index nps_surveys_cohort_idx on nps_surveys (cohort_id);

-- Personas evaluadas en cada encuesta: el mentor (teacher) y cada TA, con su puntaje.
create table nps_people (
  id bigint generated always as identity primary key,
  survey_id bigint not null references nps_surveys(id) on delete cascade,
  role text not null check (role in ('teacher', 'ta')),
  name text not null,
  email text,                             -- en minúsculas; se resuelve por el nombre contra los mentores de las cohortes
  score numeric(4,2),
  unique (survey_id, role, name)
);
create index nps_people_email_idx on nps_people (email);
create index nps_people_survey_idx on nps_people (survey_id);

alter table nps_surveys enable row level security;
alter table nps_people enable row level security;
