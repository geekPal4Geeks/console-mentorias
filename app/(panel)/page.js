import Link from 'next/link';
import { createSupabase, createMentorshipRepository } from '../../src/integrations/supabaseRepository.js';
import { summarizeSessions } from '../../src/domain/sessionStats.js';

// Lee Supabase en cada visita (datos en vivo).
export const dynamic = 'force-dynamic';

const PERIODS = [7, 30, 60];
const TIMEZONE = process.env.APP_TIMEZONE || 'Europe/Madrid';

function formatTime(iso) {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('es-ES', { timeZone: TIMEZONE, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}

function percent(part, total) {
  return total ? `${Math.round((part / total) * 100)}%` : '0%';
}

async function loadData(days) {
  const repo = createMentorshipRepository(
    createSupabase({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, secretKey: process.env.SUPABASE_SECRET_KEY }),
  );
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const [sessions, syncedAt] = await Promise.all([repo.listSessionsSince(since), repo.lastSyncedAt()]);
  return { ...summarizeSessions(sessions), syncedAt };
}

export default async function SummaryPage({ searchParams }) {
  const params = await searchParams;
  const days = PERIODS.includes(Number(params?.dias)) ? Number(params.dias) : 30;

  let data;
  try {
    data = await loadData(days);
  } catch (error) {
    return (
      <div className="notice" role="alert">
        No se pudieron leer los datos de Supabase: {error.message}. Revisa el archivo .env y que se haya corrido npm run sync.
      </div>
    );
  }

  const { overall, mentors, syncedAt } = data;
  const extraDone = overall.both - overall.platformCompleted;

  return (
    <>
      <header className="page-header">
        <div>
          <div className="eyebrow"><span className="num-badge">01</span>Seguimiento</div>
          <h1 className="page-title">Resumen.</h1>
          <p className="page-subtitle">Sesiones de mentoría de España según quién estuvo presente, no según el estado de la plataforma.</p>
        </div>
        <div className="updated">Sincronizado {formatTime(syncedAt)}</div>
      </header>

      <section className="card filters" aria-label="Filtros">
        <nav className="segmented" aria-label="Periodo">
          {PERIODS.map((p) => (
            <Link key={p} href={`/?dias=${p}`} aria-current={p === days ? 'true' : undefined}>Últimos {p} días</Link>
          ))}
        </nav>
        <span className="chip chip-muted">Academia: España</span>
      </section>

      <section className="kpis" aria-label="Indicadores">
        <article className="kpi kpi-primary">
          <div className="kpi-label"><span className="dot dot-primary" />Realizadas</div>
          <div className="kpi-value">{overall.both}</div>
          <div className="kpi-note">
            {extraDone > 0 && <span className="pill pill-success">+{extraDone}</span>}
            vs {overall.platformCompleted} que marca la plataforma
          </div>
        </article>
        <article className="kpi">
          <div className="kpi-label"><span className="dot dot-success" />FAILED que sí se hicieron</div>
          <div className="kpi-value">{overall.failedButDone}</div>
          <div className="kpi-note">mal registradas por la plataforma</div>
        </article>
        <article className="kpi">
          <div className="kpi-label"><span className="dot dot-warning" />Solo el mentor</div>
          <div className="kpi-value">{overall.mentor_only}</div>
          <div className="kpi-note">{percent(overall.mentor_only, overall.total)} · posible ausencia del alumno</div>
        </article>
        <article className="kpi kpi-danger">
          <div className="kpi-label"><span className="dot dot-danger" />Solo el alumno</div>
          <div className="kpi-value">{overall.mentee_only}</div>
          <div className="kpi-note">{percent(overall.mentee_only, overall.total)} · sin rastro del mentor</div>
        </article>
        <article className="kpi">
          <div className="kpi-label"><span className="dot" />Sin nadie</div>
          <div className="kpi-value">{overall.nobody}</div>
          <div className="kpi-note">links abiertos y cerrados</div>
        </article>
      </section>

      <section className="card" aria-labelledby="por-mentor">
        <h2 className="card-title" id="por-mentor">Por mentor</h2>
        <p className="card-subtitle">Ordenado por sesiones donde solo estuvo el alumno. Sin reservas todavía no se puede saber si fue ausencia o un link de prueba.</p>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Mentor</th>
                <th scope="col" className="num">Realizadas</th>
                <th scope="col" className="num">FAILED que sí se hicieron</th>
                <th scope="col" className="num">Solo mentor</th>
                <th scope="col" className="num">Solo alumno</th>
                <th scope="col" className="num">Total</th>
              </tr>
            </thead>
            <tbody>
              {mentors.length === 0 && (
                <tr><td colSpan={6} className="text-muted">No hay sesiones en este periodo.</td></tr>
              )}
              {mentors.map((m) => (
                <tr key={m.mentorId}>
                  <td>{m.name}</td>
                  <td className="num">{m.both}</td>
                  <td className="num">{m.failedButDone}</td>
                  <td className="num">{m.mentor_only}</td>
                  <td className={`num ${m.mentee_only > 0 ? 'text-danger' : ''}`}>{m.mentee_only}</td>
                  <td className="num text-muted">{m.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
