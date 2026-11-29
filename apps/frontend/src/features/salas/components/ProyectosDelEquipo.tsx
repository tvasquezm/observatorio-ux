import { useProyectosDeSala } from '../hooks/useSalasQueries';

/**
 * Los proyectos que creó alguien del equipo, con el nombre de equipo que el grupo se puso en cada uno.
 * El nombre del equipo es por proyecto: el mismo grupo puede llamarse distinto en cada proyecto.
 */
export function ProyectosDelEquipo({ salaId, integrantes }: { salaId: string; integrantes: string[] }) {
  const { data: proyectos } = useProyectosDeSala(salaId);
  const delEquipo = (proyectos ?? []).filter((p) => integrantes.includes(p.creadoPorId));
  if (!delEquipo.length) return null;
  return (
    <ul className="list-stack equipo-proyectos" aria-label="Proyectos del equipo">
      {delEquipo.map((p) => (
        <li key={p.id}>
          <strong>{p.nombre}</strong>
          <span className="equipo-proyecto-equipo">{p.nombreEquipo ? <>equipo «{p.nombreEquipo}»</> : 'sin nombre de equipo en este proyecto'}</span>
        </li>
      ))}
    </ul>
  );
}
