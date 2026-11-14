# Objetivos

Piloto en España (academia 6). Si funciona, Latam (7) y después USA.

## O1. Conciliación de sesiones y reservas — en curso

Que cada reserva termine sola en un estado final correcto, y que las sesiones sin reserva también queden registradas.

Listo cuando:
- [x] Una sesión se une a su reserva por mentor, alumno y horario (desde 10 min antes hasta el final).
- [x] Estados finales: realizada, realizada con retraso, ausencia del alumno, del mentor y de ambos.
- [x] Las sesiones inmediatas quedan como "sin reserva"; las de solo el mentor cuentan como prueba de que entró.
- [x] Cancelación del alumno a tiempo o tarde según las horas de anticipación.
- [x] Ajustado a datos reales: el `status` de BreatheCode no es confiable (hay FAILED que se hicieron). La presencia se deduce de marcas de tiempo y del resumen; las sesiones sin ninguna marca no se guardan.

## O2. Sincronización con BreatheCode

Traer mentores, servicios y sesiones de la academia 6 a Supabase.

Listo cuando:
- [x] Cliente que lista mentores y sesiones, recorriendo todas las páginas.
- [x] Login de staff con email y contraseña; renueva el token si vence o si la API responde 401.
- [ ] Confirmado si `started_after` filtra sesiones por fecha; si no, buscar la alternativa.
- [ ] Migración de Supabase aplicada.
- [x] Script `npm run sync` que guarda mentores, servicios y sesiones nuevas sin duplicar.
- [x] Corrido con datos reales de España: 122 mentores y 5.630 sesiones de los últimos 60 días, sin errores.

## O3. Disponibilidad del mentor

Listo cuando:
- [x] El mentor define días y horas libres por tipo de mentoría, en su zona horaria (`/mi-agenda`).
- [ ] Conecta Google Calendar con permiso de libre/ocupado y sus bloques ocupados quitan horarios.
- [x] Una reserva existente bloquea ese horario en todos los tipos del mentor; restricción en la base contra reservas que se pisen, por persona (migración 0012).
- [x] Zona horaria en un selector único con detección; varios bloques por día; bloqueo de días o de horas; "cancelar y avisar" a las reservas afectadas; vista previa "Ver como alumno".
- [x] Cálculo de horarios libres con tests, incluido el cambio de horario de verano.

## O4. Reserva del alumno

Listo cuando:
- [x] Login propio (email y contraseña a `/v1/auth/login/`), token en cookie httpOnly. El Resumen pide sesión.
- [x] El panel es solo para staff: entra quien puede leer las mentorías de la academia en la API con su propio token (`/auth/profile/invite/me` no sirve para roles).
- [x] Página `/reservar/<slug-mentor>` con elección de tipo y horario (por ahora en hora de España).
- [ ] Invitación .ics por email a alumno y mentor.
- [x] "Mis reservas" con cancelar (a tiempo o tarde) y reprogramar. Próximas en tarjetas e historial aparte.
- [x] Cancelar pide confirmación y avisa antes si va a contar como cancelación tarde.
- [x] Reprogramar es un solo paso en la base (`reschedule_booking`): nunca quedan dos reservas.
- [x] Login con GitHub de 4Geeks y link "Olvidé mi contraseña". Falta probarlo con una cuenta real (ver Pendiente de verificar).

## O5. Proceso programado y vista de admin

Listo cuando:
- [x] Cierre de reservas: después de cada `npm run sync` se unen con sus sesiones y quedan en estado final.
- [x] Ruta `/api/cron/sync` protegida con `CRON_SECRET`. La llama un flujo de n8n cada 5 min (sin `vercel.json`: el plan gratis de Vercel solo permite crons diarios).
- [x] `/reservas` para staff: filtros en hora de España, paginación, ausencias por alumno en 30 días, tasas por mentor y por semana, y CSV.
- [x] `/reservas/<id>`: historial completo de la reserva y corrección manual del estado con motivo.
- [ ] Desplegado (Vercel) con el piloto de España.

