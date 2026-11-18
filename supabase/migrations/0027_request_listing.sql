-- Al pedir activar una agenda, el mentor elige si queda en el listado público de 4Geeks (ACTIVE)
-- o solo para sus alumnos, con el enlace (UNLISTED). Null en las solicitudes anteriores: se activa como ACTIVE.
alter table mentorship_requests add column if not exists listing text;
alter table mentorship_requests drop constraint if exists mentorship_requests_listing_check;
alter table mentorship_requests add constraint mentorship_requests_listing_check check (listing is null or listing in ('ACTIVE', 'UNLISTED'));

notify pgrst, 'reload schema';
