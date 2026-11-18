// Contador de solicitudes de mentores pendientes para el menú del staff. Solo servidor.
import { staffScope } from './staffAccess.js';
import { createMentorRequestRepositoryFromEnv } from '../integrations/mentorRequestRepository.js';
import { pendingInScope } from '../domain/mentorLinks.js';

/** Devuelve 0 si no es staff o si falla la consulta: el menú no debe romper la página. */
export async function pendingRequestCount() {
  try {
    const scope = await staffScope();
    if (!scope) return 0;
    const pending = await createMentorRequestRepositoryFromEnv().listRequests({ status: 'pendiente' });
    return pendingInScope(pending, scope.allowed);
  } catch {
    return 0;
  }
}
