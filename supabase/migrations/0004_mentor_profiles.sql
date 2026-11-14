-- Una persona puede tener varios perfiles de mentor (un slug por perfil):
-- user_id no es único.
drop index if exists mentors_user_idx;
create index mentors_user_idx on mentors (user_id);
