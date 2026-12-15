import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { jest as jestEsm } from '@jest/globals';
import { TipoArtefacto } from '../../../generated/prisma/client.js';
import { ZodError } from 'zod';
import type { ArtifactsService } from '../artifacts.service.js';
import { PrismaService } from '../../../core/database/prisma.service.js';
import { ProjectAccessService } from '../../../core/access/project-access.service.js';

// Los schemas de Zod viven en un paquete compartido y validan la forma real
// de cada tipo de artefacto. Aquí se mockean para probar la LÓGICA del
// service (acceso, versionado, bloqueo) sin acoplarse a las reglas de
// negocio de cada schema, que deberían tener sus propios tests.
// ESM: `jest.mock` no afecta imports ESM; se usa unstable_mockModule y el
// service se importa después, de forma dinámica.
jestEsm.unstable_mockModule('@observatorio-ux/shared-types', () => ({
  PersonaSchema: { parse: jest.fn() },
  JourneyMapSchema: { parse: jest.fn() },
  MomentosCriticosSchema: { parse: jest.fn() },
}));

const { PersonaSchema, JourneyMapSchema, MomentosCriticosSchema } = await import('@observatorio-ux/shared-types');
const { ArtifactsService: ArtifactsServiceImpl } = await import('../artifacts.service.js');
const { cambiosDeArtefactos } = await import('../artifacts-eventos.js');

