-- Tema que el alumno quiere tratar, para que el mentor se prepare,
-- y nombre del alumno para mostrarlo en la agenda del mentor.
alter table bookings add column topic text;
alter table bookings add column mentee_name text;
