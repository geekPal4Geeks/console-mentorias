import Link from 'next/link';
import { requireStaff } from '../../../../src/web/staffAccess.js';
import { mentorPeople } from '../../../../src/web/payrollView.js';
import { loadPayPolicy } from '../../../../src/application/payroll.js';
import { createBookingRepositoryFromEnv } from '../../../../src/integrations/bookingRepository.js';
import { createPayRepositoryFromEnv } from '../../../../src/integrations/payRepository.js';
import { addPaidService, removePaidService, savePayRule, deletePayRule } from '../actions.js';
import SubmitButton from '../../../ui/SubmitButton.js';

export const dynamic = 'force-dynamic';

const MESSAGES = {
  servicio: 'Servicio agregado a los que se pagan.',
  'servicio-quitado': 'Servicio quitado: desde ahora no se paga.',
  regla: 'Excepción guardada.',
  'regla-quitada': 'Excepción quitada: esa persona vuelve a la regla general.',
};
const ERRORS = {
  servicio: 'Elige un servicio de la lista.',
  regla: 'Elige una persona y qué se le paga.',
  servicios: 'Si eliges "solo estos servicios", marca al menos uno.',
};

export default async function PayRulesPage({ searchParams }) {
  const scope = await requireStaff();
  const query = await searchParams;
  const bookingRepo = createBookingRepositoryFromEnv();
  const [policy, known, mentors] = await Promise.all([
    loadPayPolicy({ payRepo: createPayRepositoryFromEnv() }),
    bookingRepo.listKnownServices(),
    bookingRepo.listMentorsBasic(),
  ]);
  const serviceNames = [...new Set(known.map((s) => s.name))].sort((a, b) => a.localeCompare(b, 'es'));
  const notPaid = serviceNames.filter((name) => !policy.paidNames.includes(name));
  // Una persona por email, aunque esté en dos sedes: la excepción vale para todas.
  const people = [...new Map(mentorPeople(mentors.filter((m) => scope.allowed.includes(Number(m.academy_id)))).map((p) => [p.email, p])).values()];

  return (
    <>
      <header className="page-header">
        <div>
          <div className="eyebrow"><Link className="link" href="/liquidacion">← Liquidación</Link></div>
          <h1 className="page-title">Reglas de pago.</h1>
          <p className="page-subtitle">Qué mentorías se pagan y a quién no. Los cambios valen para todos los periodos, también los pasados.</p>
        </div>
      </header>

      {!policy.ready && <div className="notice" role="alert">Falta aplicar la migración 0018 en Supabase. Hasta entonces se usa la lista de servicios por defecto y no se pueden guardar reglas.</div>}
      {query?.ok && MESSAGES[query.ok] && <div className="notice notice-success" role="status">{MESSAGES[query.ok]}</div>}
      {query?.error && ERRORS[query.error] && <div className="notice" role="alert">{ERRORS[query.error]}</div>}

      <section className="card" aria-labelledby="servicios">
        <h2 className="card-title" id="servicios">Servicios que se pagan <span className="count-badge">{policy.paidNames.length}</span></h2>
        <p className="card-subtitle">Un servicio que no está en esta lista no se le paga a nadie (por ejemplo, Geek Care). Las mock interviews se pagan siempre.</p>
        <ul className="rule-list">
          {policy.paidNames.map((name) => (
            <li key={name}>
              <span>{name}</span>
              <form action={removePaidService}>
                <input type="hidden" name="name" value={name} />
                <SubmitButton className="link-button link-danger" pendingLabel="Quitando…">Quitar</SubmitButton>
              </form>
            </li>
          ))}
        </ul>
        {notPaid.length > 0 && (
          <form className="inline-form" action={addPaidService}>
            <label className="field field-grow">
              <span className="field-label">Agregar un servicio</span>
              <select className="field-input" name="name" required defaultValue="">
                <option value="" disabled>Elige un servicio de 4Geeks</option>
                {notPaid.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
            <SubmitButton className="btn-secondary" pendingLabel="Agregando…">Agregar</SubmitButton>
          </form>
        )}
      </section>

      <section className="card" aria-labelledby="excepciones">
        <h2 className="card-title" id="excepciones">Excepciones por persona <span className="count-badge">{policy.ruleList.length}</span></h2>
        <p className="card-subtitle">Para quien da mentorías dentro de su horario de trabajo. Sin excepción, a cada persona se le aplica la lista de arriba.</p>
        {policy.ruleList.length === 0 ? (
          <p className="text-muted">No hay excepciones cargadas.</p>
        ) : (
          <ul className="rule-list">
            {policy.ruleList.map((rule) => (
              <li key={rule.id}>
                <span>
                  <strong>{rule.name || rule.email}</strong> <span className="text-muted small">{rule.email}</span>
                  <div className="small">
                    {rule.mode === 'none' ? 'No se le paga ninguna mentoría.' : `Solo se le pagan: ${rule.services.join(', ')}.`}
                    {rule.note && <span className="text-muted"> {rule.note}</span>}
                  </div>
                </span>
                <form action={deletePayRule}>
                  <input type="hidden" name="id" value={rule.id} />
                  <SubmitButton className="link-button link-danger" pendingLabel="Quitando…">Quitar</SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        )}
        <details className="edit-box" open={query?.error === 'regla' || query?.error === 'servicios'}>
          <summary className="btn-secondary">Agregar o cambiar una excepción</summary>
          <form className="stack" action={savePayRule}>
            <label className="field">
              <span className="field-label">Persona</span>
              <select className="field-input" name="email" required defaultValue="">
                <option value="" disabled>Elige a la persona</option>
                {people.map((p) => <option key={p.email} value={p.email}>{p.name} · {p.email}</option>)}
              </select>
            </label>
            <fieldset className="choice-group">
              <legend className="field-label">Qué se le paga</legend>
              <label className="choice"><input type="radio" name="mode" value="none" required /><span>Ninguna mentoría</span></label>
              <label className="choice"><input type="radio" name="mode" value="only" required /><span>Solo los servicios que marque abajo</span></label>
            </fieldset>
            <fieldset className="choice-group">
              <legend className="field-label">Servicios que sí se le pagan (si elegiste "solo los servicios")</legend>
              {serviceNames.map((name) => (
                <label key={name} className="choice"><input type="checkbox" name="services" value={name} /><span>{name}</span></label>
              ))}
            </fieldset>
            <label className="field">
              <span className="field-label">Nota (opcional)</span>
              <input className="field-input" name="note" maxLength={300} placeholder="Por ejemplo: las da en su horario de trabajo" />
            </label>
            <div><SubmitButton pendingLabel="Guardando…">Guardar excepción</SubmitButton></div>
          </form>
        </details>
      </section>
    </>
  );
}
