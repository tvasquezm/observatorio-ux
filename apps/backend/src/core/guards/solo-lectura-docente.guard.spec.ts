import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { SoloLecturaDocenteGuard } from './solo-lectura-docente.guard.js';

const PROYECTO = '11111111-1111-4111-8111-111111111111';
const SESION = '22222222-2222-4222-8222-222222222222';

const contexto = (method: string, rol?: string, extra: { params?: Record<string, string>; body?: unknown } = {}) =>
  ({ switchToHttp: () => ({ getRequest: () => ({ method, user: rol ? { id: 'docente-1', rol } : undefined, ...extra }) }) }) as unknown as ExecutionContext;

function crearGuard(creadoPorId: string) {
  const prisma = {
    proyecto: { findUnique: jest.fn().mockResolvedValue({ creadoPorId }) },
    researchSession: { findUnique: jest.fn().mockResolvedValue({ proyectoId: PROYECTO }) },
  };
  return new SoloLecturaDocenteGuard(prisma as never);
}

describe('SoloLecturaDocenteGuard', () => {
  const guard = crearGuard('estudiante-1');

  it('el docente puede consultar', async () => {
    for (const metodo of ['GET', 'HEAD', 'OPTIONS']) await expect(guard.canActivate(contexto(metodo, 'DOCENTE'))).resolves.toBe(true);
  });

  it('el docente no puede crear, modificar ni eliminar en proyectos de estudiantes', async () => {
    for (const metodo of ['POST', 'PATCH', 'PUT', 'DELETE']) {
      await expect(guard.canActivate(contexto(metodo, 'DOCENTE', { params: { proyectoId: PROYECTO } }))).rejects.toThrow(ForbiddenException);
    }
    await expect(guard.canActivate(contexto('POST', 'DOCENTE'))).rejects.toThrow(ForbiddenException);
  });

  it('el docente trabaja con normalidad en los proyectos que creó (por ruta, cuerpo o sesión)', async () => {
    const propio = crearGuard('docente-1');
    await expect(propio.canActivate(contexto('POST', 'DOCENTE', { params: { proyectoId: PROYECTO } }))).resolves.toBe(true);
    await expect(propio.canActivate(contexto('POST', 'DOCENTE', { body: { proyectoId: PROYECTO } }))).resolves.toBe(true);
    await expect(propio.canActivate(contexto('PATCH', 'DOCENTE', { params: { id: SESION } }))).resolves.toBe(true);
  });

  it('estudiantes y administración conservan sus permisos', async () => {
    for (const rol of ['ESTUDIANTE', 'ADMIN']) await expect(guard.canActivate(contexto('POST', rol))).resolves.toBe(true);
  });
});
