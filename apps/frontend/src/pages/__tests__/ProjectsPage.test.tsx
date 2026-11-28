import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProjectsPage } from '../ProjectsPage';
import { ConfirmDialog } from '../../shared/components/ui/ConfirmDialog';
import { useAuthStore } from '../../features/auth/store/useAuthStore';

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  refetch: vi.fn(),
  query: { data: [] as unknown[], isLoading: false, isError: false },
  salas: [{ id: 's1', nombre: 'Sala propia', profesor: { id: 'u1' }, permiteCreacionProyectos: true }],
}));

vi.mock('../../features/projects/hooks/useProjectsQueries', () => ({
  useProjects: () => ({ ...mocks.query, refetch: mocks.refetch }),
  useCreateProject: () => ({ mutate: mocks.create, isPending: false }),
  useUpdateProject: () => ({ mutate: mocks.update, isPending: false }),
}));

vi.mock('../../features/salas/hooks/useSalasQueries', () => ({
  useSalas: () => ({ data: mocks.salas }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.query = { data: [], isLoading: false, isError: false };
  mocks.salas = [{ id: 's1', nombre: 'Sala propia', profesor: { id: 'u1' }, permiteCreacionProyectos: true }];
  useAuthStore.setState({ user: { id: 'u1', nombre: 'Ana', email: 'ana@utem.cl', rol: 'ADMIN' }, perspectiveRole: 'ADMIN' });
});

describe('ProjectsPage — creación centralizada', () => {
  it('identifica un proyecto sin sala sin ofrecer un vínculo engañoso', () => {
    mocks.query.data = [{ id: 'p1', nombre: 'Proyecto sin sala', salaId: null }];
    render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <ProjectsPage /> }])} />);
    expect(screen.getByText('Sin sala', { exact: true })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Vincular a una sala' })).toBeNull();
  });
  it('el docente puede crear proyectos propios sin elegir sala', async () => {
    useAuthStore.setState({ user: { id: 'u1', nombre: 'Ana', email: 'ana@utem.cl', rol: 'DOCENTE' }, perspectiveRole: 'DOCENTE' });
    render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <ProjectsPage /> }])} />);
    await userEvent.click(screen.getByRole('button', { name: 'Nuevo proyecto' }));
    expect(screen.getByLabelText('Sala')).not.toBeRequired();
    await userEvent.type(screen.getByLabelText('Nombre del proyecto'), 'Mi proyecto');
    await userEvent.click(screen.getByRole('button', { name: 'Crear' }));
    expect(mocks.create).toHaveBeenCalledWith({ nombre: 'Mi proyecto', descripcion: undefined }, expect.anything());
  });
  it('exige una sala también a la administración', async () => {
    render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <ProjectsPage /> }])} />);
    await userEvent.click(screen.getByRole('button', { name: 'Nuevo proyecto' }));
    expect(screen.getByLabelText('Sala')).toBeRequired();
    await userEvent.type(screen.getByLabelText('Nombre del proyecto'), 'Proyecto');
    await userEvent.click(screen.getByRole('button', { name: 'Crear' }));
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it('muestra cómo conseguir una sala cuando no hay opciones', () => {
    mocks.salas = [];
    render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <ProjectsPage /> }])} />);
    expect(screen.getByRole('button', { name: 'Nuevo proyecto' })).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Ver salas' })).toHaveAttribute('href', '/salas');
  });
  it('diferencia un fallo de carga de una lista vacía y permite reintentar', async () => {
    mocks.query.isError = true;
    render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <ProjectsPage /> }])} />);
    expect(screen.getByRole('alert')).toHaveTextContent('No pudimos cargar tus proyectos');
    expect(screen.queryByText('0 en total')).not.toBeInTheDocument();
    expect(screen.queryByText('No hay proyectos todavía.')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(mocks.refetch).toHaveBeenCalledOnce();
  });
  it('protege el borrador tanto desde Cancelar como desde el botón que oculta el editor', async () => {
    render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <><ProjectsPage /><ConfirmDialog /></> }])} />);
    const trigger = screen.getByRole('button', { name: 'Nuevo proyecto' });
    await userEvent.click(trigger);
    await userEvent.type(screen.getByLabelText('Nombre del proyecto'), 'Mi evidencia');
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Seguir editando' }));
    expect(screen.getByLabelText('Nombre del proyecto')).toHaveValue('Mi evidencia');
    await userEvent.click(trigger);
    await userEvent.click(await screen.findByRole('button', { name: 'Descartar cambios' }));
    await waitFor(() => expect(screen.queryByLabelText('Nombre del proyecto')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });
  it('muestra un solo acceso y revela el formulario únicamente al solicitarlo', async () => {
    render(
      <RouterProvider router={createMemoryRouter([{ path: '*', element: <ProjectsPage /> }])} />,
    );

    const abrir = screen.getByRole('button', { name: 'Nuevo proyecto' });
    expect(abrir).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('heading', { name: 'Crear proyecto' })).not.toBeInTheDocument();

    await userEvent.click(abrir);

    expect(abrir).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('heading', { name: 'Crear proyecto' })).toBeInTheDocument();
    expect(screen.getByLabelText('Nombre del proyecto')).toHaveFocus();
  });

  it('envía los datos desde el formulario compacto', async () => {
    render(
      <RouterProvider router={createMemoryRouter([{ path: '*', element: <ProjectsPage /> }])} />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Nuevo proyecto' }));
    await userEvent.type(screen.getByLabelText('Nombre del proyecto'), 'Investigación móvil');
    await userEvent.type(screen.getByLabelText('Descripción del proyecto (opcional)'), 'Flujo de matrícula');
    await userEvent.selectOptions(screen.getByLabelText('Sala'), 's1');
    await userEvent.click(screen.getByRole('button', { name: 'Crear' }));

    expect(mocks.create).toHaveBeenCalledWith(
      { nombre: 'Investigación móvil', descripcion: 'Flujo de matrícula', salaId: 's1' },
      expect.objectContaining({ onSuccess: expect.any(Function) }),
    );
  });

  it('filtra por sala (también desde la URL) y muestra la sala de cada proyecto', async () => {
    mocks.salas = [{ id: 's1', nombre: 'Taller UX A', profesor: { id: 'u1' }, permiteCreacionProyectos: true }, { id: 's2', nombre: 'Taller UX B', profesor: { id: 'u1' }, permiteCreacionProyectos: true }];
    mocks.query.data = [{ id: 'p1', nombre: 'Portal', salaId: 's1' }, { id: 'p2', nombre: 'Biblioteca', salaId: 's2' }, { id: 'p3', nombre: 'Becas', salaId: 's2' }];
    const { container } = render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <ProjectsPage /> }], { initialEntries: ['/proyectos?sala=s2'] })} />);
    const tarjetas = () => [...container.querySelectorAll('.project-card h3')].map(h => h.textContent);
    expect(screen.getByRole('combobox', { name: 'Filtrar por sala' })).toHaveValue('s2');
    expect(tarjetas()).toEqual(['Biblioteca', 'Becas']);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Filtrar por sala' }), '');
    expect(tarjetas()).toHaveLength(3);
    expect(screen.getAllByText('Taller UX A')).not.toHaveLength(0);
  });
});
