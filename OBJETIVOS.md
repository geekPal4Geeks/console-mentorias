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
- [x] Migración de Supabase aplicada.
- [x] Script `npm run sync` que guarda mentores, servicios y sesiones nuevas sin duplicar.
- [x] Corrido con datos reales de España: 122 mentores y 5.630 sesiones de los últimos 60 días, sin errores.

## O3. Disponibilidad del mentor

Listo cuando:
- [x] El mentor define días y horas libres por tipo de mentoría, en su zona horaria (`/mi-agenda`).
- [x] Conecta Google Calendar con permiso de libre/ocupado y sus bloques ocupados quitan horarios.
- [x] Una reserva existente bloquea ese horario en todos los tipos del mentor; restricción en la base contra reservas que se pisen, por persona (migración 0012).
- [x] Zona horaria en un selector único con detección; varios bloques por día; bloqueo de días o de horas; "cancelar y avisar" a las reservas afectadas; vista previa "Ver como alumno".
- [x] Cálculo de horarios libres con tests, incluido el cambio de horario de verano.

## O4. Reserva del alumno

Listo cuando:
- [x] Login propio (email y contraseña a `/v1/auth/login/`), token en cookie httpOnly. El Resumen pide sesión.
- [x] El panel es solo para staff: entra quien puede leer las mentorías de la academia en la API con su propio token (`/auth/profile/invite/me` no sirve para roles).
- [x] Página `/reservar/<slug-mentor>` con elección de tipo y horario (por ahora en hora de España).
- [ ] Invitación .ics por email a alumno y mentor. (Hoy se descarga desde Mis reservas y se agrega con Google Calendar; falta el envío por email.)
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

## O7. Unificación con el dashboard de mentores

Que los mentores trabajen solo desde acá. Plan por partes: https://claude.ai/artifact/CRUMnNH32AuZg6KxMGGVrF
Notion sigue vivo mientras las automatizaciones se migran una por una.

- [x] Parte 0 — En el back del dashboard (copia en Descargas): eliminado `/api/mentor-nps-test` (respondía sin login), rol exigido en tres endpoints que solo pedían token y logs sin el cuerpo de los pedidos. Falta subirlo a su repo y desplegar.
- [x] Parte 1 — Datos en Supabase:
  - [x] Tablas `cohorts`, `students` y `student_notes` (migración 0014). De los alumnos solo se copia una lista cerrada de campos; lo sensible queda en Notion.
  - [x] `npm run sync:notion` (y `/api/cron/sync-notion`): copia cohortes y alumnos de las academias elegidas; después de la primera vez, solo lo editado.
  - [x] Migración 0014 aplicada y primera copia corrida con datos reales: 265 cohortes y 2816 alumnos.
  - [ ] 796 alumnos quedaron sin id de 4Geeks (se unen por email): revisar si conviene completarlo en Notion.
  - [ ] Programar la copia (`/api/cron/sync-notion` o `npm run sync:notion`) para que corra sola.
- [ ] Parte 2 — Pantallas de lectura:
  - [x] `/cohortes` (las del mentor según 4Geeks; el staff ve además todas las que están en curso), `/cohortes/[id]`, `/alumnos` (buscador) y `/alumnos/[id]` (ficha).
  - [x] Acceso: teacher, assistant, coordinación, country manager, career support y admin de las academias de `ACADEMY_IDS_NOTION`. Un alumno va a Mis reservas.
  - [x] Decidido: un mentor puede abrir la ficha de cualquier alumno de su sede, porque da mentorías a alumnos de otras cohortes.
  - [ ] Probar con un mentor real que "Mis cohortes" trae las suyas (depende de que el "4Geeks ID" de la cohorte esté cargado en Notion).
