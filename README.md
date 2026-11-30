# Consola Seguimiento

Reservas de mentorías de 4Geeks con registro de realizadas, canceladas y ausencias.

- Cómo trabajamos y principios: [AGENTS.md](AGENTS.md)
- Qué falta y qué está hecho: [OBJETIVOS.md](OBJETIVOS.md)
- Especificación funcional: https://claude.ai/artifact/EwQ3W4AbgfThVUwGP2pJTN

## Arrancar

```bash
npm install
cp .env.example .env   # completar valores
npm test
npm run dev
```

## Con Docker

Para correr la app en cualquier servidor sin instalar Node. Hace falta Docker (en Windows, Docker Desktop).

1. Tener el `.env` en esta carpeta (el mismo que para `npm run dev`). En un servidor, `APP_URL` tiene que ser la dirección pública de la app.
2. Construir y arrancar:

   ```bash
   docker compose up -d --build
   ```

3. Abrir http://localhost:3000.

Otros comandos:

- `docker compose logs -f` — ver qué pasa (errores, sincronizaciones).
- `docker compose down` — apagar.
- `docker compose up -d --build` — después de cambiar código o el `.env`.

Notas:

- El `.env` nunca entra en la imagen: se lee al arrancar. La única variable que se fija al construir es `NEXT_PUBLIC_SUPABASE_URL` (no es secreta). Si cambia, hay que reconstruir.
- Las sincronizaciones no corren solas dentro del contenedor: n8n (u otro programador) llama a `/api/cron/sync`, `/api/cron/sync-notion`, `/api/cron/sync-projects` y `/api/cron/sync-nps` con la cabecera `Authorization: Bearer <CRON_SECRET>`.
- En Vercel no se usa Docker; el despliegue sigue igual.
