// apps/frontend/src/shared/api/artifacts.api.ts
//
// Cliente genérico para ArtifactsController (backend), compartido por las
// tres features que usan el modelo versionado UxArtifact: persona,
// journey-map, momentos-criticos. Sin estado, sin hooks — solo fetch + tipos,
// mismo criterio que features/card-sorting/api/card-sorting.api.ts.
//
// Auth por cookie httpOnly `evaluadorToken` (Fase 3) — este cliente ya no
// toca localStorage para el token; usa `credentials: 'include'` para que
// el navegador la reenvíe sola, y agrega el header CSRF (`csrfHeaders`,
// ver ./csrf.ts) en cada mutación.

import { fechaChile } from '../../features/heuristica-flujo/flujo-utils';
import { evaluatorRequest } from './evaluator-client';

export type TipoArtefacto = 'PERSONA' | 'JOURNEY_MAP' | 'MOMENTOS_CRITICOS';

export interface UxArtifact<TContenido = unknown> {
  id: string;
  proyectoId: string;
  tipo: TipoArtefacto;
  artefactoLogicoId: string;
  version: number;
  contenido: TContenido;
  autorId: string;
  autor?: { id: string; nombre: string } | null;
  createdAt: string;
  lockedById: string | null;
  lockedUntil: string | null;
  /** Quién tiene hoy el bloqueo de edición (solo viene en el listado). */
  bloqueadoPor?: { id: string; nombre: string } | null;
}

// Estructura acordada tras la decisión del dueño (Sprint 3): el backend
// ahora emite `message` como { campo, mensaje }[] en los 400 de validación
// (ver exceptionFactory en main.ts), así que se recupera el detalle por campo.
export interface DetalleValidacion {
  campo: string;
  mensaje: string;
}

export class ArtifactsApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly detalles?: DetalleValidacion[],
  ) {
    super(message);
    this.name = 'ArtifactsApiError';
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  return evaluatorRequest<T>(
    path,
    init,
    (status, message, details) => new ArtifactsApiError(status, message, details),
  );
}

/**
 * Lista los artefactos de un proyecto, opcionalmente filtrados por tipo.
 * OJO: el backend devuelve TODAS las versiones (orderBy artefactoLogicoId
 * asc, version desc), no solo la última — usar `dedupeLatestVersions` antes
 * de mostrar una lista en UI.
 */
export function listArtifacts<T = unknown>(
  proyectoId: string,
  tipo?: TipoArtefacto,
): Promise<UxArtifact<T>[]> {
  const query = tipo ? `?tipo=${tipo}` : '';
  return request<UxArtifact<T>[]>(`/projects/${proyectoId}/artifacts${query}`);
}

/** Quién guardó la versión mostrada y cuándo (hora de Chile). */
export function textoUltimaEdicion(a: Pick<UxArtifact, 'autor' | 'createdAt'>): string {
  return `Última edición por ${a.autor?.nombre ?? 'un miembro del equipo'} · ${fechaChile(a.createdAt)}`;
}

/** Aviso para la lista cuando otra persona está editando el artefacto ahora mismo; null si nadie más lo hace. */
export function textoEditandoAhora(
  a: Pick<UxArtifact, 'bloqueadoPor' | 'lockedUntil'>,
  usuarioId: string | undefined,
): string | null {
  if (!a.bloqueadoPor || a.bloqueadoPor.id === usuarioId) return null;
  if (a.lockedUntil && new Date(a.lockedUntil).getTime() < Date.now()) return null;
  return `${a.bloqueadoPor.nombre} está editando esto ahora`;
}

/** Se queda solo con la versión más reciente de cada artefacto lógico. */
export function dedupeLatestVersions<T>(items: UxArtifact<T>[]): UxArtifact<T>[] {
  const vistos = new Set<string>();
  const resultado: UxArtifact<T>[] = [];
  // El backend ya ordena version desc dentro de cada artefactoLogicoId,
  // así que el primero que aparece por id lógico es siempre el más nuevo.
  for (const item of items) {
    if (!vistos.has(item.artefactoLogicoId)) {
      vistos.add(item.artefactoLogicoId);
      resultado.push(item);
    }
  }
  return resultado;
}

// Todas las rutas de abajo llevan proyectoId porque es parte del path del
// controller completo (@Controller('projects/:proyectoId/artifacts')), aun
// en los métodos donde el handler no lo usa dentro del cuerpo (findOne,
// createVersion, lock) — Nest igual lo exige en la URL.

export function getArtifact<T = unknown>(
  proyectoId: string,
  artefactoId: string,
): Promise<UxArtifact<T>> {
  return request<UxArtifact<T>>(`/projects/${proyectoId}/artifacts/${artefactoId}`);
}

export function createArtifact<T = unknown>(
  proyectoId: string,
  tipo: TipoArtefacto,
  contenido: T,
  artefactoLogicoId?: string,
): Promise<UxArtifact<T>> {
  return request<UxArtifact<T>>(`/projects/${proyectoId}/artifacts`, {
    method: 'POST',
    body: JSON.stringify({ tipo, contenido, artefactoLogicoId }),
  });
}


/**
 * Crea una nueva versión de un artefacto lógico ya existente.
 * Pega directo al endpoint de versionado del backend
 * (`POST /projects/:proyectoId/artifacts/:artefactoId/versions`), que solo
 * espera `{ contenido }` — el `tipo` no se manda porque el backend ya lo
 * conoce a través del artefacto lógico existente (ver
 * `ArtifactsController.createVersion` / `ArtifactsService.createVersion`).
 *
 * OJO: `artefactoId` acá es cualquier fila (versión) de ese artefacto
 * lógico — el service resuelve la última versión real internamente.
 */
export function createArtifactVersion<T = unknown>(
  proyectoId: string,
  artefactoId: string,
  contenido: T,
  expectedVersion?: number,
): Promise<UxArtifact<T>> {
  return request<UxArtifact<T>>(
    `/projects/${proyectoId}/artifacts/${artefactoId}/versions`,
    { method: 'POST', body: JSON.stringify({ contenido, expectedVersion }) },
  );
}

export function acquireLock<T = unknown>(
  proyectoId: string,
  artefactoId: string,
  ttlSegundos?: number,
): Promise<UxArtifact<T>> {
  return request<UxArtifact<T>>(
    `/projects/${proyectoId}/artifacts/${artefactoId}/lock`,
    { method: 'POST', body: JSON.stringify({ ttlSegundos }) },
  );
}

export function releaseLock<T = unknown>(
  proyectoId: string,
  artefactoId: string,
): Promise<UxArtifact<T>> {
  return request<UxArtifact<T>>(
    `/projects/${proyectoId}/artifacts/${artefactoId}/lock`,
    { method: 'DELETE' },
  );
}

/**
 * Elimina el artefacto. El backend hace soft delete (marca `deletedAt` en
 * todas las versiones del artefacto lógico) — la fila nunca se borra de la
 * base de datos, así que el objeto devuelto sigue existiendo, solo que ya
 * no aparecerá en listArtifacts.
 */
export function deleteArtifact(
  proyectoId: string,
  artefactoId: string,
): Promise<void> {
  return request<void>(`/projects/${proyectoId}/artifacts/${artefactoId}`, {
    method: 'DELETE',
  });
}
