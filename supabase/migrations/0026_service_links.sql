-- 1) Saber si un tipo de mentoría sigue en la agenda de 4Geeks. Cuando a una agenda se le quita un servicio
--    (o se desactiva), la sincronización lo marca en false y la app deja de ofrecerlo. Las reservas viejas no se tocan.
alter table booking_types add column if not exists in_4geeks boolean not null default true;

-- 2) Nuevo tipo de solicitud: "enlace", un enlace de reservas propio para un servicio que hoy comparte agenda
--    con otros servicios o que en 4Geeks sigue llevando a otro sitio (por ejemplo, Calendly).
alter table mentorship_requests drop constraint if exists mentorship_requests_kind_check;
alter table mentorship_requests add constraint mentorship_requests_kind_check check (kind in ('activar', 'nuevo', 'enlace'));

notify pgrst, 'reload schema';
