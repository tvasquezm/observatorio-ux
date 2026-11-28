import { ForbiddenException } from '@nestjs/common';
import { ActorSesion, EstadoSesion, TipoSesion } from '../../../../generated/prisma/client.js';
import { PrismaService } from '../../../../core/database/prisma.service.js';
import { ProjectAccessService } from '../../../../core/access/project-access.service.js';
import { AuthenticatedUser } from '../../../auth/types/authenticated-user.interface.js';
import { CardSortingService } from '../card-sorting.service.js';

describe('CardSortingService analytics y ciclo de vida', () => {
  const user = {
    id: 'evaluador-1',
    rol: 'ESTUDIANTE',
    actor: 'EVALUADOR',
  } as AuthenticatedUser;

  function createService() {
    const prisma = {
      researchSession: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      consentimiento: { findFirst: jest.fn() },
      cardGrouping: { findMany: jest.fn() },
      proyecto: { findUnique: jest.fn().mockResolvedValue({ sala: null }) },
    };
    const projectAccess = { assertAccess: jest.fn() };
    return {
      prisma,
      projectAccess,
      service: new CardSortingService(
        prisma as unknown as PrismaService,
        projectAccess as unknown as ProjectAccessService,
      ),
    };
  }

  it('consolida por nombre las categorías abiertas creadas por participantes distintos', async () => {
    const { prisma, service } = createService();
    prisma.researchSession.findUnique.mockResolvedValue({
      id: 'estudio-1',
      nombre: 'Navegación principal',
      proyectoId: 'proyecto-1',
      evaluadorId: user.id,
      tipo: TipoSesion.CARD_SORTING,
      actor: ActorSesion.EVALUADOR,
      cerrado: false,
      createdAt: new Date('2026-09-13T12:00:00Z'),
      cardsDefinidas: [
        { id: 'card-1', etiqueta: 'Biblioteca' },
        { id: 'card-2', etiqueta: 'Calendario' },
      ],
    });
    prisma.researchSession.findMany.mockResolvedValue([{ id: 'p-1' }, { id: 'p-2' }]);
    prisma.cardGrouping.findMany.mockResolvedValue([
      {
        participanteSesionId: 'p-1',
        cardId: 'card-1',
        categoryId: 'category-a',
        card: { id: 'card-1', etiqueta: 'Biblioteca' },
        category: { id: 'category-a', nombre: 'Servicios' },
      },
      {
        participanteSesionId: 'p-1',
        cardId: 'card-2',
        categoryId: 'category-a',
        card: { id: 'card-2', etiqueta: 'Calendario' },
        category: { id: 'category-a', nombre: 'Servicios' },
      },
      {
        participanteSesionId: 'p-2',
        cardId: 'card-1',
        categoryId: 'category-b',
        card: { id: 'card-1', etiqueta: 'Biblioteca' },
        category: { id: 'category-b', nombre: ' servicios ' },
      },
      {
        participanteSesionId: 'p-2',
        cardId: 'card-2',
        categoryId: 'category-b',
        card: { id: 'card-2', etiqueta: 'Calendario' },
        category: { id: 'category-b', nombre: ' servicios ' },
      },
    ]);

    const analytics = await service.getAnalytics('estudio-1', user);

    expect(analytics.categorias).toEqual(['Servicios']);
    expect(analytics.matrizSimilitud).toEqual([[100, 100], [100, 100]]);
    expect(analytics.clusters).toEqual([
      { nombre: 'Servicios', tarjetas: ['Biblioteca', 'Calendario'], acuerdo: 100 },
    ]);
    expect(analytics.resultsMatrix.filas[0].valores).toEqual([2]);
    expect(analytics.popularPlacementsMatrix.filas[0].valores).toEqual([100]);
  });

  it('devuelve la vista anónima por participante, en orden y sin identificadores', async () => {
    const { prisma, service } = createService();
    prisma.researchSession.findUnique.mockResolvedValue({
      id: 'estudio-1',
      nombre: 'Navegación',
      proyectoId: 'proyecto-1',
      evaluadorId: user.id,
      tipo: TipoSesion.CARD_SORTING,
      actor: ActorSesion.EVALUADOR,
      cerrado: false,
      createdAt: new Date('2026-09-13T12:00:00Z'),
      cardsDefinidas: [
        { id: 'card-1', etiqueta: 'Biblioteca' },
        { id: 'card-2', etiqueta: 'Calendario' },
      ],
    });
    prisma.researchSession.findMany.mockResolvedValue([{ id: 'p-1' }, { id: 'p-2' }]);
    const g = (p: string, c: string, label: string, cat: string) => ({
      participanteSesionId: p,
      cardId: c,
      card: { id: c, etiqueta: label },
      category: { id: `${p}-${cat}`, nombre: cat },
    });
    prisma.cardGrouping.findMany.mockResolvedValue([
      g('p-1', 'card-1', 'Biblioteca', 'Servicios'),
      g('p-1', 'card-2', 'Calendario', 'Servicios'),
      g('p-2', 'card-1', 'Biblioteca', 'Recursos'),
      g('p-2', 'card-2', 'Calendario', 'Agenda'),
    ]);

    const analytics = await service.getAnalytics('estudio-1', user);

    expect(prisma.researchSession.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ completadoAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      }),
    );
    expect(analytics.participantes).toEqual([
      { orden: 1, categoriasCount: 1, grupos: [{ categoria: 'Servicios', tarjetas: ['Biblioteca', 'Calendario'] }] },
      {
        orden: 2,
        categoriasCount: 2,
        grupos: [
          { categoria: 'Agenda', tarjetas: ['Calendario'] },
          { categoria: 'Recursos', tarjetas: ['Biblioteca'] },
        ],
      },
    ]);
    expect(JSON.stringify(analytics.participantes)).not.toContain('p-1');
  });

  it('permite cerrar y volver a abrir el estudio sin borrar resultados', async () => {
    const { prisma, service } = createService();
    prisma.researchSession.findUnique.mockResolvedValue({
      id: 'estudio-1',
      evaluadorId: user.id,
      proyectoId: 'proyecto-1',
      tipo: TipoSesion.CARD_SORTING,
      actor: ActorSesion.EVALUADOR,
      estado: EstadoSesion.INVITADO,
    });
    prisma.researchSession.update.mockImplementation(({ data }) =>
      Promise.resolve({ id: 'estudio-1', ...data }),
    );

    await expect(service.cerrarEstudio('estudio-1', true, user)).resolves.toMatchObject({ cerrado: true });
    await expect(service.cerrarEstudio('estudio-1', false, user)).resolves.toMatchObject({ cerrado: false });
    expect(prisma.researchSession.update).toHaveBeenNthCalledWith(1, {
      where: { id: 'estudio-1' },
      data: { cerrado: true },
      include: { cardsDefinidas: true, categoriasDefinidas: { where: { esPredefinida: true } } },
    });
  });

  it('permite al docente dueño de la sala consultar la sesión y su analítica', async () => {
    const { prisma, service } = createService();
    const docente = {
      id: 'docente-1',
      rol: 'DOCENTE',
      actor: 'EVALUADOR',
    } as AuthenticatedUser;
    const base = {
      id: 'estudio-1',
      nombre: 'Navegación principal',
      proyectoId: 'proyecto-1',
      evaluadorId: 'estudiante-1',
      tipo: TipoSesion.CARD_SORTING,
      actor: ActorSesion.EVALUADOR,
      cerrado: false,
      createdAt: new Date('2026-09-13T12:00:00Z'),
      cardsDefinidas: [],
      proyecto: { sala: { profesorId: docente.id } },
    };
    prisma.researchSession.findUnique.mockResolvedValue({
      ...base,
      categoriasDefinidas: [],
      agrupaciones: [],
      estudio: null,
    });

    await expect(service.getSession('estudio-1', docente)).resolves.toMatchObject(base);

    prisma.researchSession.findUnique.mockResolvedValue(base);
    prisma.researchSession.findMany.mockResolvedValue([]);
    prisma.cardGrouping.findMany.mockResolvedValue([]);

    await expect(service.getAnalytics('estudio-1', docente)).resolves.toMatchObject({
      participantesCount: 0,
      cardsCount: 0,
      estudio: { id: 'estudio-1', proyectoId: 'proyecto-1' },
    });
  });

  describe('acceso a la analítica por proyecto', () => {
    const miembro = { id: 'miembro-1', rol: 'ESTUDIANTE', actor: 'EVALUADOR' } as AuthenticatedUser;
    const estudio = {
      id: 'estudio-1',
      nombre: 'Navegación principal',
      proyectoId: 'proyecto-1',
      evaluadorId: 'estudiante-1',
      tipo: TipoSesion.CARD_SORTING,
      actor: ActorSesion.EVALUADOR,
      cerrado: false,
      createdAt: new Date('2026-09-13T12:00:00Z'),
      cardsDefinidas: [],
    };

    function conEstudio() {
      const ctx = createService();
      ctx.prisma.researchSession.findUnique.mockResolvedValue(estudio);
      ctx.prisma.researchSession.findMany.mockResolvedValue([]);
      ctx.prisma.cardGrouping.findMany.mockResolvedValue([]);
      return ctx;
    }

    it('permite a un miembro del proyecto ver la analítica y valida con assertAccess', async () => {
      const { projectAccess, service } = conEstudio();
      projectAccess.assertAccess.mockResolvedValue(undefined);

      await expect(service.getAnalytics('estudio-1', miembro)).resolves.toMatchObject({
        estudio: { id: 'estudio-1', proyectoId: 'proyecto-1' },
      });
      expect(projectAccess.assertAccess).toHaveBeenCalledWith(
        'proyecto-1',
        miembro,
        'No tienes acceso a esta analítica.',
      );
    });

    it('rechaza a un usuario ajeno al proyecto', async () => {
      const { projectAccess, service } = conEstudio();
      projectAccess.assertAccess.mockRejectedValue(new ForbiddenException('sin acceso'));

      await expect(service.getAnalytics('estudio-1', miembro)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('el ADMIN no necesita assertAccess; un estudiante dueño sí lo pasa (por si su sala venció)', async () => {
      const { projectAccess, service } = conEstudio();
      const dueno = { id: 'estudiante-1', rol: 'ESTUDIANTE', actor: 'EVALUADOR' } as AuthenticatedUser;
      const admin = { id: 'admin-1', rol: 'ADMIN', actor: 'EVALUADOR' } as AuthenticatedUser;

      await expect(service.getAnalytics('estudio-1', dueno)).resolves.toBeDefined();
      await expect(service.getAnalytics('estudio-1', admin)).resolves.toBeDefined();
      expect(projectAccess.assertAccess).toHaveBeenCalledTimes(1); // solo la del estudiante, no la del admin
    });

    it('rechaza a un no dueño si el estudio no tiene proyecto', async () => {
      const { prisma, projectAccess, service } = conEstudio();
      prisma.researchSession.findUnique.mockResolvedValue({ ...estudio, proyectoId: null });

      await expect(service.getAnalytics('estudio-1', miembro)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(projectAccess.assertAccess).not.toHaveBeenCalled();
    });
  });

  describe('acceso a cerrar y abrir sesión por proyecto', () => {
    const miembro = { id: 'miembro-1', rol: 'ESTUDIANTE', actor: 'EVALUADOR' } as AuthenticatedUser;
    const dueno = { id: 'estudiante-1', rol: 'ESTUDIANTE', actor: 'EVALUADOR' } as AuthenticatedUser;
    const admin = { id: 'admin-1', rol: 'ADMIN', actor: 'EVALUADOR' } as AuthenticatedUser;
    const participanteAjeno = {
      id: 'participante-9',
      rol: 'ESTUDIANTE',
      actor: 'PARTICIPANTE',
      proyectoId: 'proyecto-2',
    } as AuthenticatedUser;
    const estudio = {
      id: 'estudio-1',
      nombre: 'Navegación principal',
      proyectoId: 'proyecto-1',
      evaluadorId: 'estudiante-1',
      participanteId: null,
      tipo: TipoSesion.CARD_SORTING,
      actor: ActorSesion.EVALUADOR,
      cerrado: false,
    };

    function conEstudio(sobrescribe: Record<string, unknown> = {}) {
      const ctx = createService();
      ctx.prisma.researchSession.findUnique.mockResolvedValue({ ...estudio, ...sobrescribe });
      ctx.prisma.researchSession.update.mockImplementation(({ data }) =>
        Promise.resolve({ id: 'estudio-1', ...data }),
      );
      return ctx;
    }

    it('cerrarEstudio: un miembro del proyecto puede cerrar y valida con assertAccess', async () => {
      const { projectAccess, service } = conEstudio();
      projectAccess.assertAccess.mockResolvedValue(undefined);

      await expect(service.cerrarEstudio('estudio-1', true, miembro)).resolves.toMatchObject({
        cerrado: true,
      });
      expect(projectAccess.assertAccess).toHaveBeenCalledWith(
        'proyecto-1',
        miembro,
        'No tienes permiso sobre este estudio.',
      );
    });

    it('cerrarEstudio: rechaza a un usuario ajeno al proyecto y no actualiza', async () => {
      const { prisma, projectAccess, service } = conEstudio();
      projectAccess.assertAccess.mockRejectedValue(new ForbiddenException('sin acceso'));

      await expect(service.cerrarEstudio('estudio-1', true, miembro)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.researchSession.update).not.toHaveBeenCalled();
    });

    it('cerrarEstudio: el ADMIN no necesita assertAccess; un estudiante dueño sí lo pasa (por si su sala venció)', async () => {
      const { projectAccess, service } = conEstudio();

      await expect(service.cerrarEstudio('estudio-1', true, dueno)).resolves.toBeDefined();
      await expect(service.cerrarEstudio('estudio-1', true, admin)).resolves.toBeDefined();
      expect(projectAccess.assertAccess).toHaveBeenCalledTimes(1); // solo la del estudiante, no la del admin
    });

    it('cerrarEstudio: rechaza a un no dueño si el estudio no tiene proyecto', async () => {
      const { prisma, projectAccess, service } = conEstudio({ proyectoId: null });

      await expect(service.cerrarEstudio('estudio-1', true, miembro)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(projectAccess.assertAccess).not.toHaveBeenCalled();
      expect(prisma.researchSession.update).not.toHaveBeenCalled();
    });

    it('getSession: un miembro del proyecto puede abrir el estudio y valida con assertAccess', async () => {
      const { projectAccess, service } = conEstudio();
      projectAccess.assertAccess.mockResolvedValue(undefined);

      await expect(service.getSession('estudio-1', miembro)).resolves.toMatchObject({
        id: 'estudio-1',
      });
      expect(projectAccess.assertAccess).toHaveBeenCalledWith(
        'proyecto-1',
        miembro,
        'No tienes acceso a esta sesión.',
      );
    });

    it('getSession: rechaza a un usuario ajeno al proyecto', async () => {
      const { projectAccess, service } = conEstudio();
      projectAccess.assertAccess.mockRejectedValue(new ForbiddenException('sin acceso'));

      await expect(service.getSession('estudio-1', miembro)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('getSession: el ADMIN no necesita assertAccess; un estudiante dueño sí lo pasa (por si su sala venció)', async () => {
      const { projectAccess, service } = conEstudio();

      await expect(service.getSession('estudio-1', dueno)).resolves.toBeDefined();
      await expect(service.getSession('estudio-1', admin)).resolves.toBeDefined();
      expect(projectAccess.assertAccess).toHaveBeenCalledTimes(1); // solo la del estudiante, no la del admin
    });

    it('getSession: un participante de otro proyecto sigue en 403 sin assertAccess', async () => {
      const { projectAccess, service } = conEstudio();

      await expect(service.getSession('estudio-1', participanteAjeno)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(projectAccess.assertAccess).not.toHaveBeenCalled();
    });

    it('getSession: rechaza a un no dueño si la sesión no tiene proyecto', async () => {
      const { projectAccess, service } = conEstudio({ proyectoId: null });

      await expect(service.getSession('estudio-1', miembro)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(projectAccess.assertAccess).not.toHaveBeenCalled();
    });
  });

  it('devuelve la misma sesión si el participante ya completó el estudio', async () => {
    const { prisma, service } = createService();
    const participant = {
      id: 'participante-1',
      rol: 'PARTICIPANTE',
      actor: 'PARTICIPANTE',
      proyectoId: 'proyecto-1',
    } as AuthenticatedUser;
    const completedSession = {
      id: 'sesion-completada',
      proyectoId: 'proyecto-1',
      participanteId: participant.id,
      estudioId: 'estudio-1',
      tipo: TipoSesion.CARD_SORTING,
      actor: ActorSesion.PARTICIPANTE,
      estado: EstadoSesion.COMPLETADO,
      estudio: { id: 'estudio-1', cerrado: false },
    };
    prisma.researchSession.findUnique
      .mockResolvedValueOnce({
        id: 'estudio-1',
        proyectoId: 'proyecto-1',
        tipo: TipoSesion.CARD_SORTING,
        actor: ActorSesion.EVALUADOR,
        cerrado: false,
      })
      .mockResolvedValueOnce(completedSession);
    prisma.consentimiento.findFirst.mockResolvedValue({ aceptado: true });
    prisma.researchSession.findFirst.mockResolvedValue(completedSession);

    await expect(service.joinSession('estudio-1', participant)).resolves.toEqual(completedSession);
    expect(prisma.researchSession.create).not.toHaveBeenCalled();
    expect(prisma.researchSession.findFirst).toHaveBeenCalledWith({
      where: {
        estudioId: 'estudio-1',
        participanteId: participant.id,
        estado: {
          in: [EstadoSesion.INVITADO, EstadoSesion.EN_PROGRESO, EstadoSesion.COMPLETADO],
        },
      },
    });
  });

  describe('regla de consenso (>50%) y aviso de muestra', () => {
    // Una sola tarjeta; `votosA` participantes la ubican en "A" y el resto en "B".
    async function analyticsConVotos(votosA: number, total: number) {
      const { prisma, service } = createService();
      prisma.researchSession.findUnique.mockResolvedValue({
        id: 'estudio-1',
        nombre: 'Estudio',
        proyectoId: 'proyecto-1',
        evaluadorId: user.id,
        tipo: TipoSesion.CARD_SORTING,
        actor: ActorSesion.EVALUADOR,
        cerrado: false,
        createdAt: new Date('2026-09-13T12:00:00Z'),
        cardsDefinidas: [{ id: 'card-1', etiqueta: 'Biblioteca' }],
      });
      const participantes = Array.from({ length: total }, (_, i) => ({ id: `p-${i}` }));
      prisma.researchSession.findMany.mockResolvedValue(participantes);
      prisma.cardGrouping.findMany.mockResolvedValue(
        participantes.map((p, i) => ({
          participanteSesionId: p.id,
          cardId: 'card-1',
          categoryId: `cat-${i}`,
          card: { id: 'card-1', etiqueta: 'Biblioteca' },
          category: { id: `cat-${i}`, nombre: i < votosA ? 'A' : 'B' },
        })),
      );
      return service.getAnalytics('estudio-1', user);
    }

    it('incluye en clusters una tarjeta con 60% en la misma categoría', async () => {
      const analytics = await analyticsConVotos(6, 10);
      expect(analytics.clusters).toEqual([{ nombre: 'A', tarjetas: ['Biblioteca'], acuerdo: 60 }]);
      expect(analytics.sinConsenso).toEqual([]);
    });

    it('con 40% en A, el consenso es de la categoría mayoritaria B', async () => {
      const analytics = await analyticsConVotos(4, 10);
      expect(analytics.clusters).toEqual([{ nombre: 'B', tarjetas: ['Biblioteca'], acuerdo: 60 }]);
      expect(analytics.sinConsenso).toEqual([]);
    });

    it('no da consenso con 50% exacto (la regla es estrictamente mayor)', async () => {
      const analytics = await analyticsConVotos(5, 10);
      expect(analytics.clusters).toEqual([]);
      expect(analytics.sinConsenso).toEqual(['Biblioteca']);
      expect(analytics.umbrales.consenso).toBe(50);
    });

    it('deja sin consenso una tarjeta repartida en tres categorías', async () => {
      const { prisma, service } = createService();
      prisma.researchSession.findUnique.mockResolvedValue({
        id: 'estudio-1',
        nombre: 'Estudio',
        proyectoId: 'proyecto-1',
        evaluadorId: user.id,
        tipo: TipoSesion.CARD_SORTING,
        actor: ActorSesion.EVALUADOR,
        cerrado: false,
        createdAt: new Date('2026-09-13T12:00:00Z'),
        cardsDefinidas: [{ id: 'card-1', etiqueta: 'Biblioteca' }],
      });
      const nombres = ['A', 'B', 'C', 'A', 'B'];
      prisma.researchSession.findMany.mockResolvedValue(nombres.map((_, i) => ({ id: `p-${i}` })));
      prisma.cardGrouping.findMany.mockResolvedValue(
        nombres.map((nombre, i) => ({
          participanteSesionId: `p-${i}`,
          cardId: 'card-1',
          categoryId: `cat-${i}`,
          card: { id: 'card-1', etiqueta: 'Biblioteca' },
          category: { id: `cat-${i}`, nombre },
        })),
      );
      const analytics = await service.getAnalytics('estudio-1', user);
      expect(analytics.clusters).toEqual([]);
      expect(analytics.sinConsenso).toEqual(['Biblioteca']);
    });

    it.each([
      [0, 'baja'],
      [14, 'baja'],
      [15, 'aceptable'],
      [29, 'aceptable'],
      [30, 'estable'],
    ])('con %i participantes la muestra es %s', async (total, esperado) => {
      const analytics = await analyticsConVotos(total, total);
      expect(analytics.muestra).toBe(esperado);
      expect(analytics.umbrales).toMatchObject({ muestraMinima: 15, muestraEstable: 30 });
    });

    it('consolida categorías que difieren solo en tildes o mayúsculas', async () => {
      const { prisma, service } = createService();
      prisma.researchSession.findUnique.mockResolvedValue({
        id: 'estudio-1',
        nombre: 'Estudio',
        proyectoId: 'proyecto-1',
        evaluadorId: user.id,
        tipo: TipoSesion.CARD_SORTING,
        actor: ActorSesion.EVALUADOR,
        cerrado: false,
        createdAt: new Date('2026-09-13T12:00:00Z'),
        cardsDefinidas: [{ id: 'card-1', etiqueta: 'Biblioteca' }],
      });
      const nombres = ['Navegación', 'navegacion', 'NAVEGACIÓN'];
      prisma.researchSession.findMany.mockResolvedValue(nombres.map((_, i) => ({ id: `p-${i}` })));
      prisma.cardGrouping.findMany.mockResolvedValue(
        nombres.map((nombre, i) => ({
          participanteSesionId: `p-${i}`,
          cardId: 'card-1',
          categoryId: `cat-${i}`,
          card: { id: 'card-1', etiqueta: 'Biblioteca' },
          category: { id: `cat-${i}`, nombre },
        })),
      );
      const analytics = await service.getAnalytics('estudio-1', user);
      expect(analytics.categorias).toEqual(['Navegación']);
      expect(analytics.clusters).toHaveLength(1);
      expect(analytics.clusters[0].acuerdo).toBe(100);
    });
  });
});
