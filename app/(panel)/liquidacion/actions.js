'use server';

import { redirect } from 'next/navigation';
import { staffScope } from '../../../src/web/staffAccess.js';
import { optionalUser } from '../../../src/web/currentUser.js';
import { mentorPeople } from '../../../src/web/payrollView.js';
import { createBookingRepositoryFromEnv } from '../../../src/integrations/bookingRepository.js';
import { createPayRepositoryFromEnv } from '../../../src/integrations/payRepository.js';
import { validateAdjustment } from '../../../src/domain/payroll.js';

// Solo staff. Devuelve las sedes que puede ver, quién es y las personas (mentores) de esas sedes.
async function context() {
  const scope = await staffScope();
  const user = await optionalUser();
  if (!scope || !user) redirect('/login');
  const mentors = (await createBookingRepositoryFromEnv().listMentorsBasic()).filter((m) => scope.allowed.includes(Number(m.academy_id)));
  return { scope, user, people: mentorPeople(mentors), payRepo: createPayRepositoryFromEnv() };
}

// Vuelve a la misma vista de Liquidación (mes, corte y sede) con un aviso.
function back(formData, result) {
  const params = new URLSearchParams();
  for (const key of ['tipo', 'mes', 'sede']) {
    const value = String(formData.get(key) || '');
    if (/^[\w-]{1,10}$/.test(value)) params.set(key, value);
  }
  for (const [key, value] of Object.entries(result)) params.set(key, value);
  return `/liquidacion?${params}#ajustes`;
}

/** Carga horas extra o una ausencia de un mentor. */
export async function addAdjustment(formData) {
  const { scope, user, people, payRepo } = await context();
  const person = people.find((p) => p.email === String(formData.get('person') || '').trim().toLowerCase());
  if (!person) redirect(back(formData, { error: 'mentor' }));
  // La sede que paga se elige aparte: puede ser una donde la persona no tiene perfil de mentor.
  const academyId = Number(formData.get('academyId'));
  if (!scope.allowed.includes(academyId)) redirect(back(formData, { error: 'sede' }));
  const checked = validateAdjustment({
    kind: formData.get('kind'), date: formData.get('date'), quantity: formData.get('quantity'),
    hourlyRate: formData.get('hourlyRate'), currency: formData.get('currency'), comment: formData.get('comment'),
  });
  if (!checked.ok) redirect(back(formData, { error: checked.error }));
  await payRepo.addAdjustment({
    ...checked.value,
    mentor_email: person.email,
    mentor_name: person.name,
    academy_id: academyId,
    created_by_email: user.email,
    created_by_name: user.name,
  });
  redirect(back(formData, { ok: 'ajuste' }));
}

/** Borra un ajuste (solo de una sede que el usuario puede ver). */
export async function removeAdjustment(formData) {
  const { scope, payRepo } = await context();
  const id = Number(formData.get('id'));
  const adjustment = Number.isInteger(id) ? await payRepo.getAdjustment(id) : null;
  if (!adjustment || !scope.allowed.includes(Number(adjustment.academy_id))) redirect(back(formData, { error: 'ajuste' }));
  await payRepo.deleteAdjustment(id);
  redirect(back(formData, { ok: 'borrado' }));
}

// Nombres de servicios que existen en 4Geeks: las reglas solo aceptan esos, para evitar errores de tipeo.
async function knownServiceNames() {
  return new Set((await createBookingRepositoryFromEnv().listKnownServices()).map((s) => s.name));
}

/** Agrega un servicio a la lista de los que se pagan. */
export async function addPaidService(formData) {
  const { payRepo } = await context();
  const name = String(formData.get('name') || '');
  if (!(await knownServiceNames()).has(name)) redirect('/liquidacion/reglas?error=servicio');
  await payRepo.addPaidService(name);
  redirect('/liquidacion/reglas?ok=servicio');
}

/** Quita un servicio de la lista de los que se pagan. */
export async function removePaidService(formData) {
  const { payRepo } = await context();
  await payRepo.removePaidService(String(formData.get('name') || ''));
  redirect('/liquidacion/reglas?ok=servicio-quitado');
}

/** Guarda la excepción de una persona: no se le paga ninguna, o solo ciertos servicios. */
export async function savePayRule(formData) {
  const { user, people, payRepo } = await context();
  const email = String(formData.get('email') || '').trim().toLowerCase();
  const person = people.find((p) => p.email === email);
  const mode = String(formData.get('mode') || '');
  if (!person || !['none', 'only'].includes(mode)) redirect('/liquidacion/reglas?error=regla');
  const known = await knownServiceNames();
  const services = mode === 'only' ? [...new Set(formData.getAll('services').map(String))].filter((name) => known.has(name)) : [];
  if (mode === 'only' && services.length === 0) redirect('/liquidacion/reglas?error=servicios');
  await payRepo.savePayRule({
    email, name: person.name, mode, services,
    note: String(formData.get('note') || '').trim().slice(0, 300) || null,
    updated_by: user.email, updated_at: new Date().toISOString(),
  });
  redirect('/liquidacion/reglas?ok=regla');
}

/** Quita la excepción de una persona: vuelve a la regla general. */
export async function deletePayRule(formData) {
  const { payRepo } = await context();
  const id = Number(formData.get('id'));
  if (Number.isInteger(id)) await payRepo.deletePayRule(id);
  redirect('/liquidacion/reglas?ok=regla-quitada');
}