- [ ] Parte 3 — Feedback desde la reserva:
  - [x] El mentor carga el feedback de cualquier mentoría desde Mi agenda (`/mi-agenda/feedback/[id]`); la mock pide además el resultado (Aprueba / Repetir sesión). Uno por reserva, sin edición.
  - [x] Queda como nota en la ficha del alumno y se ve en el detalle de la reserva (staff). Aviso en Mi agenda de las que faltan.
  - [x] Copias como hacía el dashboard: comentario en la ficha de Notion (mismo formato) y, en la mock, sesión "Technical interview", paso a Stage 3 si corresponde y aviso al canal de carreras con el coach en copia. Si una copia falla, queda anotada en el historial de la reserva.
  - [x] Aplicar la migración `0015_feedback.sql`.
  - [x] Cargar `SLACK_CAREERS_CHANNEL_ID` y `COACH_SLACK_IDS`, y confirmar que la integración de Notion puede comentar y editar la base de alumnos. Probar una mock real de punta a punta.
  - [x] Motivo de la cancelación: el alumno elige uno al cancelar (web y link del recordatorio); el mentor puede dejar una nota. Queda en el historial de la reserva y va en el aviso de Slack a la otra persona.
  - [x] Mock cancelada por el alumno: comentario en la ficha de Notion ("🔴 Cancelación Mock Interview") y aviso al canal de carreras con el coach en copia; al alumno se le recuerda que reserve otra fecha.
  - [ ] Probar a mano el diálogo de cancelar con motivo (alumno y mentor) y una mock cancelada real.
  - [ ] Retirar los formularios manuales del dashboard cuando lo anterior esté probado.
- [ ] Parte 4 — Escritura desde la ficha:
  - [x] Comentarios: se guardan como nota y se copian a la ficha de Notion firmados (mismo formato que el dashboard). Sin imágenes adjuntas.
  - [x] Faltas: "+1 falta" en el listado de la cohorte y corrección del número en la ficha.
  - [x] Skill review: puntajes 0 a 5, especialidades técnicas (solo las que ya existen) y "recomendado para TA".
  - [x] Faltas y skill review van primero a Notion; si Notion no acepta, no se guarda nada. Cada cambio queda registrado con su autor (`student_events`, migración 0016).
  - [x] Aplicar la migración `0016_student_events.sql` y probar cada cosa con un alumno de prueba, mirando que el cambio llegue a Notion.
  - [x] Imágenes adjuntas en los comentarios.
- [ ] Mejoras al listado de la cohorte (pedidas al probar la parte 2):
  - [x] Columna de alertas automáticas con tres niveles (`src/domain/studentRisk.js`): proyectos sin entregar 10 / 20 / más de 30; inasistencias 5 / 10 / 13 (máximo 15); mentorías a las que no se presentó en 30 días 1 / 2 / 3.
  - [x] "Proyectos por corregir" por cohorte, calculado en segundo plano desde 4Geeks (`npm run sync:projects`, `/api/cron/sync-projects`, migración 0017). Cuenta proyectos entregados (DONE, con `delivered_at`) y con revisión pendiente, pedidos por micro-cohorte y solo de los alumnos activos de la cohorte, porque las micro-cohortes se comparten. Verificado con una cohorte real el 15/11.
  - [ ] Correr `npm run sync:projects` para todas las cohortes y programar `/api/cron/sync-projects` (cada 2 o 3 horas).
  - [x] "Sin entregar" separado en obligatorios y opcionales: las tareas de 4Geeks no traen `mandatory`, así que se cruza por slug con el programa de cada micro-cohorte (antes todo contaba como obligatorio).
  - [x] Inasistencias desde la asistencia de 4Geeks (`src/domain/attendance.js`, migración 0028): un día por cada lista en la que el alumno figura ausente, calculadas en `sync:projects`. En prework, o si todavía no se pasó lista, se muestran las de Notion.
  - [ ] Aplicar la migración `0028_absences_4geeks.sql`, correr `npm run sync:projects` y comparar con 4Geeks.
  - [ ] Decidir cómo detectar inasistencias seguidas (aproximado por fechas de carga, o tomar lista clase por clase) y si "sin entregar" debe contar solo los proyectos obligatorios.