describe('ArtifactsService', () => {
  let service: ArtifactsService;
  let prisma: {
    proyecto: { findUnique: jest.Mock };
    proyectoMiembro: { findUnique: jest.Mock };
    usuario: { findUnique: jest.Mock; findMany: jest.Mock };
    uxArtifact: {
      create: jest.Mock;
      findMany: jest.Mock;
      findUnique: jest.Mock;
      findUniqueOrThrow: jest.Mock;
      findFirst: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
    };
  };

  const adminUser: any = { id: 'user-admin', rol: 'ADMIN' };
  const ownerUser: any = { id: 'user-owner', rol: 'DOCENTE' };
  const otherUser: any = { id: 'user-other', rol: 'DOCENTE' };

  beforeEach(async () => {
    prisma = {
      proyecto: { findUnique: jest.fn() },
      proyectoMiembro: { findUnique: jest.fn() },
      usuario: { findUnique: jest.fn(), findMany: jest.fn() },
      uxArtifact: {
        create: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ArtifactsServiceImpl,
        ProjectAccessService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get(ArtifactsServiceImpl);
    jest.clearAllMocks();
  });

  describe('create', () => {
    it('crea un artefacto PERSONA cuando el contenido es válido y el usuario tiene acceso', async () => {
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      (PersonaSchema.parse as jest.Mock).mockReturnValue(undefined);
      prisma.uxArtifact.create.mockResolvedValue({ id: 'art-1' });

      const dto = { tipo: TipoArtefacto.PERSONA, contenido: { nombre: 'Ana' } };
      const result = await service.create('proy-1', dto as any, ownerUser);

      expect(PersonaSchema.parse).toHaveBeenCalledWith(dto.contenido);
      expect(prisma.uxArtifact.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            proyectoId: 'proy-1',
            tipo: TipoArtefacto.PERSONA,
            version: 1,
            autorId: ownerUser.id,
          }),
        }),
      );
      expect(result).toEqual({ id: 'art-1' });
    });

    it('genera un artefactoLogicoId automático si no se envía', async () => {
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      (PersonaSchema.parse as jest.Mock).mockReturnValue(undefined);
      prisma.uxArtifact.create.mockResolvedValue({ id: 'art-1' });

      await service.create(
        'proy-1',
        { tipo: TipoArtefacto.PERSONA, contenido: {} } as any,
        ownerUser,
      );

      const callArg = prisma.uxArtifact.create.mock.calls[0][0];
      expect(typeof callArg.data.artefactoLogicoId).toBe('string');
      expect(callArg.data.artefactoLogicoId.length).toBeGreaterThan(0);
    });

    it('lanza BadRequestException si el contenido de JOURNEY_MAP no cumple el schema', async () => {
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      (JourneyMapSchema.parse as jest.Mock).mockImplementation(() => {
        throw new ZodError([{ path: ['etapas'], message: 'Requerido' } as any]);
      });

      await expect(
        service.create(
          'proy-1',
          { tipo: TipoArtefacto.JOURNEY_MAP, contenido: {} } as any,
          ownerUser,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('lanza BadRequestException si el contenido de MOMENTOS_CRITICOS no cumple el schema', async () => {
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      (MomentosCriticosSchema.parse as jest.Mock).mockImplementation(() => {
        throw new ZodError([{ path: ['momento'], message: 'Requerido' } as any]);
      });

      await expect(
        service.create(
          'proy-1',
          { tipo: TipoArtefacto.MOMENTOS_CRITICOS, contenido: {} } as any,
          ownerUser,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('lanza NotFoundException si el proyecto no existe', async () => {
      prisma.proyecto.findUnique.mockResolvedValue(null);

      await expect(
        service.create(
          'proy-inexistente',
          { tipo: TipoArtefacto.PERSONA, contenido: {} } as any,
          ownerUser,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('lanza ForbiddenException si el usuario no es dueño ni ADMIN', async () => {
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });

      await expect(
        service.create(
          'proy-1',
          { tipo: TipoArtefacto.PERSONA, contenido: {} } as any,
          otherUser,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('lanza ForbiddenException si un ADMIN intenta crear sin ser dueño del proyecto (regla: ESTUDIANTE o dueño editan)', async () => {
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });

      await expect(
        service.create(
          'proy-1',
          { tipo: TipoArtefacto.PERSONA, contenido: {} } as any,
          adminUser,
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.uxArtifact.create).not.toHaveBeenCalled();
    });

    it('permite crear al DOCENTE dueño del proyecto (acceso de demostración sobre su propio proyecto)', async () => {
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      (PersonaSchema.parse as jest.Mock).mockReturnValue(undefined);
      prisma.uxArtifact.create.mockResolvedValue({ id: 'art-2' });

      const result = await service.create(
        'proy-1',
        { tipo: TipoArtefacto.PERSONA, contenido: {} } as any,
        ownerUser,
      );

      expect(result).toEqual({ id: 'art-2' });
    });
  });

  describe('findAll', () => {
    it('filtra por tipo cuando se especifica', async () => {
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      prisma.uxArtifact.findMany.mockResolvedValue([{ id: 'a1' }]);

      const result = await service.findAll('proy-1', TipoArtefacto.PERSONA, ownerUser);

      expect(prisma.uxArtifact.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ proyectoId: 'proy-1', tipo: TipoArtefacto.PERSONA }),
        }),
      );
      expect(result).toEqual([{ id: 'a1', bloqueadoPor: null }]);
    });

    it('indica quién tiene un bloqueo vigente y omite los vencidos', async () => {
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      const futuro = new Date(Date.now() + 60_000);
      const pasado = new Date(Date.now() - 60_000);
      prisma.uxArtifact.findMany.mockResolvedValue([
        { id: 'a1', lockedById: 'u2', lockedUntil: futuro },
        { id: 'a2', lockedById: 'u3', lockedUntil: pasado },
        { id: 'a3', lockedById: null, lockedUntil: null },
      ]);
      prisma.usuario.findMany.mockResolvedValue([{ id: 'u2', nombre: 'Ana Pérez' }]);

      const result = await service.findAll('proy-1', undefined, ownerUser);

      expect(prisma.usuario.findMany).toHaveBeenCalledWith({
        where: { id: { in: ['u2'] } },
        select: { id: true, nombre: true },
      });
      expect(result.map((a) => a.bloqueadoPor)).toEqual([{ id: 'u2', nombre: 'Ana Pérez' }, null, null]);
    });

    it('no filtra por tipo cuando no se especifica', async () => {
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      prisma.uxArtifact.findMany.mockResolvedValue([]);

      await service.findAll('proy-1', undefined, ownerUser);

      expect(prisma.uxArtifact.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ proyectoId: 'proy-1' }) }),
      );
    });

    it('incluye solo el id y el nombre del autor de cada versión', async () => {
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      prisma.uxArtifact.findMany.mockResolvedValue([]);

      await service.findAll('proy-1', undefined, ownerUser);

      expect(prisma.uxArtifact.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ include: { autor: { select: { id: true, nombre: true } } } }),
      );
    });

    it('RECHAZA a un usuario sin acceso al proyecto y no consulta los artefactos', async () => {
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      prisma.proyectoMiembro.findUnique.mockResolvedValue(null);

      await expect(service.findAll('proy-1', undefined, otherUser)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.uxArtifact.findMany).not.toHaveBeenCalled();
    });
  });

  describe('findOne', () => {
    it('lanza NotFoundException si el artefacto no existe', async () => {
      prisma.uxArtifact.findUnique.mockResolvedValue(null);

      await expect(service.findOne('art-x', ownerUser)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('valida acceso al proyecto del artefacto encontrado', async () => {
      prisma.uxArtifact.findUnique.mockResolvedValue({
        id: 'art-1',
        proyectoId: 'proy-1',
      });
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });

      const result = await service.findOne('art-1', ownerUser);
      expect(result).toEqual({ id: 'art-1', proyectoId: 'proy-1' });
      expect(prisma.uxArtifact.findUnique).toHaveBeenCalledWith({
        where: { id: 'art-1', deletedAt: null },
      });
    });
  });

  describe('createVersion', () => {
    it('RECHAZA modificar un JOURNEY_MAP', async () => {
      prisma.uxArtifact.findUnique.mockResolvedValue({
        id: 'art-1',
        proyectoId: 'proy-1',
        tipo: TipoArtefacto.JOURNEY_MAP,
        artefactoLogicoId: 'logico-1',
        version: 1,
        lockedById: null,
        lockedUntil: null,
        deletedAt: null,
      });
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });

      await expect(
        service.createVersion(
          'art-1',
          {
            contenido: {},
          } as any,
          ownerUser,
        ),
      ).rejects.toThrow(
        new ForbiddenException(
          'Los Journey Maps son registros de evidencia y no pueden modificarse.',
        ),
      );

      expect(prisma.uxArtifact.create).not.toHaveBeenCalled();
    });

    const baseArtifact = {
      id: 'art-1',
      proyectoId: 'proy-1',
      tipo: TipoArtefacto.PERSONA,
      artefactoLogicoId: 'logico-1',
      version: 2,
      lockedById: null as string | null,
      lockedUntil: null as Date | null,
    };

    it('crea la siguiente versión heredando el tipo del artefacto existente', async () => {
      prisma.uxArtifact.findUnique.mockResolvedValue(baseArtifact);
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      (PersonaSchema.parse as jest.Mock).mockReturnValue(undefined);
      prisma.uxArtifact.findFirst.mockResolvedValue({ version: 3 });
      prisma.uxArtifact.create.mockResolvedValue({ id: 'art-1', version: 4 });

      const result = await service.createVersion(
        'art-1',
        { contenido: { nombre: 'Ana v2' } },
        ownerUser,
      );

      expect(prisma.uxArtifact.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            version: 4,
            tipo: TipoArtefacto.PERSONA,
            artefactoLogicoId: 'logico-1',
          }),
        }),
      );
      expect(result).toEqual({ id: 'art-1', version: 4 });
    });

    it('lanza ConflictException si está bloqueado por otro usuario y el bloqueo sigue vigente', async () => {
      prisma.uxArtifact.findUnique.mockResolvedValue({
        ...baseArtifact,
        lockedById: otherUser.id,
        lockedUntil: new Date(Date.now() + 60_000),
      });
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });

      await expect(
        service.createVersion('art-1', { contenido: {} }, ownerUser),
      ).rejects.toThrow(ConflictException);
    });

    it('permite crear versión si el bloqueo de otro usuario ya expiró', async () => {
      prisma.uxArtifact.findUnique.mockResolvedValue({
        ...baseArtifact,
        lockedById: otherUser.id,
        lockedUntil: new Date(Date.now() - 60_000),
      });
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      (PersonaSchema.parse as jest.Mock).mockReturnValue(undefined);
      prisma.uxArtifact.findFirst.mockResolvedValue(null);
      prisma.uxArtifact.create.mockResolvedValue({ id: 'art-1', version: 3 });

      const result = await service.createVersion('art-1', { contenido: {} }, ownerUser);

      expect(result).toEqual({ id: 'art-1', version: 3 });
    });

    it('permite crear versión si el propio usuario tiene el bloqueo', async () => {
      prisma.uxArtifact.findUnique.mockResolvedValue({
        ...baseArtifact,
        lockedById: ownerUser.id,
        lockedUntil: new Date(Date.now() + 60_000),
      });
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      (PersonaSchema.parse as jest.Mock).mockReturnValue(undefined);
      prisma.uxArtifact.findFirst.mockResolvedValue(null);
      prisma.uxArtifact.create.mockResolvedValue({ id: 'art-1', version: 3 });

      const result = await service.createVersion('art-1', { contenido: {} }, ownerUser);

      expect(result).toEqual({ id: 'art-1', version: 3 });
    });

    it('rechaza guardar sobre una versión desactualizada', async () => {
      prisma.uxArtifact.findUnique.mockResolvedValue(baseArtifact);
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      prisma.uxArtifact.findFirst.mockResolvedValue({ ...baseArtifact, version: 4 });

      await expect(
        service.createVersion(
          'art-1',
          { contenido: {}, expectedVersion: 2 },
          ownerUser,
        ),
      ).rejects.toThrow(ConflictException);
      expect(prisma.uxArtifact.create).not.toHaveBeenCalled();
    });
  });

  // Cierra B4/B9/B14: antes de estos tests, lockedById/lockedUntil se leían
  // en createVersion pero nada los escribía, así que el lock nunca se
  // activaba de verdad. acquireLock/releaseLock son el lado que faltaba.
  describe('softDelete', () => {
    const baseArtifact = {
      id: 'art-1',
      proyectoId: 'proy-1',
      tipo: TipoArtefacto.PERSONA,
      artefactoLogicoId: 'logico-1',
      version: 2,
      lockedById: null as string | null,
      lockedUntil: null as Date | null,
      deletedAt: null as Date | null,
    };

    it('marca deletedAt en todas las versiones del artefacto lógico', async () => {
      prisma.uxArtifact.findUnique.mockResolvedValue(baseArtifact);
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      prisma.uxArtifact.updateMany.mockResolvedValue({ count: 3 });

      await service.softDelete('art-1', ownerUser);

      expect(prisma.uxArtifact.updateMany).toHaveBeenCalledWith({
        where: { artefactoLogicoId: 'logico-1' },
        data: {
          deletedAt: expect.any(Date),
          lockedById: null,
          lockedUntil: null,
        },
      });
    });

    it('lanza NotFoundException si el artefacto no existe', async () => {
      prisma.uxArtifact.findUnique.mockResolvedValue(null);

      await expect(service.softDelete('art-1', ownerUser)).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.uxArtifact.updateMany).not.toHaveBeenCalled();
    });

    it('lanza ForbiddenException si el usuario no tiene acceso al proyecto', async () => {
      prisma.uxArtifact.findUnique.mockResolvedValue(baseArtifact);
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });

      await expect(service.softDelete('art-1', otherUser)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.uxArtifact.updateMany).not.toHaveBeenCalled();
    });

    it('RECHAZA eliminar un JOURNEY_MAP', async () => {
      prisma.uxArtifact.findUnique.mockResolvedValue({
        ...baseArtifact,
        tipo: TipoArtefacto.JOURNEY_MAP,
      });
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });

      await expect(service.softDelete('art-1', ownerUser)).rejects.toThrow(
        new ForbiddenException(
          'Los Journey Maps son registros de evidencia y no pueden eliminarse.',
        ),
      );

      expect(prisma.uxArtifact.updateMany).not.toHaveBeenCalled();
    });

    it('RECHAZA eliminar si está bloqueado por otro usuario y el bloqueo sigue vigente', async () => {
      prisma.uxArtifact.findUnique.mockResolvedValue({
        ...baseArtifact,
        lockedById: otherUser.id,
        lockedUntil: new Date(Date.now() + 60_000),
      });
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });

      await expect(service.softDelete('art-1', ownerUser)).rejects.toThrow(
        ConflictException,
      );
      expect(prisma.uxArtifact.updateMany).not.toHaveBeenCalled();
    });

    it('permite eliminar si el bloqueo de otro usuario ya expiró', async () => {
      const lockedArtifact = {
        ...baseArtifact,
        lockedById: otherUser.id,
        lockedUntil: new Date(Date.now() - 60_000),
      };
      prisma.uxArtifact.findUnique.mockResolvedValue(lockedArtifact);
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      prisma.uxArtifact.updateMany.mockResolvedValue({ count: 1 });

      await service.softDelete('art-1', ownerUser);

      expect(prisma.uxArtifact.updateMany).toHaveBeenCalled();
    });

    it('permite eliminar si el propio usuario tiene el lock', async () => {
      const lockedArtifact = {
        ...baseArtifact,
        lockedById: ownerUser.id,
        lockedUntil: new Date(Date.now() + 60_000),
      };
      prisma.uxArtifact.findUnique.mockResolvedValue(lockedArtifact);
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      prisma.uxArtifact.updateMany.mockResolvedValue({ count: 1 });

      await service.softDelete('art-1', ownerUser);

      expect(prisma.uxArtifact.updateMany).toHaveBeenCalled();
    });

    it('es idempotente: eliminar un artefacto ya eliminado no falla', async () => {
      prisma.uxArtifact.findUnique.mockResolvedValue({
        ...baseArtifact,
        deletedAt: new Date(Date.now() - 3600_000),
      });
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      prisma.uxArtifact.updateMany.mockResolvedValue({ count: 3 });

      await expect(service.softDelete('art-1', ownerUser)).resolves.toBeDefined();
      expect(prisma.uxArtifact.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('acquireLock', () => {
    const baseArtifact = {
      id: 'art-1',
      proyectoId: 'proy-1',
      tipo: TipoArtefacto.PERSONA,
      artefactoLogicoId: 'logico-1',
      version: 2,
      lockedById: null as string | null,
      lockedUntil: null as Date | null,
    };

    it('adquiere el lock cuando el artefacto está libre', async () => {
      prisma.uxArtifact.findUnique.mockResolvedValue(baseArtifact);
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      prisma.uxArtifact.findFirst.mockResolvedValue(null);
      prisma.uxArtifact.updateMany.mockResolvedValue({ count: 1 });
      prisma.uxArtifact.findUniqueOrThrow.mockResolvedValue({
        ...baseArtifact,
        lockedById: ownerUser.id,
      });

      const result = await service.acquireLock('art-1', ownerUser);

      expect(prisma.uxArtifact.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ id: 'art-1' }),
          data: expect.objectContaining({ lockedById: ownerUser.id }),
        }),
      );
      const callArg = prisma.uxArtifact.updateMany.mock.calls[0][0];
      expect(callArg.data.lockedUntil).toBeInstanceOf(Date);
      expect(callArg.data.lockedUntil.getTime()).toBeGreaterThan(Date.now());
      expect(result.lockedById).toBe(ownerUser.id);
    });

    it('RECHAZA adquirir el lock si otro usuario ya lo tiene vigente', async () => {
      prisma.uxArtifact.findUnique.mockResolvedValue(baseArtifact);
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      prisma.uxArtifact.findFirst.mockResolvedValue({
        ...baseArtifact,
        lockedById: otherUser.id,
        lockedUntil: new Date(Date.now() + 60_000),
      });

      await expect(service.acquireLock('art-1', ownerUser)).rejects.toThrow(
        ConflictException,
      );
      expect(prisma.uxArtifact.updateMany).not.toHaveBeenCalled();
    });

    it('el 409 por lock ajeno vigente incluye el nombre de quien edita', async () => {
      prisma.uxArtifact.findUnique.mockResolvedValue(baseArtifact);
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      prisma.uxArtifact.findFirst.mockResolvedValue({
        ...baseArtifact,
        lockedById: otherUser.id,
        lockedUntil: new Date(Date.now() + 60_000),
      });
      prisma.usuario.findUnique.mockResolvedValue({ nombre: 'Ana Pérez' });

      await expect(service.acquireLock('art-1', ownerUser)).rejects.toThrow(
        'Editando: Ana Pérez',
      );
      expect(prisma.usuario.findUnique).toHaveBeenCalledWith({
        where: { id: otherUser.id },
        select: { nombre: true },
      });
    });

    it('el 409 de la carrera de updateMany también incluye el nombre', async () => {
      prisma.uxArtifact.findUnique
        .mockResolvedValueOnce(baseArtifact)
        .mockResolvedValueOnce({ lockedById: otherUser.id });
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      prisma.uxArtifact.findFirst.mockResolvedValue(baseArtifact);
      prisma.uxArtifact.updateMany.mockResolvedValue({ count: 0 });
      prisma.usuario.findUnique.mockResolvedValue({ nombre: 'Luis Soto' });

      await expect(service.acquireLock('art-1', ownerUser)).rejects.toThrow(
        'Editando: Luis Soto',
      );
    });

    it('sin lock ajeno vigente no consulta el nombre de ningún usuario', async () => {
      prisma.uxArtifact.findUnique.mockResolvedValue(baseArtifact);
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      prisma.uxArtifact.findFirst.mockResolvedValue({
        ...baseArtifact,
        lockedById: otherUser.id,
        lockedUntil: new Date(Date.now() - 60_000),
      });
      prisma.uxArtifact.updateMany.mockResolvedValue({ count: 1 });
      prisma.uxArtifact.findUniqueOrThrow.mockResolvedValue(baseArtifact);

      await service.acquireLock('art-1', ownerUser);

      expect(prisma.usuario.findUnique).not.toHaveBeenCalled();
    });

    it('PERMITE adquirir el lock si el de otro usuario ya expiró', async () => {
      prisma.uxArtifact.findUnique.mockResolvedValue(baseArtifact);
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      prisma.uxArtifact.findFirst.mockResolvedValue({
        ...baseArtifact,
        lockedById: otherUser.id,
        lockedUntil: new Date(Date.now() - 60_000),
      });
      prisma.uxArtifact.updateMany.mockResolvedValue({ count: 1 });
      prisma.uxArtifact.findUniqueOrThrow.mockResolvedValue({
        ...baseArtifact,
        lockedById: ownerUser.id,
      });

      const result = await service.acquireLock('art-1', ownerUser);
      expect(result.lockedById).toBe(ownerUser.id);
    });

    it('renueva el TTL si el propio usuario ya tenía el lock', async () => {
      prisma.uxArtifact.findUnique.mockResolvedValue(baseArtifact);
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      prisma.uxArtifact.findFirst.mockResolvedValue({
        ...baseArtifact,
        lockedById: ownerUser.id,
        lockedUntil: new Date(Date.now() + 5_000),
      });
      prisma.uxArtifact.updateMany.mockResolvedValue({ count: 1 });
      prisma.uxArtifact.findUniqueOrThrow.mockResolvedValue({
        ...baseArtifact,
        lockedById: ownerUser.id,
      });

      await service.acquireLock('art-1', ownerUser);
      expect(prisma.uxArtifact.updateMany).toHaveBeenCalled();
    });

    it('respeta un ttlSegundos custom dentro del tope máximo', async () => {
      prisma.uxArtifact.findUnique.mockResolvedValue(baseArtifact);
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      prisma.uxArtifact.findFirst.mockResolvedValue(null);
      prisma.uxArtifact.updateMany.mockResolvedValue({ count: 1 });
      prisma.uxArtifact.findUniqueOrThrow.mockResolvedValue(baseArtifact);

      await service.acquireLock('art-1', ownerUser, 10);

      const callArg = prisma.uxArtifact.updateMany.mock.calls[0][0];
      const deltaMs = callArg.data.lockedUntil.getTime() - Date.now();
      expect(deltaMs).toBeGreaterThan(5_000);
      expect(deltaMs).toBeLessThanOrEqual(10_000);
    });

    it('un usuario sin acceso al proyecto no puede adquirir el lock', async () => {
      prisma.uxArtifact.findUnique.mockResolvedValue(baseArtifact);
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });

      await expect(service.acquireLock('art-1', otherUser)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('avisos a quienes miran el proyecto', () => {
    const base = { id: 'art-1', proyectoId: 'proy-1', tipo: TipoArtefacto.PERSONA, artefactoLogicoId: 'logico-1', version: 2, lockedById: null as string | null, lockedUntil: null as Date | null };
    const escuchar = () => {
      const avisos: Array<{ tipo: string; usuarioId: string }> = [];
      const suscripcion = cambiosDeArtefactos.subscribe(c => avisos.push({ tipo: c.tipo, usuarioId: c.usuarioId }));
      return { avisos, cerrar: () => suscripcion.unsubscribe() };
    };
    const prepararLock = (artefacto: typeof base) => {
      prisma.uxArtifact.findUnique.mockResolvedValue(artefacto);
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      prisma.uxArtifact.findFirst.mockResolvedValue(artefacto);
      prisma.uxArtifact.updateMany.mockResolvedValue({ count: 1 });
      prisma.uxArtifact.findUniqueOrThrow.mockResolvedValue({ ...artefacto, lockedById: ownerUser.id });
      prisma.uxArtifact.update.mockResolvedValue({ ...artefacto, lockedById: null });
    };

    it('avisa al empezar y al dejar de editar, pero no al renovar el propio bloqueo', async () => {
      const { avisos, cerrar } = escuchar();
      try {
        prepararLock(base);
        await service.acquireLock('art-1', ownerUser);
        expect(avisos).toEqual([{ tipo: 'bloqueo', usuarioId: ownerUser.id }]);
        const propio = { ...base, lockedById: ownerUser.id, lockedUntil: new Date(Date.now() + 60_000) };
        prepararLock(propio);
        await service.acquireLock('art-1', ownerUser);
        expect(avisos).toHaveLength(1);
        await service.releaseLock('art-1', ownerUser);
        expect(avisos.map(a => a.tipo)).toEqual(['bloqueo', 'bloqueo']);
      } finally { cerrar(); }
    });

    it('avisa cuando se guarda una versión nueva y cuando se elimina el artefacto', async () => {
      const { avisos, cerrar } = escuchar();
      try {
        prisma.uxArtifact.findUnique.mockResolvedValue(base);
        prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
        prisma.uxArtifact.findFirst.mockResolvedValue(base);
        prisma.uxArtifact.create.mockResolvedValue({ ...base, version: 3 });
        await service.createVersion('art-1', { contenido: {} } as never, ownerUser);
        prisma.uxArtifact.updateMany.mockResolvedValue({ count: 3 });
        await service.softDelete('art-1', ownerUser);
        expect(avisos.map(a => a.tipo)).toEqual(['version', 'eliminado']);
      } finally { cerrar(); }
    });
  });

  describe('releaseLock', () => {
    const lockedArtifact = {
      id: 'art-1',
      proyectoId: 'proy-1',
      tipo: TipoArtefacto.PERSONA,
      artefactoLogicoId: 'logico-1',
      version: 2,
      lockedById: 'user-owner',
      lockedUntil: new Date(Date.now() + 60_000),
    };

    it('el dueño del lock puede liberarlo', async () => {
      prisma.uxArtifact.findUnique.mockResolvedValue(lockedArtifact);
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      prisma.uxArtifact.findFirst.mockResolvedValue(lockedArtifact);
      prisma.uxArtifact.update.mockResolvedValue({
        ...lockedArtifact,
        lockedById: null,
        lockedUntil: null,
      });

      const result = await service.releaseLock('art-1', ownerUser);

      expect(prisma.uxArtifact.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'art-1' },
          data: { lockedById: null, lockedUntil: null },
        }),
      );
      expect(result.lockedById).toBeNull();
    });

    it('RECHAZA liberar el lock de otro usuario si sigue vigente', async () => {
      prisma.uxArtifact.findUnique.mockResolvedValue(lockedArtifact);
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      prisma.uxArtifact.findFirst.mockResolvedValue(lockedArtifact);

      await expect(service.releaseLock('art-1', otherUser)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.uxArtifact.update).not.toHaveBeenCalled();
    });

    it('lanza ForbiddenException si un ADMIN (no dueño) intenta liberar el lock de otro usuario', async () => {
      prisma.uxArtifact.findUnique.mockResolvedValue(lockedArtifact);
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      prisma.uxArtifact.findFirst.mockResolvedValue(lockedArtifact);

      await expect(service.releaseLock('art-1', adminUser)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.uxArtifact.update).not.toHaveBeenCalled();
    });

    it('liberar un lock ya expirado no falla si lo pide el DOCENTE dueño del proyecto, aunque no sea quien lo tenía', async () => {
      // El dueño del proyecto (ownerUser) sí puede editar (regla: ESTUDIANTE
      // o dueño), así que puede liberar un lock expirado que en su momento
      // tomó otro colaborador — liberar sigue siendo idempotente ante un
      // lock vencido, sin importar de quién era.
      prisma.uxArtifact.findUnique.mockResolvedValue({
        ...lockedArtifact,
        lockedById: 'user-otro-estudiante',
        lockedUntil: new Date(Date.now() - 60_000),
      });
      prisma.proyecto.findUnique.mockResolvedValue({ creadoPorId: ownerUser.id });
      prisma.uxArtifact.findFirst.mockResolvedValue({
        ...lockedArtifact,
        lockedById: 'user-otro-estudiante',
        lockedUntil: new Date(Date.now() - 60_000),
      });
      prisma.uxArtifact.update.mockResolvedValue({
        ...lockedArtifact,
        lockedById: null,
        lockedUntil: null,
      });

      const result = await service.releaseLock('art-1', ownerUser);
      expect(result.lockedById).toBeNull();
    });
  });
});
