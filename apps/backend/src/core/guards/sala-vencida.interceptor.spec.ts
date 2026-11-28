import { ForbiddenException, type CallHandler, type ExecutionContext } from '@nestjs/common';
import { of } from 'rxjs';
import { SalaVencidaInterceptor } from './sala-vencida.interceptor.js';

const SALA = '11111111-1111-4111-8111-111111111111';
const PROYECTO = '22222222-2222-4222-8222-222222222222';
const SESION = '33333333-3333-4333-8333-333333333333';
const AYER = new Date(Date.now() - 86_400_000);
const MANANA = new Date(Date.now() + 86_400_000);

const contexto = (req: Record<string, unknown>) => ({ getType: () => 'http', switchToHttp: () => ({ getRequest: () => req }) }) as unknown as ExecutionContext;
const siguiente: CallHandler = { handle: () => of('ok') };

function crear(fechaFin: Date | null) {
  const prisma = {
    sala: { findUnique: jest.fn().mockResolvedValue({ fechaFin }) },
    proyecto: { findUnique: jest.fn().mockResolvedValue({ salaId: SALA }) },
    researchSession: { findUnique: jest.fn().mockResolvedValue({ proyectoId: PROYECTO }) },
  };
  return new SalaVencidaInterceptor(prisma as never);
}
const estudiante = { rol: 'ESTUDIANTE' };

describe('SalaVencidaInterceptor', () => {
  it('bloquea al estudiante crear un proyecto en una sala vencida', async () => {
    await expect(crear(AYER).intercept(contexto({ method: 'POST', path: '/projects', user: estudiante, body: { salaId: SALA } }), siguiente)).rejects.toThrow(ForbiddenException);
  });

  it('bloquea escribir en proyectos y sesiones de una sala vencida', async () => {
    const guard = crear(AYER);
    for (const req of [
      { method: 'PATCH', path: '/projects/' + PROYECTO, params: { id: PROYECTO } },
      { method: 'POST', path: `/projects/${PROYECTO}/artifacts`, params: { proyectoId: PROYECTO } },
      { method: 'POST', path: '/card-sorting/sessions', body: { proyectoId: PROYECTO } },
      { method: 'PATCH', path: `/card-sorting/sessions/${SESION}/cerrar`, params: { id: SESION } },
      { method: 'POST', path: `/salas/${SALA}/equipos`, params: { salaId: SALA } },
    ]) await expect(guard.intercept(contexto({ ...req, user: estudiante }), siguiente)).rejects.toThrow(ForbiddenException);
  });

  it('deja consultar, y no afecta a salas vigentes, sin término, docentes ni participantes', async () => {
    const vencida = crear(AYER);
    const lectura = contexto({ method: 'GET', path: `/projects/${PROYECTO}`, params: { id: PROYECTO }, user: estudiante });
    await expect(vencida.intercept(lectura, siguiente).then(o => o.toPromise())).resolves.toBe('ok');
    for (const user of [{ rol: 'DOCENTE' }, { rol: 'PARTICIPANTE' }]) {
      await expect(vencida.intercept(contexto({ method: 'POST', path: `/projects/${PROYECTO}/artifacts`, params: { proyectoId: PROYECTO }, user }), siguiente)).resolves.toBeDefined();
    }
    for (const fin of [MANANA, null]) {
      await expect(crear(fin).intercept(contexto({ method: 'POST', path: `/projects/${PROYECTO}/artifacts`, params: { proyectoId: PROYECTO }, user: estudiante }), siguiente)).resolves.toBeDefined();
    }
  });
});
