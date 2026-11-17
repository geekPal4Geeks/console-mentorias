-- Parte 1 de la unificación con el dashboard de mentores: alumnos y cohortes en Supabase.
-- Al principio se llenan desde Notion (npm run sync:notion); Notion sigue siendo la fuente
-- hasta que las automatizaciones escriban acá.
--
-- La base de alumnos de Notion tiene más de 270 propiedades, muchas sensibles (salud, origen,
-- datos de pago). Acá solo entra lo que un mentor necesita para acompañar al alumno.

create table cohorts (
  id bigint generated always as identity primary key,
  notion_page_id text not null unique,
  bc_cohort_id bigint,                    -- id de la cohorte en BreatheCode ("4Geeks ID" en Notion)
  slug text not null,                     -- título de la página en Notion, p. ej. spain-fs-pt-139
  code text,
  academy_id int,                         -- 6 = España, 7 = Latam…
  program text,
  status text,                            -- Prework, Active, Final Project, Finished…
  cohort_type text,                       -- Part Time / Full Time
  schedule text,
  time_zone text,
  program_manager text,
  prework_start date,
  content_start date,
  course_end date,
  projects_in_review int,
  current_project text,
  slack_channel_id text,
  mentors_text text,                      -- "Mentors in this cohort" tal como lo arma Notion
  teacher_notion_ids text[] not null default '{}',
  ta_notion_ids text[] not null default '{}',
  notion_last_edited timestamptz,
  synced_at timestamptz not null default now()
);
create index cohorts_bc_idx on cohorts (bc_cohort_id);
create index cohorts_status_idx on cohorts (academy_id, status);

create table students (
  id bigint generated always as identity primary key,
  notion_page_id text not null unique,
  user_id bigint,                         -- id del alumno en 4Geeks ("4Geeks Student ID"); une con bookings.mentee_id
  email text,                             -- en minúsculas; puente entre Notion y 4Geeks cuando falta el id
  name text,
  slack_id text,
  github_url text,
  academy_id int,
  cohort_id bigint references cohorts(id),
  cohort_notion_page_id text,
  educational_status text,
  prework_status text,
  prework_advisor text,
  absences int,
  projects_undelivered int,
  late_payment boolean not null default false,
  alerts text[] not null default '{}',
  -- Career support (GeekFORCE)
  geekforce_stage text,
  geekforce_coach text,
  geekforce_sessions text[] not null default '{}',
  -- Skill review (0 a 5)
  skill_responsibility numeric(3,1),
  skill_organization numeric(3,1),
  skill_attention numeric(3,1),
  skill_concepts numeric(3,1),
  skill_technical numeric(3,1),
  skill_problem_solving numeric(3,1),
  skill_teamwork numeric(3,1),
  technical_specialties text[] not null default '{}',
  recommended_for_ta boolean not null default false,
  -- Lo que contó al inscribirse
  why_course text,
  studies_area text,
  programming_experience text,
  dashboard_info text,                    -- "Información para Dashboard"
  archived boolean not null default false,
  notion_last_edited timestamptz,
  synced_at timestamptz not null default now()
);
create index students_user_idx on students (user_id);
create index students_email_idx on students (email);
create index students_cohort_idx on students (cohort_id);

-- Notas sobre un alumno: comentarios del mentor, feedback de una mentoría, resultado de una mock.
-- Reemplaza de a poco a los comentarios de la ficha de Notion.
create table student_notes (
  id bigint generated always as identity primary key,
  student_id bigint not null references students(id),
  kind text not null default 'note',      -- note | mentorship_feedback | mock_result | cancellation
  body text not null,
  booking_id uuid references bookings(id),
  author_user_id bigint,                  -- usuario de 4Geeks que la escribió
  author_name text,
  author_email text,
  notion_comment_id text unique,          -- si vino de Notion o ya se copió a Notion
  created_at timestamptz not null default now()
);
create index student_notes_student_idx on student_notes (student_id, created_at desc);

-- Como el resto: todo el acceso pasa por el servidor con la clave secreta.
alter table cohorts enable row level security;
alter table students enable row level security;
alter table student_notes enable row level security;
