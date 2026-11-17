-- Imágenes adjuntas en los comentarios de la ficha del alumno.
-- Se guardan en un bucket privado; la app las muestra con enlaces firmados que duran poco.
alter table student_notes add column if not exists images jsonb not null default '[]'::jsonb;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('student-notes', 'student-notes', false, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

notify pgrst, 'reload schema';
