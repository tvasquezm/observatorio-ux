import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ProyectosDelEquipo } from './ProyectosDelEquipo';

const mocks = vi.hoisted(() => ({ proyectos: [] as unknown[] }));
vi.mock('../hooks/useSalasQueries', () => ({ useProyectosDeSala: () => ({ data: mocks.proyectos }) }));

describe('ProyectosDelEquipo', () => {
  it('muestra, por proyecto, el nombre de equipo que el grupo se puso, y solo de los proyectos de sus integrantes', () => {
    mocks.proyectos = [
      { id: 'p1', nombre: 'Portal', creadoPorId: 'u1', nombreEquipo: 'Los Pioneros' },
      { id: 'p2', nombre: 'Biblioteca', creadoPorId: 'u2', nombreEquipo: null },
      { id: 'p3', nombre: 'Ajeno', creadoPorId: 'u9', nombreEquipo: 'Otros' },
    ];
    render(<ProyectosDelEquipo salaId="s1" integrantes={['u1', 'u2']} />);
    expect(screen.getByText('Portal').closest('li')).toHaveTextContent('equipo «Los Pioneros»');
    expect(screen.getByText('Biblioteca').closest('li')).toHaveTextContent('sin nombre de equipo en este proyecto');
    expect(screen.queryByText('Ajeno')).toBeNull();
  });

  it('no muestra nada si el equipo no tiene proyectos', () => {
    mocks.proyectos = [];
    const { container } = render(<ProyectosDelEquipo salaId="s1" integrantes={['u1']} />);
    expect(container).toBeEmptyDOMElement();
  });
});
