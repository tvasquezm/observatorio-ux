import { validateSync } from 'class-validator';
import { UpdateSalaDto } from '../dto/sala.dto.js';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../../../core/database/prisma.service.js';
import type { AuthenticatedUser } from '../../auth/types/authenticated-user.interface.js';
import { SalasService } from '../salas.service.js';

describe('SalasService', () => {
  let service: SalasService;
  let prisma: {
    $transaction: jest.Mock;
    sala: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
    salaEstudiante: {
      findUnique: jest.Mock;
      deleteMany: jest.Mock;
    };
    proyecto: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
      deleteMany: jest.Mock;
    };
    equipoMiembro: { findMany: jest.Mock };
    revisionAccesoEquipo: { deleteMany: jest.Mock };
    proyectoMiembro: { deleteMany: jest.Mock; createMany: jest.Mock };
    uxArtifact: { deleteMany: jest.Mock; groupBy: jest.Mock };
    evaluacionHeuristicaCompleta: { groupBy: jest.Mock };
    researchSession: { deleteMany: jest.Mock };
    category: { deleteMany: jest.Mock };
    card: { deleteMany: jest.Mock };
    cardGrouping: { deleteMany: jest.Mock };
    cardSortingAnswer: { deleteMany: jest.Mock };
    cardSortingQuestion: { deleteMany: jest.Mock };
  };

  const docente = { id: 'docente-1', rol: 'DOCENTE', actor: 'EVALUADOR' } as AuthenticatedUser;
  const admin = { id: 'admin-1', rol: 'ADMIN', actor: 'EVALUADOR' } as AuthenticatedUser;
  const estudiante = {
    id: 'estudiante-1',
    email: 'Estudiante1@UX.UTEM.CL',
    rol: 'ESTUDIANTE',
    actor: 'EVALUADOR',
  } as AuthenticatedUser;

  beforeEach(async () => {
    prisma = {
      $transaction: jest.fn((ops) => Promise.all(ops)),
      sala: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      salaEstudiante: {
        findUnique: jest.fn(),
        deleteMany: jest.fn(),
      },
      proyecto: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
        deleteMany: jest.fn(),
      },
      equipoMiembro: { findMany: jest.fn().mockResolvedValue([]) },
      revisionAccesoEquipo: { deleteMany: jest.fn() },
      proyectoMiembro: {
        deleteMany: jest.fn(),
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      uxArtifact: { deleteMany: jest.fn(), groupBy: jest.fn().mockResolvedValue([]) },
      evaluacionHeuristicaCompleta: { groupBy: jest.fn().mockResolvedValue([]) },
      researchSession: { deleteMany: jest.fn() },
      category: { deleteMany: jest.fn() },
      card: { deleteMany: jest.fn() },
      cardGrouping: { deleteMany: jest.fn() },
      cardSortingAnswer: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      cardSortingQuestion: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
    };
    const moduleRef = await Test.createTestingModule({
      providers: [SalasService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = moduleRef.get(SalasService);
  });

  it('limita el listado del docente a sus propias salas y selecciona campos seguros', async () => {
    prisma.sala.findMany.mockResolvedValue([]);
    await service.findAll(docente);
    expect(prisma.sala.findMany).toHaveBeenCalledWith({
      where: { deletedAt: null, profesorId: docente.id },
      orderBy: { createdAt: 'desc' },
      include: {
        profesor: { select: { id: true, nombre: true, email: true, rol: true } },
        _count: { select: { revisionesAcceso: { where: { resueltoEn: null } } } },
      },
    });
  });

  it('el docente recibe cuántos accesos esperan su decisión; el estudiante no', async () => {
    prisma.sala.findMany.mockResolvedValue([{ id: 's1', _count: { revisionesAcceso: 2 } }]);
    expect(await service.findAll(docente)).toEqual([{ id: 's1', accesosPendientes: 2 }]);
    prisma.sala.findMany.mockResolvedValue([{ id: 's1' }]);
    expect(await service.findAll(estudiante)).toEqual([{ id: 's1' }]);
  });

  it('permite al administrador listar todas las salas sin exponer passwordHash', async () => {
    prisma.sala.findMany.mockResolvedValue([]);
    await service.findAll(admin);
    const query = prisma.sala.findMany.mock.calls[0][0];
    expect(query.where).toEqual({ deletedAt: null });
    expect(query.include.profesor.select.passwordHash).toBeUndefined();
  });

  it('rechaza un rango cuya fecha de término no sea posterior al inicio', async () => {
    await expect(
      service.create(
        {
          nombre: 'Sala UX',
          periodo: '2026-2',
          fechaInicio: '2026-09-10T12:00:00.000Z',
          fechaFin: '2026-09-10T11:00:00.000Z',
        },
        docente.id,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.sala.create).not.toHaveBeenCalled();
  });

  it('muestra al estudiante solo las salas vigentes donde está registrado por correo', async () => {
    prisma.sala.findMany.mockResolvedValue([]);
    await service.findAll(estudiante);
    expect(prisma.sala.findMany).toHaveBeenCalledWith({
      where: {
        deletedAt: null,
        estudiantes: {
          some: { email: 'estudiante1@ux.utem.cl' },
        },
        OR: [{ fechaFin: null }, { fechaFin: { gte: expect.any(Date) } }],
      },
      orderBy: { createdAt: 'desc' },
      include: {
        profesor: { select: { id: true, nombre: true, email: true, rol: true } },
      },
    });
  });

  it('permite al estudiante entrar a una sala donde está registrado', async () => {
    const sala = {
      id: 'sala-1',
      profesorId: docente.id,
      profesor: { id: docente.id, nombre: 'Docente', email: 'docente@ux.cl', rol: 'DOCENTE' },
    };
    prisma.sala.findUnique.mockResolvedValue(sala);
    prisma.salaEstudiante.findUnique.mockResolvedValue({ id: 'inscripcion-1' });

    await expect(service.findOne('sala-1', estudiante)).resolves.toEqual(sala);
    expect(prisma.salaEstudiante.findUnique).toHaveBeenCalledWith({
      where: {
        salaId_email: {
          salaId: 'sala-1',
          email: 'estudiante1@ux.utem.cl',
        },
      },
      select: { id: true },
    });
  });

  it('impide que el estudiante entre a una sala donde no está registrado', async () => {
    prisma.sala.findUnique.mockResolvedValue({
      id: 'sala-ajena',
      profesorId: docente.id,
      profesor: { id: docente.id },
    });
    prisma.salaEstudiante.findUnique.mockResolvedValue(null);

    await expect(service.findOne('sala-ajena', estudiante)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.findOne('sala-ajena', estudiante)).rejects.toThrow('Pide a tu docente que registre el correo');
  });

  it('permite al docente dueño actualizar las fechas y datos de su sala', async () => {
    prisma.sala.findUnique.mockResolvedValue({
      id: 'sala-1',
      profesorId: docente.id,
      fechaInicio: new Date('2026-09-10T12:00:00.000Z'),
      fechaFin: new Date('2026-12-10T12:00:00.000Z'),
    });
    prisma.sala.update.mockResolvedValue({ id: 'sala-1' });

    await service.update(
      'sala-1',
      {
        nombre: '  Sala de accesibilidad  ',
        periodo: ' 2026-2 ',
        instrucciones: '  Revisión semanal  ',
        fechaInicio: '2026-09-15T12:00:00.000Z',
        fechaFin: '2026-12-15T12:00:00.000Z',
      },
      docente,
    );

    expect(prisma.sala.update).toHaveBeenCalledWith({
      where: { id: 'sala-1' },
      data: {
        nombre: 'Sala de accesibilidad',
        periodo: '2026-2',
        instrucciones: 'Revisión semanal',
        fechaInicio: new Date('2026-09-15T12:00:00.000Z'),
        fechaFin: new Date('2026-12-15T12:00:00.000Z'),
      },
    });
  });

  it('valida el rango actualizado contra la fecha existente', async () => {
    prisma.sala.findUnique.mockResolvedValue({
      id: 'sala-1',
      profesorId: docente.id,
      fechaInicio: new Date('2026-09-10T12:00:00.000Z'),
      fechaFin: new Date('2026-12-10T12:00:00.000Z'),
    });

    await expect(
      service.update(
        'sala-1',
        { fechaFin: '2026-09-09T12:00:00.000Z' },
        docente,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.sala.update).not.toHaveBeenCalled();
  });

  it('impide que otro docente edite una sala ajena', async () => {
    prisma.sala.findUnique.mockResolvedValue({
      id: 'sala-1',
      profesorId: 'otro-docente',
      fechaInicio: null,
      fechaFin: null,
    });

    await expect(
      service.update('sala-1', { nombre: 'Cambio no autorizado' }, docente),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.sala.update).not.toHaveBeenCalled();
  });

  // ---------------------------------------------------------------
  // Fase 2 (PLAN_AJUSTES.md): soft delete (20 días) + hard delete ADMIN
  // ---------------------------------------------------------------

  describe('softDelete', () => {
    it('marca deletedAt en la sala y en cascada en sus proyectos activos', async () => {
      prisma.sala.findUnique.mockResolvedValue({ id: 'sala-1', profesorId: docente.id, deletedAt: null });
      prisma.sala.update.mockResolvedValue({});
      prisma.proyecto.updateMany.mockResolvedValue({ count: 2 });

      const result = await service.softDelete('sala-1', docente);

      expect(prisma.sala.update).toHaveBeenCalledWith({
        where: { id: 'sala-1' },
        data: { deletedAt: expect.any(Date) },
      });
      expect(prisma.proyecto.updateMany).toHaveBeenCalledWith({
        where: { salaId: 'sala-1', deletedAt: null },
        data: { deletedAt: expect.any(Date) },
      });
      expect(result.eliminado).toBe(true);
      expect(result.recuperableHasta).toBeInstanceOf(Date);
    });

    it('impide que un docente que no es dueño elimine la sala', async () => {
      prisma.sala.findUnique.mockResolvedValue({ id: 'sala-1', profesorId: 'otro-docente', deletedAt: null });

      await expect(service.softDelete('sala-1', docente)).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.sala.update).not.toHaveBeenCalled();
    });
  });

  describe('restore', () => {
    it('revierte el soft delete dentro de la ventana de 20 días', async () => {
      const hace5Dias = new Date();
      hace5Dias.setDate(hace5Dias.getDate() - 5);
      prisma.sala.findUnique.mockResolvedValue({ id: 'sala-1', profesorId: docente.id, deletedAt: hace5Dias });
      prisma.sala.update.mockResolvedValue({});
      prisma.proyecto.updateMany.mockResolvedValue({ count: 1 });

      await expect(service.restore('sala-1', docente)).resolves.toEqual({ restaurado: true });
      expect(prisma.sala.update).toHaveBeenCalledWith({
        where: { id: 'sala-1' },
        data: { deletedAt: null },
      });
      expect(prisma.proyecto.updateMany).toHaveBeenCalledWith({
        where: { salaId: 'sala-1', deletedAt: hace5Dias },
        data: { deletedAt: null },
      });
    });

    it('rechaza restaurar si ya pasaron los 20 días de ventana', async () => {
      const hace21Dias = new Date();
      hace21Dias.setDate(hace21Dias.getDate() - 21);
      prisma.sala.findUnique.mockResolvedValue({ id: 'sala-1', profesorId: docente.id, deletedAt: hace21Dias });

      await expect(service.restore('sala-1', docente)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.sala.update).not.toHaveBeenCalled();
    });

    it('rechaza restaurar una sala que no está eliminada', async () => {
      prisma.sala.findUnique.mockResolvedValue({ id: 'sala-1', profesorId: docente.id, deletedAt: null });

      await expect(service.restore('sala-1', docente)).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('hardDelete', () => {
    it('rechaza si el texto de confirmación no es el nombre de la sala', async () => {
      prisma.sala.findUnique.mockResolvedValue({ id: 'sala-1', nombre: 'Sala Demo 2026', profesorId: admin.id, deletedAt: null });

      await expect(
        service.hardDelete('sala-1', { confirm: 'DELETE' }, admin),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.proyecto.findMany).not.toHaveBeenCalled();
      expect(prisma.sala.delete).not.toHaveBeenCalled();
    });

    it('compara el nombre después de normalizar y recortar espacios', async () => {
      prisma.sala.findUnique.mockResolvedValue({ id: 'sala-1', nombre: 'Sala Demo 2026', profesorId: admin.id, deletedAt: null });
      prisma.proyecto.findMany.mockResolvedValue([]);
      prisma.sala.delete.mockResolvedValue({});

      const result = await service.hardDelete('sala-1', { confirm: '  Sala Demo 2026  ' }, admin);

      expect(prisma.sala.delete).toHaveBeenCalledWith({ where: { id: 'sala-1' } });
      expect(result).toEqual({ eliminadoDefinitivamente: true, proyectosEliminados: 0 });
    });

    it('rechaza el hard delete si el usuario no es ADMIN ni el dueño, antes de comparar el nombre', async () => {
      // El controller ya restringe @Roles('ADMIN'), pero el service también
      // exige dueño/ADMIN vía assertOwnerOrAdmin como segunda barrera.
      prisma.sala.findUnique.mockResolvedValue({ id: 'sala-1', nombre: 'Sala Demo 2026', profesorId: 'otro-docente', deletedAt: null });

      await expect(
        service.hardDelete('sala-1', { confirm: 'nombre equivocado' }, docente),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.sala.delete).not.toHaveBeenCalled();
    });

    it('borra en cascada real: cards, sesiones, artefactos, whitelist, miembros, proyectos y la sala', async () => {
      prisma.sala.findUnique.mockResolvedValue({ id: 'sala-1', nombre: 'Sala Demo 2026', profesorId: admin.id, deletedAt: null });
      prisma.proyecto.findMany.mockResolvedValue([{ id: 'proyecto-1' }, { id: 'proyecto-2' }]);
      prisma.cardGrouping.deleteMany.mockResolvedValue({ count: 0 });
      prisma.card.deleteMany.mockResolvedValue({ count: 0 });
      prisma.category.deleteMany.mockResolvedValue({ count: 0 });
      prisma.researchSession.deleteMany.mockResolvedValue({ count: 0 });
      prisma.uxArtifact.deleteMany.mockResolvedValue({ count: 0 });
      prisma.proyectoMiembro.deleteMany.mockResolvedValue({ count: 0 });
      prisma.proyecto.deleteMany.mockResolvedValue({ count: 2 });
      prisma.salaEstudiante.deleteMany.mockResolvedValue({ count: 0 });
      prisma.sala.delete.mockResolvedValue({});

      const result = await service.hardDelete('sala-1', { confirm: 'Sala Demo 2026' }, admin);

      expect(prisma.cardSortingAnswer.deleteMany).toHaveBeenCalledWith({
        where: { participanteSesion: { proyectoId: { in: ['proyecto-1', 'proyecto-2'] } } },
      });
      expect(prisma.cardSortingQuestion.deleteMany).toHaveBeenCalledWith({
        where: { session: { proyectoId: { in: ['proyecto-1', 'proyecto-2'] } } },
      });
      expect(prisma.cardSortingAnswer.deleteMany.mock.invocationCallOrder[0])
        .toBeLessThan(prisma.cardSortingQuestion.deleteMany.mock.invocationCallOrder[0]);
      expect(prisma.cardSortingQuestion.deleteMany.mock.invocationCallOrder[0])
        .toBeLessThan(prisma.researchSession.deleteMany.mock.invocationCallOrder[0]);
      expect(prisma.proyecto.deleteMany).toHaveBeenCalledWith({
        where: { id: { in: ['proyecto-1', 'proyecto-2'] } },
      });
      expect(prisma.sala.delete).toHaveBeenCalledWith({ where: { id: 'sala-1' } });
      expect(result).toEqual({ eliminadoDefinitivamente: true, proyectosEliminados: 2 });
    });
  });

  describe('sincronización de equipos del docente con proyectos', () => {
    const sala = { id: 'sala-1', profesorId: docente.id, deletedAt: null };
    const filtroEquipos = {
      where: {
        equipo: { salaId: 'sala-1', creadoPor: { rol: { in: ['DOCENTE', 'ADMIN'] } } },
      },
      select: { usuarioId: true },
    };

    beforeEach(() => {
      prisma.sala.findUnique.mockResolvedValue(sala);
    });

    it('createProyectoEnSala agrega a los miembros de equipos del docente sin duplicar', async () => {
      prisma.proyecto.create.mockResolvedValue({ id: 'p-1' });
      prisma.equipoMiembro.findMany.mockResolvedValue([
        { usuarioId: 'u-1' },
        { usuarioId: 'u-2' },
        { usuarioId: 'u-1' },
      ]);

      const result = await service.createProyectoEnSala('sala-1', { nombre: 'P' } as any, admin);

      expect(result).toEqual({ id: 'p-1' });
      expect(prisma.equipoMiembro.findMany).toHaveBeenCalledWith(filtroEquipos);
      expect(prisma.proyectoMiembro.createMany).toHaveBeenCalledWith({
        data: [
          { proyectoId: 'p-1', usuarioId: 'u-1' },
          { proyectoId: 'p-1', usuarioId: 'u-2' },
        ],
        skipDuplicates: true,
      });
    });

    it('el docente dueño sí crea proyectos en su sala', async () => {
      prisma.sala.findUnique.mockResolvedValue({ id: 'sala-1', profesorId: docente.id, deletedAt: null });
      prisma.proyecto.create.mockResolvedValue({ id: 'p-1' });
      prisma.equipoMiembro.findMany.mockResolvedValue([]);
      await service.createProyectoEnSala('sala-1', { nombre: 'P' } as any, docente);
      expect(prisma.proyecto.create).toHaveBeenCalled();
    });

    it('createProyectoEnSala sin equipos del docente no crea membresías', async () => {
      prisma.proyecto.create.mockResolvedValue({ id: 'p-1' });
      prisma.equipoMiembro.findMany.mockResolvedValue([]);

      await service.createProyectoEnSala('sala-1', { nombre: 'P' } as any, admin);

      expect(prisma.proyectoMiembro.createMany).not.toHaveBeenCalled();
    });

    it('vincularProyecto agrega a los miembros de equipos del docente al proyecto', async () => {
      prisma.proyecto.findUnique.mockResolvedValue({
        id: 'p-9',
        creadoPorId: docente.id,
        salaId: null,
      });
      prisma.proyecto.update.mockResolvedValue({ id: 'p-9', salaId: 'sala-1' });
      prisma.equipoMiembro.findMany.mockResolvedValue([{ usuarioId: 'u-3' }]);

      const result = await service.vincularProyecto('sala-1', 'p-9', docente);

      expect(result).toEqual({ id: 'p-9', salaId: 'sala-1' });
      expect(prisma.equipoMiembro.findMany).toHaveBeenCalledWith(filtroEquipos);
      expect(prisma.proyectoMiembro.createMany).toHaveBeenCalledWith({
        data: [{ proyectoId: 'p-9', usuarioId: 'u-3' }],
        skipDuplicates: true,
      });
    });

    it('vincularProyecto rechazado no sincroniza membresías', async () => {
      prisma.proyecto.findUnique.mockResolvedValue({
        id: 'p-9',
        creadoPorId: 'otro-docente',
        salaId: null,
      });

      await expect(service.vincularProyecto('sala-1', 'p-9', docente)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.proyectoMiembro.createMany).not.toHaveBeenCalled();
    });
  });
  it.each([
    { user: docente, allowed: true },
    { user: admin, allowed: true },
    { user: { ...docente, id: 'otro-docente' }, allowed: false },
    { user: estudiante, allowed: false },
  ])('persistencia del permiso de proyectos para $user.rol ($allowed)', async ({ user, allowed }) => {
    prisma.sala.findUnique.mockResolvedValue({ id: 'sala-1', profesorId: docente.id, deletedAt: null });
    prisma.sala.update.mockResolvedValue({ id: 'sala-1', permiteCreacionProyectos: false });
    const result = service.update('sala-1', { permiteCreacionProyectos: false }, user);
    if (allowed) {
      await expect(result).resolves.toMatchObject({ permiteCreacionProyectos: false });
      expect(prisma.sala.update).toHaveBeenCalledWith({ where: { id: 'sala-1' }, data: { permiteCreacionProyectos: false } });
    } else {
      await expect(result).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.sala.update).not.toHaveBeenCalled();
    }
  });

  it('acepta null para quitar el límite sin relajar la validación de números', async () => {
    expect(validateSync(Object.assign(new UpdateSalaDto(), { limiteIntegrantesEquipo: null }))).toHaveLength(0);
    for (const value of [0, -1, 1.5, NaN]) {
      expect(validateSync(Object.assign(new UpdateSalaDto(), { limiteIntegrantesEquipo: value }))).not.toHaveLength(0);
    }
    prisma.sala.findUnique.mockResolvedValue({ id: 'sala-1', profesorId: docente.id, deletedAt: null });
    prisma.sala.update.mockResolvedValue({ limiteIntegrantesEquipo: null });
    await service.update('sala-1', { limiteIntegrantesEquipo: null }, docente);
    expect(prisma.sala.update).toHaveBeenCalledWith({ where: { id: 'sala-1' }, data: { limiteIntegrantesEquipo: null } });
  });

  it('el docente dueño elige las técnicas que se analizan en la sala, con al menos una y solo las conocidas', async () => {
    const dto = (tecnicasAnalizadas: unknown) => Object.assign(new UpdateSalaDto(), { tecnicasAnalizadas });
    expect(validateSync(dto(['personas', 'card-sorting']))).toHaveLength(0);
    for (const invalido of [[], ['otra'], ['personas', 'personas']]) expect(validateSync(dto(invalido))).not.toHaveLength(0);
    prisma.sala.findUnique.mockResolvedValue({ id: 'sala-1', profesorId: docente.id, deletedAt: null });
    prisma.sala.update.mockResolvedValue({});
    await service.update('sala-1', { tecnicasAnalizadas: ['personas', 'card-sorting'] }, docente);
    expect(prisma.sala.update).toHaveBeenCalledWith({ where: { id: 'sala-1' }, data: { tecnicasAnalizadas: ['personas', 'card-sorting'] } });
    await expect(service.update('sala-1', { tecnicasAnalizadas: ['personas'] }, { id: 'otro', rol: 'DOCENTE' } as typeof docente)).rejects.toThrow();
  });

  it('lista los proyectos de la sala con integrantes y última actividad, sin una consulta por proyecto', async () => {
    prisma.sala.findUnique.mockResolvedValue({ id: 'sala-1', profesorId: docente.id, deletedAt: null });
    prisma.proyecto.findMany.mockResolvedValue([
      { id: 'p1', nombre: 'Portal', creadoPorId: 'otro', miembros: [{ id: 'm1' }], _count: { sesiones: 1, artefactos: 4, miembros: 3 } },
      { id: 'p2', nombre: 'Biblioteca', creadoPorId: docente.id, miembros: [], _count: { sesiones: 0, artefactos: 0, miembros: 1 } },
      { id: 'p3', nombre: 'Becas', creadoPorId: 'otro', miembros: [], _count: { sesiones: 0, artefactos: 2, miembros: 2 } },
    ]);
    prisma.uxArtifact.groupBy.mockResolvedValue([
      { proyectoId: 'p1', _max: { createdAt: new Date('2026-11-10T10:00:00Z') } },
      { proyectoId: 'p3', _max: { createdAt: new Date('2026-11-01T10:00:00Z') } },
    ]);
    prisma.evaluacionHeuristicaCompleta.groupBy.mockResolvedValue([
      { proyectoId: 'p1', _max: { updatedAt: new Date('2026-11-12T10:00:00Z') } },
      { proyectoId: 'p3', _max: { updatedAt: new Date('2026-10-01T10:00:00Z') } },
    ]);
    const lista = await service.listProyectos('sala-1', docente);
    expect(prisma.proyecto.findMany.mock.calls[0][0].include._count.select).toEqual({ sesiones: true, artefactos: true, miembros: true });
    expect(lista.map((p: { id: string; ultimaActividad: Date | null }) => [p.id, p.ultimaActividad?.toISOString() ?? null])).toEqual([
      ['p1', '2026-11-12T10:00:00.000Z'], ['p2', null], ['p3', '2026-11-01T10:00:00.000Z'],
    ]);
    expect(lista.map((p: { id: string; esMiembro: boolean }) => [p.id, p.esMiembro])).toEqual([['p1', true], ['p2', true], ['p3', false]]);
    expect(lista[0]).not.toHaveProperty('miembros');
    expect(prisma.uxArtifact.groupBy).toHaveBeenCalledTimes(1);
    expect(prisma.evaluacionHeuristicaCompleta.groupBy).toHaveBeenCalledTimes(1);
  });

  it('un estudiante solo ve los proyectos propios; el docente dueño ve todos', async () => {
    prisma.sala.findUnique.mockResolvedValue({ id: 'sala-1', profesorId: docente.id, deletedAt: null });
    prisma.salaEstudiante.findUnique.mockResolvedValue({ id: 'se-1' });
    prisma.proyecto.findMany.mockResolvedValue([]);
    const alumno = { id: 'est-1', rol: 'ESTUDIANTE', email: 'e@ux.cl' } as typeof docente;
    await service.listProyectos('sala-1', alumno);
    expect(prisma.proyecto.findMany.mock.calls[0][0].where).toEqual({ salaId: 'sala-1', deletedAt: null, OR: [{ creadoPorId: 'est-1' }, { miembros: { some: { usuarioId: 'est-1' } } }] });
    await service.listProyectos('sala-1', docente);
    expect(prisma.proyecto.findMany.mock.calls[1][0].where).toEqual({ salaId: 'sala-1', deletedAt: null });
  });

  it('una sala sin proyectos devuelve una lista vacía sin consultar actividad', async () => {
    prisma.sala.findUnique.mockResolvedValue({ id: 'sala-1', profesorId: docente.id, deletedAt: null });
    prisma.proyecto.findMany.mockResolvedValue([]);
    expect(await service.listProyectos('sala-1', docente)).toEqual([]);
    expect(prisma.uxArtifact.groupBy).not.toHaveBeenCalled();
  });
});