## O6. Recordatorios y confirmación por Slack

Se resolvió sin n8n: lo manda el mismo proceso programado y los botones abren la app.

Listo cuando:
- [x] Recordatorio por Slack al alumno y al mentor, cada uno en su hora: 2 h antes (`REMINDER_HOURS_BEFORE`) y, en las mock interviews, el día antes (`REMINDER_HOURS_BEFORE_MOCK`, 24 h), para que puedan cancelar a tiempo.
- [x] Botones Confirmar / Cancelar con link firmado (`REMINDER_LINK_SECRET`): sin iniciar sesión, solo para esa reserva y esa persona.
- [x] Confirmar deja registrado quién confirmó; si confirman los dos, la reserva pasa a "Confirmada". Si no confirman, sigue en pie y se ve "Sin confirmar".
- [x] Cancelar desde el recordatorio pide confirmación, avisa si cuenta como tarde y le avisa a la otra persona.
- [ ] Probado con el bot real de Slack (los botones con link no necesitan URL de interactividad).

## Pendiente de verificar (a mano)

- [x] Aplicar la migración `0012_overlap_reschedule_partial_blocks.sql` en Supabase.
- [ ] Aplicar la migración `0013_reminders.sql` en Supabase (sin ella no salen los recordatorios) y poner `REMINDER_LINK_SECRET` en el `.env` y en Vercel.
- [ ] Probar "Entrar con GitHub" con una cuenta real (usa `/v1/auth/github/?url=` de 4Geeks, que vuelve con `?token=`).
- [x] Página de contraseña olvidada de 4Geeks confirmada: `<API>/auth/password/reset?callback=<APP_URL>/login`.

## Después

- Email propio de respaldo con el .ics para quien no está en Slack (los avisos y el recordatorio hoy salen solo por Slack y Google Calendar).
- Tope de reservas abiertas por alumno.
- En la página de confirmar: hasta cuándo se puede cancelar sin penalidad, y foto y bio del mentor.

- Límite mensual de mentorías según el plan del alumno.
- Integración al dashboard operativo y a la plataforma.

## Hecho

- 2026-11-14 — O6: recordatorio por Slack (2 h antes; mock interviews, el día antes) con botones Confirmar / Cancelar (links firmados), para alumno y mentor; 129 tests.

- 2026-11-14 — Revisión de experiencia: solapamiento por persona y reprogramación atómica (migración 0012), confirmación al cancelar, login con GitHub, Mis reservas en tarjetas, estados de espera y avisos después de responder, `next/link` + `loading.js`, páginas de error y 404, agenda del mentor (zona, varios bloques, bloqueo por horas, cancelar y avisar, vista previa), detalle y corrección de reservas, tasas y tendencias, paginación, copiar links, tema claro/oscuro y menú contraíble; 119 tests.

- 2026-11-13 — Sync programable, vista de reservas para staff con CSV, link real del meet (s.4geeks.com); 77 tests.

- 2026-11-13 — Cierre automático de reservas; link para entrar y para agregar a Google Calendar; cancelación tarde por tipo (6 h mock, 1 h resto); 74 tests.

- 2026-11-13 — Reservas de punta a punta: agenda del mentor, reserva del alumno, mis reservas y cancelaciones; 63 tests.

- 2026-11-13 — Resumen de sesiones con estilo Marketing Hub; login; cálculo de horarios libres (7 tests).

- 2026-11-13 — O1: lógica de conciliación con 17 tests. O2: cliente de mentorías con 5 tests.
- 2026-11-13 — O2: login de staff automático con 5 tests.
- 2026-11-13 — O1: presencia por evidencia en vez de status; 40 tests.
- 2026-11-13 — O2: sincronización (`npm run sync`) con 5 tests. Pide sesiones desde 1 día antes de la última guardada, o 60 días atrás la primera vez.