- [ ] Parte 5 — Liquidación:
  - [x] `/mis-mentorias` (en Mi cuenta, solo mentores): periodo actual o anterior, académico o mes calendario; total a pagar y detalle con el motivo de cada estado. Sin pedido de revisión (no se usa).
  - [x] Regla única (`src/domain/payroll.js`): se paga 1 hora si estuvieron mentor y alumno (por evidencia, no por el estado de BreatheCode), duró más de 15 minutos y el servicio es pago. También se paga la reserva que no se hizo porque el alumno no se presentó o canceló 10 minutos antes o menos.
  - [x] Servicios pagos: los del dashboard más "Ai-Engineering: Ejercicios" y las mock (se cambia con `PAID_SERVICE_NAMES`).
  - [x] Dos cortes: académico para nómina (termina el lunes anterior al último viernes del mes; el siguiente empieza el martes) y mes calendario para quienes facturan.
  - [x] Vista de staff `/liquidacion`: totales por mentor, detalle de cada uno, cualquier mes y cualquiera de los dos cortes, con descarga del resumen y del detalle en CSV.
  - [ ] Comparar un periodo real contra el dashboard antes de usarlo para pagar. Las sesiones se guardan desde 60 días atrás: revisar que el periodo esté completo.
  - [x] Reglas de pago editables por el staff (`/liquidacion/reglas`, migración 0018): lista de servicios pagos y excepciones por persona ("no se le paga ninguna" o "solo estos servicios").
  - [x] Ajustes del periodo: horas extra (con valor de la hora y comentario) y ausencias de mentores (días). Los carga el staff, los ve el mentor, entran en los totales y tienen su descarga.
  - [x] Liquidación separada por sede: quien trabaja para España y Latam sale una vez por sede.
  - [x] Aplicar la migración `0018_pay_rules_adjustments.sql` y cargar las excepciones del staff que da mentorías en horario de trabajo.
- [ ] Varias sedes:
  - [x] El staff ve en el panel las sedes donde tiene rol (`ACADEMY_IDS`), con selector de sede en Resumen, Reservas, Mentores y Liquidación. No puede ver ni corregir reservas de otra sede.
  - [x] `ACADEMY_IDS=6,7` en el `.env` y `npm run sync` corrido: mentores y sesiones de Latam traídos (16/11). Falta ponerlo también en Vercel al desplegar.
  - [x] Alumnos de Latam: la copia incremental de Notion ahora se calcula por sede (antes no copiaba los de una sede nueva).
- [x] Guía de mentorías (`/guia`) para mentores y staff, con las pautas y las reglas de pago vigentes.
- [x] Mis servicios (mentor) y Solicitudes (staff): enlaces reservados, pedir activar o sumar un servicio, desactivarlo, avisos al canal académico (migración 0022).
  - [x] Aplicar la migración `0022_mentor_requests.sql`, cargar `SLACK_ACADEMIC_CHANNEL_ID` y probar aprobar, rechazar y desactivar con un mentor real. Confirmar si 4Geeks usa PUT o PATCH al cambiar el estado.
- [ ] Parte 6 — Guías, "ver como" para staff y apagar los dos repos del dashboard.
  - [x] "Ver como" en `/mentores`: el staff abre Mi agenda, Mis mentorías y pago, Mi NPS y el feedback de un mentor de sus sedes, en solo lectura (cookie httpOnly `ver_como`, verificada en cada pedido; las acciones se rechazan).
  - [ ] Retirar los formularios manuales del dashboard y apagar los dos repos cuando las pruebas estén hechas.
