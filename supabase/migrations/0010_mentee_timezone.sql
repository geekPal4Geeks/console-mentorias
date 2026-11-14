-- Zona horaria del alumno al reservar, para avisarle en su hora si el mentor cancela.
alter table bookings add column mentee_timezone text;
