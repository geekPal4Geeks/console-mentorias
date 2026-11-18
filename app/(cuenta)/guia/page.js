import Link from 'next/link';
import { requireUser, mentorProfilesFor } from '../../../src/web/currentUser.js';
import { isStaffRequest } from '../../../src/web/staffAccess.js';
import { studentRoleOf } from '../../../src/web/studentAccess.js';
import { loadPayPolicy } from '../../../src/application/payroll.js';
import { createPayRepositoryFromEnv } from '../../../src/integrations/payRepository.js';
import { MIN_PAID_MINUTES } from '../../../src/domain/payroll.js';
import { DEFAULT_REMINDER_HOURS } from '../../../src/domain/reminders.js';
import VideoGuide from '../../ui/VideoGuide.js';

export const dynamic = 'force-dynamic';

const TOLERANCE_MINUTES = 10;

// Guía para mentores: las pautas para que cada mentoría quede bien registrada y se pague lo que corresponde.
export default async function MentorGuidePage() {
  const { user } = await requireUser('/guia');
  const [mentors, isStaff] = await Promise.all([mentorProfilesFor(user), isStaffRequest()]);

  // La guía es para mentores y para el equipo. Un alumno no la necesita.
  if (mentors.length === 0 && !isStaff && !studentRoleOf(user)) {
    return (
      <>
        <h1 className="page-title">Guía de mentorías.</h1>
        <div className="card text-muted">Esta guía es para mentores. Tus mentorías reservadas están en <Link className="link" href="/mis-reservas">Mis reservas</Link>.</div>
      </>
    );
  }
  const policy = await loadPayPolicy({ payRepo: createPayRepositoryFromEnv() });

  return (
    <>
      <header>
        <div className="eyebrow"><span className="num-badge">03</span>Como mentor</div>
        <h1 className="page-title">Guía de mentorías.</h1>
        <p className="page-subtitle">Lo que hay que hacer en cada mentoría para que quede bien registrada y se pague lo que corresponde.</p>
      </header>

      <nav className="guide-toc" aria-label="Secciones de la guía">
        {SECTIONS.map((section) => <a key={section.id} href={`#${section.id}`}>{section.label}</a>)}
      </nav>

      <section className="card" id="videos" aria-labelledby="videos-titulo">
        <h2 className="card-title" id="videos-titulo">Videos</h2>
        <p className="card-subtitle">Si eres nuevo, empieza por el de bienvenida: recorre todo el panel.</p>
        <div className="video-grid">
          <VideoGuide video="demo" description="Agenda, reservas, recordatorios, feedback, cohortes y pago." />
          <VideoGuide video="enlace" description="Para que tus alumnos reserven aquí y no en Calendly." />
        </div>
      </section>

      <div className="guide-key" role="note">
        <span className="guide-key-icon" aria-hidden="true"><Icon name="key" /></span>
        <div>
          <strong>Lo más importante</strong>
          <p>
            Entra siempre al link de la mentoría a la hora, aunque el alumno no aparezca o te haya avisado por otro lado.
            Esa entrada es la prueba de que estuviste: sin ella, la mentoría no se puede pagar. Si el alumno no llega, también queda registrado.
          </p>
        </div>
      </div>

      <section className="card" aria-labelledby="linea">
        <h2 className="card-title" id="linea">Una mentoría, de principio a fin</h2>
        <p className="card-subtitle">Los momentos que cuentan para el registro y para el pago.</p>
        <ol className="guide-timeline">
          <li>
            <span className="tl-dot"><Icon name="bell" /></span>
            <span className="tl-when">{DEFAULT_REMINDER_HOURS} h antes</span>
            <span className="tl-what">Llega el recordatorio por Slack. Confirma que vas.</span>
          </li>
          <li className="tl-key">
            <span className="tl-dot"><Icon name="video" /></span>
            <span className="tl-when">A la hora</span>
            <span className="tl-what">Entra al link de 4Geeks, aunque el alumno no esté.</span>
          </li>
          <li>
            <span className="tl-dot"><Icon name="clock" /></span>
            <span className="tl-when">+{TOLERANCE_MINUTES} min</span>
            <span className="tl-what">Si no llegó, queda como ausencia del alumno.</span>
          </li>
          <li>
            <span className="tl-dot"><Icon name="check" /></span>
            <span className="tl-when">+{MIN_PAID_MINUTES} min</span>
            <span className="tl-what">Con el alumno conectado, desde aquí cuenta como realizada.</span>
          </li>
          <li>
            <span className="tl-dot"><Icon name="door" /></span>
            <span className="tl-when">Al terminar</span>
            <span className="tl-what">Cierra la sesión desde la plataforma.</span>
          </li>
          <li>
            <span className="tl-dot"><Icon name="note" /></span>
            <span className="tl-when">Después</span>
            <span className="tl-what">Carga el feedback desde el historial de Mi agenda.</span>
          </li>
        </ol>
      </section>

      <div className="guide-grid">
        <GuideCard id="antes" icon="calendar" step="1" title="Antes de la mentoría">
          <li>Mantén tu disponibilidad al día en <Link className="link" href="/mi-agenda">Mi agenda</Link>. Si un día no puedes, bloquéalo ahí: nadie podrá reservarte.</li>
          <li>Conecta tu Google Calendar si lo usas: lo ocupado deja de ofrecerse y cada reserva aparece en tu calendario.</li>
          <li>Los alumnos reservan solo con tu link de reservas, que está en Mi agenda. No agendes por chat ni por otra herramienta: esas mentorías no quedan registradas.</li>
          <li>Recibes un recordatorio por Slack {DEFAULT_REMINDER_HOURS} horas antes (el día antes si es una mock interview). Confirma que vas con el botón.</li>
          <li>Revisa la ficha del alumno antes de entrar: alertas, inasistencias y feedback de mentorías anteriores.</li>
        </GuideCard>

        <GuideCard id="durante" icon="video" step="2" title="Durante la mentoría">
          <li>Entra con el botón "Entrar ahora" de Mi agenda o con el link del recordatorio. Usa siempre el link de 4Geeks, no una sala propia.</li>
          <li>Si el alumno no llega, espera {TOLERANCE_MINUTES} minutos conectado. Después queda como ausencia del alumno.</li>
          <li>Una mentoría cuenta cuando dura más de {MIN_PAID_MINUTES} minutos con el alumno conectado.</li>
          <li>Al terminar, cierra la sesión desde la plataforma para que quede bien la hora de fin.</li>
        </GuideCard>

        <GuideCard id="despues" icon="note" step="3" title="Después de la mentoría">
          <li>Carga el feedback desde el historial de Mi agenda. Queda en la ficha del alumno y lo ve el próximo mentor.</li>
          <li>En una mock interview elige además el resultado: "Aprueba" o "Repetir sesión". Con eso se avisa al equipo de carreras.</li>
          <li>El feedback no se puede editar después de guardarlo. Si te equivocaste, avísale a tu Program Manager.</li>
          <li>Si viste algo que el equipo debería saber (no entrega, no entiende un tema, un problema que afecta el curso), déjalo como comentario en la ficha.</li>
        </GuideCard>

        <GuideCard id="cancelar" icon="x-calendar" step="4" title="Si hay que cancelar">
          <li>Si no puedes dar una mentoría, cancélala desde Mi agenda lo antes posible y deja una nota. El alumno recibe el aviso y puede elegir otro horario.</li>
          <li>Si te ausentas uno o varios días, bloquéalos en Mi agenda. Si ya había reservas, la plataforma te ofrece cancelarlas y avisar.</li>
          <li>No canceles ni reprogrames por chat: el alumno debe hacerlo desde la plataforma para que quede registrado.</li>
        </GuideCard>
      </div>

      <section className="card" aria-labelledby="pago" id="pago-seccion">
        <h2 className="card-title guide-title" id="pago"><span className="guide-step">5</span>Qué se paga</h2>
        <div className="pay-compare">
          <div className="pay-yes">
            <h3><Icon name="check" /> Se paga (1 hora por mentoría)</h3>
            <ul>
              <li>Estuvieron tú y el alumno, duró más de {MIN_PAID_MINUTES} minutos y el servicio es pago.</li>
              <li>Horas extra que te pida el equipo (por ejemplo, corregir proyectos).</li>
            </ul>
          </div>
          <div className="pay-no">
            <h3><Icon name="x" /> No se paga</h3>
            <ul>
              <li>No entraste al link.</li>
              <li>Duró {MIN_PAID_MINUTES} minutos o menos.</li>
              <li>El servicio no es pago.</li>
              <li>La diste dentro de tu horario de trabajo en 4Geeks.</li>
              <li>Las ausencias que cargue el equipo se descuentan.</li>
            </ul>
          </div>
        </div>
        <p className="small text-muted">
          Servicios pagos: {policy.paidNames.join(', ')} y las mock interviews. Todo lo ves en{' '}
          <Link className="link" href="/mis-mentorias">Mis mentorías y pago</Link>, con el motivo cuando algo no se paga.
        </p>
      </section>

      <div className="guide-grid">
        <GuideCard id="cortes" icon="calendar" step="6" title="Cuándo se liquida">
          <li><strong>En nómina:</strong> el periodo termina el lunes anterior al último viernes de cada mes.</li>
          <li><strong>Si facturas:</strong> se cuenta el mes calendario, del primer al último día.</li>
          <li>Revisa tu página antes del corte. Si falta una mentoría o un estado está mal, avísale a tu Program Manager antes de esa fecha.</li>
        </GuideCard>

        <GuideCard id="cohortes" icon="people" step="7" title="Tus cohortes y tus alumnos">
          <li>En <Link className="link" href="/cohortes">Cohortes</Link> ves a los alumnos de las cohortes donde enseñas, con sus alertas, inasistencias y proyectos sin entregar.</li>
          <li>Durante el prework puedes sumar una inasistencia desde el listado de la cohorte; el número se corrige en la ficha.</li>
          <li>El skill review se carga en la ficha de cada alumno: puntajes de 0 a 5, en qué se destaca y si lo recomiendas para TA.</li>
          <li>La información de los alumnos es para acompañarlos. No la compartas fuera del equipo.</li>
        </GuideCard>
      </div>
    </>
  );
}

