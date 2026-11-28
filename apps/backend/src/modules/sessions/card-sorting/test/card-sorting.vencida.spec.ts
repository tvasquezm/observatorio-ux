import { ForbiddenException } from '@nestjs/common';
import { ActorSesion, TipoSesion } from '../../../../generated/prisma/client.js';
import { CardSortingService } from '../card-sorting.service.js';

describe('CardSortingService — sala vencida', () => {
  const participante = { id: 'p1', rol: 'PARTICIPANTE', actor: 'PARTICIPANTE', proyectoId: 'proyecto-1' } as never;

  function crear(fechaFin: Date | null) {
    const prisma = {
      researchSession: { findUnique: jest.fn().mockResolvedValue({ id: 'e1', proyectoId: 'proyecto-1', tipo: TipoSesion.CARD_SORTING, actor: ActorSesion.EVALUADOR, cerrado: false }) },
      proyecto: { findUnique: jest.fn().mockResolvedValue({ sala: fechaFin ? { fechaFin } : null }) },
    };
    return new CardSortingService(prisma as never, { assertAccess: jest.fn() } as never);
  }

  it('un estudio sin cerrar deja de aceptar participantes cuando la sala venció', async () => {
    await expect(crear(new Date(Date.now() - 86_400_000)).joinSession('e1', participante)).rejects.toThrow(ForbiddenException);
  });

  it('con la sala vigente o sin sala, el estudio abierto sigue aceptando participantes', async () => {
    for (const fin of [new Date(Date.now() + 86_400_000), null]) {
      await expect(crear(fin).joinSession('e1', participante)).rejects.not.toThrow(/ya no acepta/);
    }
  });
});
