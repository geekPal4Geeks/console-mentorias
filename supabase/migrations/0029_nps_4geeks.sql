-- El NPS pasa a copiarse de 4Geeks (BreatheCode) en lugar de Notion.
-- Cada encuesta se identifica por su id en 4Geeks (nps_id). Las que ya venían de Notion conservan su resumen y sus marcas.
alter table nps_surveys alter column notion_page_id drop not null;
alter table nps_surveys add constraint nps_surveys_nps_id_key unique (nps_id);
alter table nps_surveys add column if not exists source text not null default 'notion';   -- de dónde salen los puntajes: notion | 4geeks

alter table nps_people add column if not exists user_id bigint;   -- id de la persona en 4Geeks

-- Respuestas de los alumnos, con nombre y comentario: solo staff.
create table nps_answers (
  bc_answer_id bigint primary key,        -- id de la respuesta en 4Geeks
  survey_id bigint not null references nps_surveys(id) on delete cascade,
  kind text not null check (kind in ('mentor', 'cohort', 'academy', 'platform', 'other')),
  question text,
  mentor_user_id bigint,
  mentor_name text,
  student_user_id bigint,
  student_name text,
  answered boolean not null default false,
  score numeric(4,2),
  comment text,
  answered_at timestamptz
);
create index nps_answers_survey_idx on nps_answers (survey_id);

alter table nps_answers enable row level security;
