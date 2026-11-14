# console-mentorias

Sistema de reservas de mentorías de 4Geeks. Reemplaza los Calendly gratuitos de cada mentor y registra el resultado de cada reserva: realizada, cancelada o ausencia. Es un proyecto aparte de la plataforma; si funciona, se integra después.

Especificación funcional: https://claude.ai/artifact/EwQ3W4AbgfThVUwGP2pJTN

## Cómo trabajamos: por objetivos

El trabajo está en [OBJETIVOS.md](OBJETIVOS.md). Cada objetivo dice qué resultado buscamos y cuándo está terminado.

- Se trabaja un objetivo a la vez, en el orden de la lista, salvo que Lucía diga otra cosa.
- Antes de empezar un objetivo, se revisa que sus criterios de "Listo cuando" sigan vigentes. Si algo cambia, se actualiza el objetivo primero.
- Al terminarlo: `npm test` en verde, los criterios marcados y una línea en "Hecho" con lo que quedó.
- Si aparece trabajo nuevo, se agrega como objetivo o como criterio de uno existente. No hay fases ni aprobaciones intermedias.

## Tests

- **Obligatorios** para la lógica de dominio (`src/domain/`): conciliación, estados, disponibilidad, límites. Es donde un error cambia los números.
- **Recomendados** para integraciones (`src/integrations/`), con `fetch` inyectado y respuestas ficticias.
- La interfaz se prueba a mano.
- Deterministas: el reloj y la red se pasan como parámetro. Nada de `new Date()` dentro del dominio.
- Datos ficticios siempre. Nunca datos reales de alumnos ni mentores en tests, logs o commits.

## Principios

1. **El navegador nunca ve secretos.** El token de staff de 4Geeks y la clave de Supabase viven solo en el servidor.
2. **Solo reservan alumnos logueados.** El token del alumno se valida en el servidor contra `/v1/auth/profile/invite/me` en cada operación.
3. **Google Calendar solo con permiso de libre/ocupado.** Nunca se leen títulos ni detalles de eventos.
4. **Trazabilidad.** Cada cambio de estado de una reserva queda en `booking_events`.
5. **Diseño 4Geeks.** Colores, tipografía y espacios salen de `app/globals.css` (copiado de console-geekpal). Nada de hexadecimales sueltos ni `style={{...}}`.
6. **Código en inglés; lo que se lee, en español.** Variables, funciones, archivos, tablas y columnas en inglés. Textos de interfaz, Slack, logs, comentarios, documentación, nombres de tests y commits en español.

## Stack

Next.js 16 (App Router) en JavaScript, Supabase (Postgres), tests con `node --test`. Mismo stack que console-geekpal.

<!-- Next.js 16 tiene cambios incompatibles con versiones anteriores: antes de escribir código de app/, revisa node_modules/next/dist/docs/. -->

## Mapa del código

| Carpeta | Qué hay |
|---|---|
| `src/domain/` | Lógica pura: conciliación de sesiones y reservas, estados. |
| `src/integrations/fourGeeks/` | Cliente de mentorías de BreatheCode (mentores, sesiones, validación de token). |
| `app/` | Interfaz: reserva pública, panel del mentor, admin. |
| `supabase/migrations/` | Esquema de la base de datos. |
| `test/` | Tests de `node --test`. |