- [ ] Parte 7 — NPS:
  - [x] El NPS sale de 4Geeks (`npm run sync:nps`, migración 0029): puntajes, participación, personas con su rol y email de la cohorte, y cada respuesta con nombre y comentario (solo staff). Se deja fuera la encuesta automática de clases en vivo.
  - [x] Aplicar la migración `0029_nps_4geeks.sql` y correr `npm run sync:nps -- --full` (01/12: 828 de 830 encuestas desde 4Geeks).
  - [x] Plataforma separada de Academia (4Geeks las promedia juntas) y NPS en la ficha del alumno, solo para el staff de la sede (migración 0030).
  - [x] "Alumnos por contactar" (`/nps/contactar`): quienes pusieron 6 o menos, con sus comentarios y el registro de quién los contactó y cuándo. Reemplaza la marca de Notion.
  - [x] Aplicar la migración `0030_nps_seguimiento.sql`.
  - [ ] Resumen con IA: hoy lo hace n8n y lo guarda en Notion. Analizar la automatización y guardarlo en Supabase.
  - [x] Copia de la base "NPS Por cohorte" de Notion a Supabase (`npm run sync:nps`, `/api/cron/sync-nps`, migración 0019): puntajes, participación, marcas de seguimiento, personas evaluadas (mentor y TA, con email por nombre) y el resumen (comentario de la página).
  - [x] "Mi NPS" en Mi cuenta: última encuesta, promedio como mentor y como TA, y cada encuesta con cohorte, academia, total, participación y su parte del resumen. No ve los comentarios de los alumnos ni el puntaje de sus compañeros.
  - [x] "NPS" para staff: filtros por sede, fechas, mentor o TA, cohorte, programa y PM; promedios, evolución por mes, alertas, ranking de mentores y de TA, por cohorte, listado, detalle con comentarios de alumnos y descarga CSV. Verde desde 9, rojo por debajo de 8.
  - [x] Aplicar la migración `0019_nps.sql`, cargar `NOTION_DATABASE_NPS_ID`, dar a la integración permiso para leer comentarios y correr `npm run sync:nps -- --full`. Revisar cuántas personas quedan sin email y programar la copia.

## Siguiente (16/11)

- [x] Imágenes adjuntas en los comentarios de la ficha (bucket privado `student-notes`, migración 0023; en Notion van como enlaces a la app).
  - [ ] Aplicar la migración `0023_note_images.sql` y probar un comentario con imágenes.
- [ ] Script de un solo uso: traer el id de 4Geeks de los alumnos que no lo tienen, buscándolos por email (borrarlo después).
- [ ] Dos columnas en la cohorte: deuda total de proyectos y deuda de obligatorios (`mandatory` del programa).
- [ ] Inasistencias seguidas: Lucía revisa la API de asistencia de 4Geeks.
- [ ] Prueba completa de punta a punta.
- [x] Automatizaciones en n8n: sync, sync-notion, sync-projects y sync-nps contra producción (17/11). Pendiente: n8n en un servidor siempre encendido.

## Pendiente de verificar (a mano)

- [x] Aplicar la migración `0012_overlap_reschedule_partial_blocks.sql` en Supabase.
- [x] Aplicar la migración `0013_reminders.sql` en Supabase (sin ella no salen los recordatorios) y poner `REMINDER_LINK_SECRET` en el `.env` y en Vercel.
- [ ] Probar "Entrar con GitHub" con una cuenta real (usa `/v1/auth/github/?url=` de 4Geeks, que vuelve con `?token=`).
- [x] Página de contraseña olvidada de 4Geeks confirmada: `<API>/auth/password/reset?callback=<APP_URL>/login`.

## Después

- Email propio de respaldo con el .ics para quien no está en Slack (los avisos y el recordatorio hoy salen solo por Slack y Google Calendar).
- Tope de reservas abiertas por alumno.
- En la página de confirmar: hasta cuándo se puede cancelar sin penalidad, y foto y bio del mentor.

- Límite mensual de mentorías según el plan del alumno.
- Integración al dashboard operativo y a la plataforma.

## Hecho

- 2026-11-17 — Puesta en producción en Vercel (console-mentorias.vercel.app, región fra1): pruebas de permisos, flujos y rendimiento con datos simulados (plan de pruebas), permiso recordado 90 s, índices 0024, contraste, ícono y vista previa al compartir, Docker. Vercel Hobby solo publica commits de la cuenta grupal: publicar con PR fusionado por esa cuenta (Create a merge commit).

