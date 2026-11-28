// Pruebas unitarias — ProjectsService. Cubre A8 del backlog: ownership
// (un usuario no puede ver/editar el proyecto de otro, salvo ADMIN) y
// el CRUD básico (incluye el PATCH agregado para cerrar A6).

import { Test } from '@nestjs/testing';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ProjectsService } from '../projects.service.js';
import { PrismaService } from '../../../core/database/prisma.service.js';
import { ProjectAccessService } from '../../../core/access/project-access.service.js';
import { AuthenticatedUser } from '../../auth/types/authenticated-user.interface.js';

describe('ProjectsService', () => {
  let service: ProjectsService;
  let prisma: {
    $transaction: jest.Mock;
    proyecto: {
      create: jest.Mock;
      findMany: jest.Mock;
      findUnique: jest.Mock;
      update: jest.Mock;
    };
    proyectoMiembro: {
      findUnique: jest.Mock;
      upsert: jest.Mock;
      delete: jest.Mock;
    };
    proyectoMiembroEvento: { create: jest.Mock; findMany: jest.Mock };
    usuario: { findUnique: jest.Mock; findMany: jest.Mock };
    sala: {
      findUnique: jest.Mock;
    };
    salaEstudiante: { findUnique: jest.Mock };
    equipo: { findFirst: jest.Mock };
    uxArtifact: { findMany: jest.Mock };
  };

  const DUEÑO_ID = 'usuario-dueño';
  const OTRO_ID = 'usuario-intruso';
  const PROYECTO_ID = 'proyecto-123';

  const proyectoDeEjemplo = {
    id: PROYECTO_ID,
    nombre: 'Observatorio UX',
    creadoPorId: DUEÑO_ID,
    creadoPor: { rol: 'DOCENTE' },
  };

  const userDueño: AuthenticatedUser = { id: DUEÑO_ID, rol: 'DOCENTE' } as AuthenticatedUser;
  const userIntruso: AuthenticatedUser = { id: OTRO_ID, rol: 'ESTUDIANTE' } as AuthenticatedUser;
  const userAdmin: AuthenticatedUser = { id: 'admin-1', rol: 'ADMIN' } as AuthenticatedUser;

  beforeEach(async () => {
    prisma = {
      $transaction: jest.fn((callback) => callback(prisma)),
      proyecto: {
        create: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      proyectoMiembro: {
        findUnique: jest.fn(),
        upsert: jest.fn(),
        delete: jest.fn(),
      },
      proyectoMiembroEvento: { create: jest.fn(), findMany: jest.fn() },
      usuario: { findUnique: jest.fn(), findMany: jest.fn() },
      sala: {
        findUnique: jest.fn(),
      },
      salaEstudiante: { findUnique: jest.fn() },
      equipo: { findFirst: jest.fn().mockResolvedValue(null) },
      uxArtifact: { findMany: jest.fn().mockResolvedValue([]) },
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        ProjectsService,
        ProjectAccessService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = moduleRef.get(ProjectsService);
  });

  describe('create', () => {
    it('rechaza un estudiante sin sala sin crear datos', async () => {
      await expect(service.create(userIntruso, { nombre: 'Proyecto' } as any)).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.proyecto.create).not.toHaveBeenCalled();
    });

    it.each([
      { permite: true, inscrito: true, permitido: true },
      { permite: false, inscrito: true, permitido: false },
      { permite: true, inscrito: false, permitido: false },
    ])('estudiante: sala habilitada=$permite, inscrito=$inscrito', async ({ permite, inscrito, permitido }) => {
      prisma.sala.findUnique.mockResolvedValue({ id: 's1', deletedAt: null, permiteCreacionProyectos: permite });
      prisma.salaEstudiante.findUnique.mockResolvedValue(inscrito ? { id: 'inscripcion' } : null);
      prisma.proyecto.create.mockResolvedValue(proyectoDeEjemplo);
      const result = service.create({ ...userIntruso, email: 'Alumno@UTEM.CL' }, { nombre: 'Proyecto', salaId: 's1' } as any);
      if (permitido) {
        await expect(result).resolves.toEqual(proyectoDeEjemplo);
        expect(prisma.salaEstudiante.findUnique).toHaveBeenCalledWith({ where: { salaId_email: { salaId: 's1', email: 'alumno@utem.cl' } } });
      } else {
        await expect(result).rejects.toBeInstanceOf(ForbiddenException);
        expect(prisma.proyecto.create).not.toHaveBeenCalled();
      }
    });
    it('estudiante con equipo en la sala: el proyecto nace con el nombre que puso el docente y con sus compañeros como miembros', async () => {
      prisma.sala.findUnique.mockResolvedValue({ id: 's1', deletedAt: null, permiteCreacionProyectos: true });
      prisma.salaEstudiante.findUnique.mockResolvedValue({ id: 'inscripcion' });
      prisma.equipo.findFirst.mockResolvedValue({ nombre: 'Los Pioneros', miembros: [{ usuarioId: OTRO_ID }, { usuarioId: 'companero-1' }] });
      prisma.proyecto.create.mockResolvedValue({ ...proyectoDeEjemplo, id: PROYECTO_ID });

      await service.create({ ...userIntruso, email: 'alumno@utem.cl' }, { nombre: 'Portal', salaId: 's1' } as any);

      expect(prisma.proyecto.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ nombreEquipo: 'Los Pioneros', miembros: { create: [{ usuarioId: 'companero-1' }] } }),
      });
      expect(prisma.proyectoMiembroEvento.create).toHaveBeenCalledWith({ data: { proyectoId: PROYECTO_ID, tipo: 'AGREGADO', usuarioId: 'companero-1', actorId: OTRO_ID } });
    });

    it('crea el proyecto asignando creadoPorId al usuario autenticado', async () => {
      prisma.proyecto.create.mockResolvedValue(proyectoDeEjemplo);

      await service.create(userDueño, { nombre: 'Observatorio UX' } as any);

      expect(prisma.proyecto.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ creadoPorId: DUEÑO_ID }),
      });
    });

    describe('con salaId (DOCENTE o ADMIN)', () => {
      const SALA_ID = 'sala-1';

      it('el docente dueño sí crea proyectos en su sala', async () => {
        prisma.sala.findUnique.mockResolvedValue({ id: SALA_ID, profesorId: DUEÑO_ID, deletedAt: null });
        prisma.proyecto.create.mockResolvedValue(proyectoDeEjemplo);

        await service.create(userDueño, { nombre: 'Observatorio UX', salaId: SALA_ID } as any);

        expect(prisma.proyecto.create).toHaveBeenCalled();
      });

      it('la administración sí puede crear el proyecto en la sala', async () => {
        prisma.sala.findUnique.mockResolvedValue({ id: SALA_ID, profesorId: DUEÑO_ID, deletedAt: null });
        prisma.proyecto.create.mockResolvedValue(proyectoDeEjemplo);

        await service.create(userAdmin, { nombre: 'Observatorio UX', salaId: SALA_ID } as any);

        expect(prisma.proyecto.create).toHaveBeenCalledWith({
          data: expect.objectContaining({ creadoPorId: userAdmin.id, salaId: SALA_ID }),
        });
      });

      it('RECHAZA (403) al docente que no es dueño de la sala y no crea nada', async () => {
        prisma.sala.findUnique.mockResolvedValue({ id: SALA_ID, profesorId: 'otro-docente', deletedAt: null });

        await expect(
          service.create(userDueño, { nombre: 'Observatorio UX', salaId: SALA_ID } as any),
        ).rejects.toBeInstanceOf(ForbiddenException);
        expect(prisma.proyecto.create).not.toHaveBeenCalled();
      });

      it('devuelve 404 si la sala no existe o está eliminada', async () => {
        prisma.sala.findUnique.mockResolvedValueOnce(null);
        await expect(
          service.create(userAdmin, { nombre: 'Observatorio UX', salaId: SALA_ID } as any),
        ).rejects.toBeInstanceOf(NotFoundException);

        prisma.sala.findUnique.mockResolvedValueOnce({ id: SALA_ID, profesorId: DUEÑO_ID, deletedAt: new Date() });
        await expect(
          service.create(userAdmin, { nombre: 'Observatorio UX', salaId: SALA_ID } as any),
        ).rejects.toBeInstanceOf(NotFoundException);
        expect(prisma.proyecto.create).not.toHaveBeenCalled();
      });

      it('ADMIN puede crear el proyecto en la sala de cualquier docente', async () => {
        prisma.sala.findUnique.mockResolvedValue({ id: SALA_ID, profesorId: 'otro-docente', deletedAt: null });
        prisma.proyecto.create.mockResolvedValue(proyectoDeEjemplo);

        await service.create(userAdmin, { nombre: 'Observatorio UX', salaId: SALA_ID } as any);

        expect(prisma.proyecto.create).toHaveBeenCalledWith({
          data: expect.objectContaining({ creadoPorId: 'admin-1', salaId: SALA_ID }),
        });
      });
    });
  });

  describe('findAll', () => {
    it('un usuario normal ve proyectos propios y proyectos donde es miembro', async () => {
      prisma.proyecto.findMany.mockResolvedValue([proyectoDeEjemplo]);

      await service.findAll(userDueño);

      expect(prisma.proyecto.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            deletedAt: null,
            OR: [
              { creadoPorId: DUEÑO_ID },
              { miembros: { some: { usuarioId: DUEÑO_ID } } },
              { sala: { profesorId: DUEÑO_ID } },
            ],
          },
        }),
      );
    });

    it('ADMIN ve todos los proyectos (sin filtro adicional, solo excluye eliminados)', async () => {
      prisma.proyecto.findMany.mockResolvedValue([proyectoDeEjemplo]);

      await service.findAll(userAdmin);

      expect(prisma.proyecto.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { deletedAt: null } }),
      );
    });
  });

  describe('adminOverview', () => {
    it('devuelve proyectos con sesiones y autor para el panel administrativo', async () => {
      prisma.proyecto.findMany.mockResolvedValue([proyectoDeEjemplo]);

      await expect(service.adminOverview(userAdmin)).resolves.toEqual([{ ...proyectoDeEjemplo, _count: { artefactos: 0 } }]);
      expect(prisma.proyecto.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { deletedAt: null },
          select: expect.objectContaining({
            creadoPor: expect.any(Object),
            sesiones: expect.any(Object),
          }),
        }),
      );
    });

    it('rechaza el resumen si el servicio recibe un rol no administrador', async () => {
      await expect(service.adminOverview(userDueño)).rejects.toThrow(ForbiddenException);
      expect(prisma.proyecto.findMany).not.toHaveBeenCalled();
    });

    it('cuenta los artefactos vigentes una sola vez por artefacto, sin repetir versiones ni eliminados', async () => {
      prisma.proyecto.findMany.mockResolvedValue([proyectoDeEjemplo, { ...proyectoDeEjemplo, id: 'otro' }]);
      prisma.uxArtifact.findMany.mockResolvedValue([{ proyectoId: PROYECTO_ID }, { proyectoId: PROYECTO_ID }, { proyectoId: PROYECTO_ID }]);

      const resumen = await service.adminOverview(userAdmin);

      expect(prisma.uxArtifact.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { proyectoId: { in: [PROYECTO_ID, 'otro'] }, deletedAt: null }, distinct: ['proyectoId', 'artefactoLogicoId'] }));
      expect(resumen.map((p) => p._count.artefactos)).toEqual([3, 0]);
    });
  });

  describe('remove (DELETE /projects/:id)', () => {
    it('elimina de forma lógica cuando lo solicita un administrador', async () => {
      prisma.proyecto.findUnique.mockResolvedValue({ id: PROYECTO_ID, deletedAt: null });
      prisma.proyecto.update.mockResolvedValue({ id: PROYECTO_ID });

      await expect(service.remove(PROYECTO_ID, userAdmin)).resolves.toEqual({ eliminado: true });
      expect(prisma.proyecto.update).toHaveBeenCalledWith({
        where: { id: PROYECTO_ID },
        data: { deletedAt: expect.any(Date) },
      });
    });

    it('rechaza la eliminación si no la solicita un administrador', async () => {
      await expect(service.remove(PROYECTO_ID, userDueño)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.proyecto.update).not.toHaveBeenCalled();
    });

    it('devuelve 404 para un proyecto inexistente o ya eliminado', async () => {
      prisma.proyecto.findUnique.mockResolvedValue(null);

      await expect(service.remove(PROYECTO_ID, userAdmin)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('findOne (ownership)', () => {
    it('el dueño puede ver su proyecto', async () => {
      prisma.proyecto.findUnique.mockResolvedValue(proyectoDeEjemplo);

      await expect(service.findOne(PROYECTO_ID, userDueño)).resolves.toEqual(
        proyectoDeEjemplo,
      );
    });

    it('RECHAZA a un usuario que no es dueño del proyecto', async () => {
      prisma.proyecto.findUnique.mockResolvedValue(proyectoDeEjemplo);

      await expect(service.findOne(PROYECTO_ID, userIntruso)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('ADMIN puede ver el proyecto de cualquier usuario', async () => {
      prisma.proyecto.findUnique.mockResolvedValue(proyectoDeEjemplo);

      await expect(service.findOne(PROYECTO_ID, userAdmin)).resolves.toEqual(
        proyectoDeEjemplo,
      );
    });

    it('el docente dueño de la sala puede ver un proyecto alojado en ella', async () => {
      const docenteSala = {
        id: 'docente-sala',
        rol: 'DOCENTE',
      } as AuthenticatedUser;
      const proyectoDeEstudiante = {
        ...proyectoDeEjemplo,
        creadoPorId: 'estudiante-1',
        sala: { profesorId: docenteSala.id },
      };
      prisma.proyecto.findUnique.mockResolvedValue(proyectoDeEstudiante);

      await expect(service.findOne(PROYECTO_ID, docenteSala)).resolves.toEqual(
        proyectoDeEstudiante,
      );
    });

    it('devuelve 404 si el proyecto no existe', async () => {
      prisma.proyecto.findUnique.mockResolvedValue(null);

      await expect(service.findOne('no-existe', userDueño)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('altas y bajas de integrantes', () => {
    beforeEach(() => { prisma.proyecto.findUnique.mockResolvedValue(proyectoDeEjemplo); });

    it('registra quién agregó a quién, y no repite el aviso si ya era integrante', async () => {
      prisma.usuario.findUnique.mockResolvedValue({ id: OTRO_ID, email: 'b@utem.cl' });
      prisma.proyectoMiembro.upsert.mockResolvedValue({ id: 'm1' });
      prisma.proyectoMiembro.findUnique.mockResolvedValue(null);
      await service.addMember(PROYECTO_ID, { email: 'b@utem.cl' }, userDueño);
      expect(prisma.proyectoMiembroEvento.create).toHaveBeenCalledWith({ data: { proyectoId: PROYECTO_ID, tipo: 'AGREGADO', usuarioId: OTRO_ID, actorId: DUEÑO_ID } });
      prisma.proyectoMiembroEvento.create.mockClear();
      prisma.proyectoMiembro.findUnique.mockResolvedValue({ id: 'm1' });
      await service.addMember(PROYECTO_ID, { email: 'b@utem.cl' }, userDueño);
      expect(prisma.proyectoMiembroEvento.create).not.toHaveBeenCalled();
    });

    it('registra quién quitó a quién', async () => {
      prisma.proyectoMiembro.findUnique.mockResolvedValue({ id: 'm1' });
      await service.removeMember(PROYECTO_ID, OTRO_ID, userDueño);
      expect(prisma.proyectoMiembroEvento.create).toHaveBeenCalledWith({ data: { proyectoId: PROYECTO_ID, tipo: 'QUITADO', usuarioId: OTRO_ID, actorId: DUEÑO_ID } });
    });

    it('lista los cambios con los nombres de las personas', async () => {
      prisma.proyectoMiembroEvento.findMany.mockResolvedValue([{ id: 'e1', tipo: 'AGREGADO', createdAt: new Date('2026-11-20T12:00:00Z'), usuarioId: OTRO_ID, actorId: DUEÑO_ID }]);
      prisma.usuario.findMany.mockResolvedValue([{ id: OTRO_ID, nombre: 'Beto' }, { id: DUEÑO_ID, nombre: 'Ana' }]);
      const lista = await service.listMemberEvents(PROYECTO_ID, userAdmin);
      expect(lista).toEqual([expect.objectContaining({ tipo: 'AGREGADO', usuarioNombre: 'Beto', actorNombre: 'Ana' })]);
    });
  });

  describe('nombre del equipo', () => {
    it('el docente de la sala puede ponerle nombre al equipo de un proyecto creado por estudiantes, pero no cambiarle el nombre al proyecto', async () => {
      const docente = { id: 'doc-1', rol: 'DOCENTE' } as AuthenticatedUser;
      prisma.proyecto.findUnique.mockResolvedValue({ ...proyectoDeEjemplo, creadoPor: { rol: 'ESTUDIANTE' }, sala: { profesorId: 'doc-1' } });
      prisma.proyecto.update.mockResolvedValue(proyectoDeEjemplo);
      await service.update(PROYECTO_ID, { nombreEquipo: '  Los Pioneros ' }, docente);
      expect(prisma.proyecto.update).toHaveBeenCalledWith({ where: { id: PROYECTO_ID }, data: { nombreEquipo: 'Los Pioneros' } });
      prisma.proyecto.update.mockClear();
      await service.update(PROYECTO_ID, { nombreEquipo: '   ' }, docente);
      expect(prisma.proyecto.update).toHaveBeenCalledWith({ where: { id: PROYECTO_ID }, data: { nombreEquipo: null } });
      await expect(service.update(PROYECTO_ID, { nombre: 'Otro' }, docente)).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('update (PATCH /projects/:id)', () => {
    it('el dueño puede editar su proyecto', async () => {
      prisma.proyecto.findUnique.mockResolvedValue(proyectoDeEjemplo);
      prisma.proyecto.update.mockResolvedValue({
        ...proyectoDeEjemplo,
        nombre: 'Nuevo nombre',
      });

      const result = await service.update(
        PROYECTO_ID,
        { nombre: 'Nuevo nombre' },
        userDueño,
      );

      expect(result.nombre).toBe('Nuevo nombre');
      expect(prisma.proyecto.update).toHaveBeenCalledWith({
        where: { id: PROYECTO_ID },
        data: { nombre: 'Nuevo nombre' },
      });
    });

    it('RECHAZA la edición si el usuario no es dueño (reusa el ownership de findOne)', async () => {
      prisma.proyecto.findUnique.mockResolvedValue(proyectoDeEjemplo);

      await expect(
        service.update(PROYECTO_ID, { nombre: 'Hackeado' }, userIntruso),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(prisma.proyecto.update).not.toHaveBeenCalled();
    });

    it('ADMIN puede editar el proyecto de cualquier usuario', async () => {
      prisma.proyecto.findUnique.mockResolvedValue(proyectoDeEjemplo);
      prisma.proyecto.update.mockResolvedValue({
        ...proyectoDeEjemplo,
        descripcion: 'Actualizado por admin',
      });

      const result = await service.update(
        PROYECTO_ID,
        { descripcion: 'Actualizado por admin' },
        userAdmin,
      );

      expect(result.descripcion).toBe('Actualizado por admin');
    });

    it('un docente sigue sin poder editar el nombre de un proyecto creado por un estudiante', async () => {
      prisma.proyecto.findUnique.mockResolvedValue({ ...proyectoDeEjemplo, creadoPor: { rol: 'ESTUDIANTE' }, sala: { profesorId: 'doc-1' } });
      await expect(service.update(PROYECTO_ID, { nombre: 'Otro nombre' }, { id: 'doc-1', rol: 'DOCENTE' } as AuthenticatedUser)).rejects.toBeInstanceOf(ForbiddenException);
    });
  });
});
