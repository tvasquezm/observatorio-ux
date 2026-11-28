import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';

const METODOS_DE_LECTURA = new Set(['GET', 'HEAD', 'OPTIONS']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Peticion = {
  method: string;
  user?: { id?: string; rol?: string };
  params?: Record<string, string | undefined>;
  body?: { proyectoId?: unknown };
};

/**
 * El docente consulta, no produce: en las técnicas que trabajan los estudiantes (card sorting y
 * evaluación heurística) puede ver todo lo de los proyectos de sus alumnos, pero no crear ni
 * modificar nada. En los proyectos que creó él mismo sí puede trabajar con normalidad.
 * Va después de JwtAuthGuard, que es quien deja al usuario en la petición.
 */
@Injectable()
export class SoloLecturaDocenteGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Peticion>();
    if (request.user?.rol !== 'DOCENTE' || METODOS_DE_LECTURA.has(request.method.toUpperCase())) return true;

    if (await this.esProyectoPropio(request)) return true;
    throw new ForbiddenException('Como docente solo puedes consultar esta técnica en los proyectos de tus estudiantes: crear y editar lo hacen ellos.');
  }

  /** El proyecto sale de la ruta (`:proyectoId`), del cuerpo o, en card sorting, de la sesión (`:id`). */
  private async esProyectoPropio(request: Peticion): Promise<boolean> {
    let proyectoId = request.params?.proyectoId ?? (typeof request.body?.proyectoId === 'string' ? request.body.proyectoId : undefined);
    if (!proyectoId && request.params?.id && UUID.test(request.params.id)) {
      const sesion = await this.prisma.researchSession.findUnique({ where: { id: request.params.id }, select: { proyectoId: true } });
      proyectoId = sesion?.proyectoId;
    }
    if (!proyectoId || !UUID.test(proyectoId)) return false;
    const proyecto = await this.prisma.proyecto.findUnique({ where: { id: proyectoId }, select: { creadoPorId: true } });
    return proyecto?.creadoPorId === request.user?.id;
  }
}