- 2026-11-16 — O7 parte 7 (código): NPS copiado de Notion, Mi NPS para mentores y resumen con estadísticas para staff; 232 tests.

- 2026-11-15 — Reglas de pago y ajustes (horas extra, ausencias), panel por sede y guía de mentorías; 216 tests.

- 2026-11-15 — Seguridad: las páginas del panel (Resumen, Reservas, detalle, Mentores, Liquidación) mandaban sus datos en la respuesta a quien no era staff, aunque el layout redirigía. Ahora cada página llama a `requireStaff()` al empezar. Regla: toda página nueva del panel empieza con esa línea.
- 2026-11-15 — O7 parte 5: regla de pago confirmada (servicio de AI Engineering, 10 minutos, corte el lunes) y vista de staff `/liquidacion` con descargas; 210 tests.

- 2026-11-15 — O7 parte 5 (código): Mis mentorías con la liquidación del periodo; alertas y proyectos por corregir en cohortes; 209 tests.

- 2026-11-14 — O7 parte 4 (código): comentarios, faltas y skill review desde la ficha, con escritura en Notion; 179 tests.

- 2026-11-14 — O7 parte 3 (código): feedback de cada mentoría y resultado de mock desde la reserva, motivo al cancelar, con copia a Notion y aviso a carreras; 170 tests.

- 2026-11-14 — O7 parte 2 (código): cohortes, detalle de cohorte, buscador y ficha del alumno, solo lectura; 150 tests.

- 2026-11-14 — O7 partes 0 y 1 (código): endpoint abierto del dashboard cerrado; tablas de alumnos y cohortes y sincronización desde Notion.

- 2026-11-14 — O6: recordatorio por Slack (2 h antes; mock interviews, el día antes) con botones Confirmar / Cancelar (links firmados), para alumno y mentor; 129 tests.

- 2026-11-16 — Módulo actual con nombre igual a la asistencia de 4Geeks (programa de cada micro-cohorte con `?macro-cohort`, sin módulos vacíos). Enlaces reservados `nombre-apellido-abrev` por servicio, "Mis servicios" para el mentor con solicitudes al canal académico (`SLACK_ACADEMIC_CHANNEL_ID`) y aprobación con un botón en Mentores → Solicitudes (migración 0022). Pendiente de confirmar: el PUT de 4Geeks para activar un perfil inactivo; 243 tests.

- 2026-11-14 — Revisión de experiencia: solapamiento por persona y reprogramación atómica (migración 0012), confirmación al cancelar, login con GitHub, Mis reservas en tarjetas, estados de espera y avisos después de responder, `next/link` + `loading.js`, páginas de error y 404, agenda del mentor (zona, varios bloques, bloqueo por horas, cancelar y avisar, vista previa), detalle y corrección de reservas, tasas y tendencias, paginación, copiar links, tema claro/oscuro y menú contraíble; 119 tests.

- 2026-11-13 — Sync programable, vista de reservas para staff con CSV, link real del meet (s.4geeks.com); 77 tests.

- 2026-11-13 — Cierre automático de reservas; link para entrar y para agregar a Google Calendar; cancelación tarde por tipo (6 h mock, 1 h resto); 74 tests.

- 2026-11-13 — Reservas de punta a punta: agenda del mentor, reserva del alumno, mis reservas y cancelaciones; 63 tests.

- 2026-11-13 — Resumen de sesiones con estilo Marketing Hub; login; cálculo de horarios libres (7 tests).

- 2026-11-13 — O1: lógica de conciliación con 17 tests. O2: cliente de mentorías con 5 tests.
- 2026-11-13 — O2: login de staff automático con 5 tests.
- 2026-11-13 — O1: presencia por evidencia en vez de status; 40 tests.
- 2026-11-13 — O2: sincronización (`npm run sync`) con 5 tests. Pide sesiones desde 1 día antes de la última guardada, o 60 días atrás la primera vez.
