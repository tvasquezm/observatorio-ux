import { CallHandler, ExecutionContext, ForbiddenException, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { PrismaService } from '../database/prisma.service.js';

const METODOS_DE_LECTURA = new Set(['GET', 'HEAD', 'OPTIONS']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MENSAJE = 'La sala ya terminó: solo su docente y la administración pueden consultarla.';

type Peticion = {
  method: string;
  path?: string;
  url?: string;
  user?: { rol?: string };
  params?: Record<string, string | undefined>;
  body?: { proyectoId?: unknown; salaId?: unknown };
};

/**
 * Una sala cuya fecha de término ya pasó deja de ser accesible para los estudiantes (la consulta se corta en
 * ProjectAccessService y SalasService); este interceptor cierra además cualquier escritura que no pase por ahí,
 * como crear proyectos o equipos. Docentes y administración no cambian.
 * Es un interceptor (y no un guard global) porque corre después de la autenticación, con el usuario ya puesto.
 */
@Injectable()
export class SalaVencidaInterceptor implements NestInterceptor {
  constructor(private readonly prisma: PrismaService) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    if (context.getType() === 'http') {
      const request = context.switchToHttp().getRequest<Peticion>();
      if (request.user?.rol === 'ESTUDIANTE' && !METODOS_DE_LECTURA.has(request.method.toUpperCase())) {
        const salaId = await this.salaDe(request);
        if (salaId && (await this.estaVencida(salaId))) throw new ForbiddenException(MENSAJE);
      }
    }
    return next.handle();
  }

  private async estaVencida(salaId: string): Promise<boolean> {
    const sala = await this.prisma.sala.findUnique({ where: { id: salaId }, select: { fechaFin: true } });
    return !!sala?.fechaFin && sala.fechaFin < new Date();
  }

  /** La sala sale de la ruta (`salas/:salaId`), del cuerpo (`salaId`), o del proyecto o la sesión que se está tocando. */
  private async salaDe(request: Peticion): Promise<string | null> {
    const { params = {}, body } = request;
    const ruta = request.path ?? request.url ?? '';
    const valido = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);

    if (valido(params.salaId)) return params.salaId;
    if (valido(body?.salaId)) return body.salaId;

    let proyectoId: string | undefined;
    if (valido(params.proyectoId)) proyectoId = params.proyectoId;
    else if (valido(body?.proyectoId)) proyectoId = body.proyectoId;
    else if (valido(params.id) && /\/projects\//.test(ruta)) proyectoId = params.id;
    else if (valido(params.id) && /\/card-sorting\/sessions\//.test(ruta)) {
      const sesion = await this.prisma.researchSession.findUnique({ where: { id: params.id }, select: { proyectoId: true } });
      proyectoId = sesion?.proyectoId;
    }
    if (!proyectoId) return null;
    const proyecto = await this.prisma.proyecto.findUnique({ where: { id: proyectoId }, select: { salaId: true } });
    return proyecto?.salaId ?? null;
  }
}