const SECTIONS = [
  { id: 'videos', label: 'Videos' },
  { id: 'antes', label: 'Antes' },
  { id: 'durante', label: 'Durante' },
  { id: 'despues', label: 'Después' },
  { id: 'cancelar', label: 'Cancelar' },
  { id: 'pago-seccion', label: 'Qué se paga' },
  { id: 'cortes', label: 'Liquidación' },
  { id: 'cohortes', label: 'Cohortes' },
];

function GuideCard({ id, icon, step, title, children }) {
  return (
    <section className="card guide-card" id={id} aria-labelledby={`${id}-titulo`}>
      <div className="guide-card-head">
        <span className="guide-icon" aria-hidden="true"><Icon name={icon} /></span>
        <h2 className="card-title" id={`${id}-titulo`}><span className="guide-step-text">{step}.</span> {title}</h2>
      </div>
      <ul className="guide-list">{children}</ul>
    </section>
  );
}

// Íconos de línea simples (sin marcas), en el color del texto.
const ICONS = {
  key: 'M15 7a4 4 0 1 1-3.9 5H3v3h3v2h3v-2h2.1A4 4 0 0 1 15 7zm1 3h.01',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4l2-2zM10 20a2 2 0 0 0 4 0',
  video: 'M3 7h12v10H3zM15 10l6-3v10l-6-3',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  check: 'M5 12l4 4 10-10',
  x: 'M6 6l12 12M18 6L6 18',
  door: 'M14 4H6v16h8M10 12h10M17 9l3 3-3 3',
  note: 'M5 4h10l4 4v12H5zM15 4v4h4M8 12h8M8 16h6',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  'x-calendar': 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M10 13l4 4M14 13l-4 4',
  people: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3 3-5 6-5s6 2 6 5M16 11a3 3 0 1 0 0-6M18 15c2 .6 3 2.4 3 5',
};

function Icon({ name }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}
