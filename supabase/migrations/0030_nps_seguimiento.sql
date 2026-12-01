-- Plataforma aparte de Academia. 4Geeks las da juntas en "academia"; se separan con las respuestas ya guardadas.
alter table nps_surveys add column if not exists platform_score numeric(4,2);

update nps_surveys s set academy_score = coalesce(a.academy, s.academy_score), platform_score = a.platform
from (
  select survey_id,
    round(avg(score) filter (where kind = 'academy'), 2) as academy,
    round(avg(score) filter (where kind = 'platform'), 2) as platform
  from nps_answers where answered and score is not null and kind in ('academy', 'platform')
  group by survey_id
) a
where a.survey_id = s.id and s.source = '4geeks' and a.platform is not null;

-- Seguimiento de los alumnos con nota baja. Solo se agregan filas: vale la última de cada alumno en cada encuesta.
create table if not exists nps_contacts (
  id bigint generated always as identity primary key,
  survey_id bigint not null references nps_surveys(id) on delete cascade,
  student_user_id bigint not null,         -- id del alumno en 4Geeks
  action text not null check (action in ('contacted', 'reopened')),
  note text,
  author_name text,
  author_email text,
  created_at timestamptz not null default now()
);
create index if not exists nps_contacts_survey_idx on nps_contacts (survey_id);
alter table nps_contacts enable row level security;

-- Para la ficha del alumno.
create index if not exists nps_answers_student_idx on nps_answers (student_user_id);
