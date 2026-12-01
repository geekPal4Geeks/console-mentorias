import { requireUser, mentorProfilesFor } from '../../../src/web/currentUser.js';
import { requireViewer } from '../../../src/web/viewAs.js';
import ReadOnlyIf from '../../ui/ReadOnlyIf.js';
import { createNpsRepositoryFromEnv } from '../../../src/integrations/npsRepository.js';
import { isAnswered, personalSummary, NPS_GOOD, NPS_ALERT } from '../../../src/domain/nps.js';
import NpsScore, { NpsChange } from '../../ui/NpsScore.js';

export const dynamic = 'force-dynamic';

const ROLE_LABEL = { teacher: 'Mentor', ta: 'TA' };
const formatDay = (date) => new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${date}T00:00:00Z`));
const average = (values) => (values.length ? Math.round((values.reduce((sum, v) => sum + v, 0) / values.length) * 100) / 100 : null);

export default async function MyNpsPage() {
  const { user, viewingAs } = await requireViewer('/mi-nps');
  const mentors = await mentorProfilesFor(user);
  const emails = [...new Set([user.email, ...mentors.map((m) => m.email)].map((email) => String(email || '').trim().toLowerCase()).filter(Boolean))];

  const repo = createNpsRepositoryFromEnv();
  const mine = await repo.listPeopleByEmails(emails);
  const surveys = new Map((await repo.listSurveysByIds([...new Set(mine.map((p) => p.survey_id))])).map((s) => [s.id, s]));
  // Una entrada por encuesta y rol, de la más nueva a la más vieja. No incluye los comentarios de los alumnos.
  const entries = mine
    .map((p) => ({ ...p, survey: surveys.get(p.survey_id) }))
    .filter((e) => e.survey)
    .sort((a, b) => String(b.survey.survey_date).localeCompare(String(a.survey.survey_date)));
  const answered = entries.filter((e) => isAnswered(e.survey) && e.score !== null);
  const scoresOf = (role) => answered.filter((e) => e.role === role).map((e) => Number(e.score));
  const last = answered[0] ?? null;
  const previous = last ? answered.find((e) => e !== last && e.role === last.role) ?? null : null;

  return (
    <ReadOnlyIf on={viewingAs}>
    <>
      <header>
        <div className="eyebrow"><span className="num-badge">03</span>Como mentor</div>
        <h1 className="page-title">Mi NPS.</h1>
        <p className="page-subtitle">
          Lo que respondieron tus alumnos en las encuestas de tus cohortes. Puntajes de 0 a 10: desde {NPS_GOOD} es muy bueno; por debajo de {NPS_ALERT} hay algo que revisar.
        </p>
      </header>

      {entries.length === 0 ? (
        <div className="card text-muted">
          Todavía no hay encuestas a tu nombre. Aparecen acá cuando una de tus cohortes responde una encuesta. Si ya hubo alguna y no la ves, avísale a tu Program Manager.
        </div>
      ) : (
        <>
          <section className="kpis" aria-label="Resumen">
            <article className="kpi kpi-primary">
              <div className="kpi-label"><span className="dot dot-primary" />Última encuesta</div>
              <div className="kpi-value">{last ? Number(last.score).toLocaleString('es-ES') : '—'}</div>
              <div className="kpi-note">
                {last ? <>{formatDay(last.survey.survey_date)} · {last.survey.cohort_slug ?? 'cohorte'}{previous && <> · <NpsChange value={Math.round((Number(last.score) - Number(previous.score)) * 100) / 100} /></>}</> : 'sin respuestas todavía'}
              </div>
            </article>
            <article className="kpi">
              <div className="kpi-label"><span className="dot dot-success" />Promedio como mentor</div>
              <div className="kpi-value">{average(scoresOf('teacher'))?.toLocaleString('es-ES') ?? '—'}</div>
              <div className="kpi-note">{scoresOf('teacher').length} encuestas</div>
            </article>
            <article className="kpi">
              <div className="kpi-label"><span className="dot dot-success" />Promedio como TA</div>
              <div className="kpi-value">{average(scoresOf('ta'))?.toLocaleString('es-ES') ?? '—'}</div>
              <div className="kpi-note">{scoresOf('ta').length} encuestas</div>
            </article>
          </section>

          <section className="stack" aria-labelledby="encuestas">
            <h2 className="section-title" id="encuestas">Encuestas <span className="count-badge">{entries.length}</span></h2>
            <ul className="nps-list">
              {entries.map((e) => {
                const s = e.survey;
                const ok = isAnswered(s);
                // Del resumen, solo lo general y lo que habla de esta persona: no los puntajes de sus compañeros.
                const summary = personalSummary(s.summary, e.name);
                return (
                  <li key={`${e.survey_id}-${e.role}`} className="card nps-item">
                    <div className="nps-item-head">
                      <div>
                        <h3 className="booking-item-title">{s.cohort_slug ?? 'Cohorte'}</h3>
                        <p className="text-muted small">{formatDay(s.survey_date)} · como {ROLE_LABEL[e.role]}</p>
                      </div>
                      <div className="nps-item-main">
                        <span className="text-muted small">Tu puntaje</span>
                        {ok ? <NpsScore value={e.score} /> : <span className="status-badge status-neutral">Sin respuestas</span>}
                      </div>
                    </div>
                    {ok && (
                      <dl className="summary nps-context">
                        <div><dt>Cohorte</dt><dd><NpsScore value={s.cohort_score} /></dd></div>
                        <div><dt>Academia</dt><dd><NpsScore value={s.academy_score} /></dd></div>
                        {s.platform_score !== null && s.platform_score !== undefined && <div><dt>Plataforma</dt><dd><NpsScore value={s.platform_score} /></dd></div>}
                        <div><dt>Total</dt><dd><NpsScore value={s.total_score} /></dd></div>
                        <div><dt>Participación</dt><dd>{s.participation === null ? '—' : `${Math.round(Number(s.participation))} %`}{s.participants ? ` de ${s.participants}` : ''}</dd></div>
                      </dl>
                    )}
                    {summary ? (
                      <details className="nps-summary">
                        <summary className="link">Ver el resumen de la encuesta</summary>
                        <p className="note-body">{summary}</p>
                      </details>
                    ) : ok && <p className="text-muted small">Esta encuesta no tiene resumen.</p>}
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}
    </>
    </ReadOnlyIf>
  );
}
