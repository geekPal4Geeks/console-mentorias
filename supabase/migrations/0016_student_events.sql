-- Parte 4 de la unificación: los mentores editan faltas y skill review desde la app.
-- Registro de quién cambió qué en la ficha de un alumno.

create table student_events (
  id bigint generated always as identity primary key,
  student_id bigint not null references students(id),
  event_type text not null,               -- absences_changed | skill_review_changed
  detail jsonb not null default '{}',     -- { changes: { campo: [antes, después] }, notion: 'hecho' | 'sin token' }
  author_user_id bigint,
  author_name text,
  author_email text,
  occurred_at timestamptz not null default now()
);
create index student_events_student_idx on student_events (student_id, occurred_at desc);

alter table student_events enable row level security;
