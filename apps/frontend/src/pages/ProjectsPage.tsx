import { useFormDraft } from '../shared/hooks/useFormDraft';
import { FormDraftNotice } from '../shared/components/FormDraftNotice';
import { OptionalTag } from '../shared/components/OptionalTag';
// apps/frontend/src/pages/ProjectsPage.tsx

import { useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useCreateProject, useProjects, useUpdateProject } from '../features/projects/hooks/useProjectsQueries';
import type { Proyecto } from '../features/projects/api/projects.api';
import { useSalas } from '../features/salas/hooks/useSalasQueries';
import { useActivePerspective } from '../shared/auth/useActivePerspective';
import { ProjectCreateForm } from '../features/projects/components/ProjectCreateForm';
import { useUnsavedChanges } from '../shared/hooks/useUnsavedChanges';
import { Skeleton } from '../shared/components/ui/Skeleton';

export function ProjectsPage() {
  const { data: proyectos, isLoading, isError, refetch } = useProjects();
  const { mutate: crear, isPending, error: createError } = useCreateProject();
  const { mutate: actualizar, isPending: isUpdating, error: updateError } = useUpdateProject();
  const activeRole = useActivePerspective();
  const esEstudiante = activeRole === 'ESTUDIANTE';
  const { data: salas, isLoading: loadingSalas, isError: salasError } = useSalas();
  // Cada equipo crea su proyecto: el docente consulta y agrega integrantes, no crea proyectos en la sala.
  const salasElegibles = (salas ?? []).filter(s => esEstudiante ? s.permiteCreacionProyectos && !(s.fechaFin && new Date(s.fechaFin) < new Date()) : activeRole === 'ADMIN' || activeRole === 'DOCENTE');
  const [nombre, setNombre] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [salaId, setSalaId] = useState('');
  const [mostrandoCreacion, setMostrandoCreacion] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const busqueda = searchParams.get('q') ?? '';
  const [editando, setEditando] = useState<string | null>(null);
  const [edicion, setEdicion] = useState({ nombre: '', descripcion: '' });
  const createTrigger = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef<HTMLElement | null>(null);
  const [validationError, setValidationError] = useState('');
  const { confirmDiscard, isDirty } = useUnsavedChanges(mostrandoCreacion || editando !== null, { nombre, descripcion, salaId, edicion }, isPending || isUpdating, editando ?? 'new');
  // El docente puede crear proyectos propios, con o sin sala (en las salas que él creó).
  const esDocente = activeRole === 'DOCENTE';
  const canCreate = esDocente || (!loadingSalas && !salasError && salasElegibles.length > 0);

  const draft = useFormDraft('projects', { nombre, descripcion, salaId, edicion, editando }, saved => {
    setNombre(saved.nombre); setDescripcion(saved.descripcion); setSalaId(saved.salaId); setEdicion(saved.edicion);
    setEditando(saved.editando); setMostrandoCreacion(!saved.editando);
  }, { dirty: isDirty, enabled: mostrandoCreacion || editando !== null, onDiscard: resetEditor });

  function validateName(value: string, inputId: string) {
    if (value.trim()) { setValidationError(''); return true; }
    setValidationError('Escribe un nombre para el proyecto.');
    document.getElementById(inputId)?.focus();
    return false;
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!validateName(nombre, 'nuevo-proyecto-nombre')) return;
    if (!(esDocente && !salaId) && !salasElegibles.some(s => s.id === salaId)) return;
    crear(
      {
        nombre: nombre.trim(),
        descripcion: descripcion.trim() || undefined,
        ...(salaId ? { salaId } : {}),
      },
      {
        onSuccess: () => {
          resetEditor();
        },
      },
    );
  }

  function resetEditor() {
    draft.clear();
    setNombre('');
    setDescripcion('');
    setSalaId('');
    setMostrandoCreacion(false);
    setEditando(null);
    setEdicion({ nombre: '', descripcion: '' });
    setValidationError('');
    restoreFocus.current?.focus();
  }
  async function cancelarCreacion() {
    if (await confirmDiscard()) resetEditor();
  }
  async function abrirCreacion() {
    if (mostrandoCreacion) { await cancelarCreacion(); return; }
    if (!(await confirmDiscard())) return;
    resetEditor();
    restoreFocus.current = createTrigger.current;
    setMostrandoCreacion(true);
  }
  async function iniciarEdicion(project: Proyecto, trigger: HTMLButtonElement) {
    if (!(await confirmDiscard())) return;
    resetEditor();
    restoreFocus.current = trigger;
    setEditando(project.id);
    setEdicion({ nombre: project.nombre, descripcion: project.descripcion ?? '' });
  }

  function guardarEdicion(e: React.FormEvent) {
    e.preventDefault();
    if (!editando || !validateName(edicion.nombre, `editar-proyecto-nombre-${editando}`)) return;
    actualizar({ id: editando, data: { nombre: edicion.nombre.trim(), descripcion: edicion.descripcion.trim() } }, { onSuccess: resetEditor });
  }

  // Filtro de sala en la URL (?sala=ID o ?sala=sin-sala), para poder enlazarlo desde una sala.
  const salaFiltro = searchParams.get('sala') ?? '';
  const idsSala = new Set((proyectos ?? []).map(p => p.salaId ?? 'sin-sala'));
  const variasSalas = idsSala.size > 1;
  const nombreSala = (id?: string | null) => (id ? salas?.find(x => x.id === id)?.nombre ?? 'Sala sin nombre' : 'Sin sala');
  const opcionesSala = [...idsSala].map(id => ({ id, nombre: id === 'sin-sala' ? 'Sin sala' : nombreSala(id), cantidad: (proyectos ?? []).filter(p => (p.salaId ?? 'sin-sala') === id).length }))
    .sort((a, b) => (a.id === 'sin-sala' ? 1 : b.id === 'sin-sala' ? -1 : a.nombre.localeCompare(b.nombre, 'es')));
  const filtrados = useMemo(() => (proyectos ?? []).filter((p) => (!salaFiltro || (p.salaId ?? 'sin-sala') === salaFiltro) && `${p.nombre} ${p.descripcion ?? ''}`.toLowerCase().includes(busqueda.toLowerCase())), [proyectos, busqueda, salaFiltro]);

  return (
    <div>
      <FormDraftNotice draft={draft} />
      <div className="page-head">
        <div><span className="eyebrow">ESPACIOS DE TRABAJO</span><h1>Proyectos</h1><p>Organiza tus investigaciones y accede a todas sus técnicas.</p></div>
        <div className="page-head-actions">
          <span className="count">{isLoading || isError ? '—' : `${proyectos?.length ?? 0} en total`}</span>
          <button
            ref={createTrigger}
            type="button"
            className="primary"
            aria-expanded={mostrandoCreacion}
            aria-controls="crear-proyecto"
            disabled={isPending || isUpdating || !canCreate}
            aria-describedby={!canCreate ? 'project-create-help' : undefined}
            onClick={() => void abrirCreacion()}
          >
            Nuevo proyecto
          </button>
        </div>
      </div>

      {!canCreate && <p id="project-create-help" className="hint-block" role="status">{loadingSalas ? 'Consultando tus salas…' : salasError ? 'No pudimos comprobar tus salas. Vuelve a intentarlo más tarde.' : esEstudiante ? 'Primero necesitas una sala. Pide a tu docente que active la creación de proyectos.' : 'Primero necesitas una sala para crear un proyecto.'} <Link to="/salas">Ver salas</Link></p>}
      {mostrandoCreacion && <ProjectCreateForm
        value={{ nombre, descripcion, salaId }}
        onChange={next => { setNombre(next.nombre); setDescripcion(next.descripcion); setSalaId(next.salaId); setValidationError(''); }}
        salas={salasElegibles} salaOpcional={esDocente} isPending={isPending} error={createError?.message} validationError={validationError}
        onSubmit={handleSubmit} onCancel={() => void cancelarCreacion()} />}

      <div className="toolbar"><div><h2>Todos tus proyectos</h2><span className="muted">Selecciona uno para ver sus técnicas.</span></div><div className="toolbar-filtros">{variasSalas && <><label className="sr-only" htmlFor="filtro-sala-proyectos">Filtrar por sala</label><select id="filtro-sala-proyectos" className="text-input" value={salaFiltro} onChange={(e) => { const next = new URLSearchParams(searchParams); if (e.target.value) next.set('sala', e.target.value); else next.delete('sala'); setSearchParams(next, { replace: true }); }}><option value="">Todas las salas ({proyectos?.length ?? 0})</option>{opcionesSala.map(o => <option key={o.id} value={o.id}>{o.nombre} ({o.cantidad})</option>)}</select></>}<label className="sr-only" htmlFor="buscar-proyecto">Buscar proyecto</label><input id="buscar-proyecto" className="search-input" value={busqueda} onChange={(e) => { const next = new URLSearchParams(searchParams); if (e.target.value) next.set('q', e.target.value); else next.delete('q'); setSearchParams(next, { replace: true }); }} placeholder="Buscar proyecto…" /></div></div>

      {isLoading && <Skeleton etiqueta="Cargando proyectos…" variante="tarjetas" cantidad={6} />}
      {isError && <div className="inline-state inline-state--error" role="alert"><p>No pudimos cargar tus proyectos. Comprueba tu conexión y vuelve a intentarlo.</p><button type="button" className="secondary" onClick={() => void refetch()}>Reintentar</button></div>}

      <div className="project-grid">
        {filtrados.map((p, index) => (
          <article key={p.id} className="project-card">
            <Link to={`/proyectos/${p.id.replace(/^\//, '')}`} className="project-card-main">
              <span className={`project-dot ${['blue', 'green', 'orange'][index % 3]}`}>{p.nombre[0]?.toUpperCase()}</span>
              <div><span className="project-kicker">{(p._count?.sesiones ?? 0) > 0 ? 'CON SESIONES REGISTRADAS' : 'LISTO PARA INICIAR'}</span><h3>{p.nombre}</h3>{p.nombreEquipo && <p className="project-equipo">Equipo: <strong>{p.nombreEquipo}</strong></p>}{p.descripcion && <p>{p.descripcion}</p>}</div>
              <span className="arrow">→</span>
            </Link>
            <div className="project-card-foot">{(!p.salaId || variasSalas) && <span>{nombreSala(p.salaId)}</span>}<span>{p._count?.sesiones ?? 0} sesiones · {p._count?.artefactos ?? 0} artefactos</span><button type="button" className="text-button" disabled={isPending || isUpdating} onClick={(event) => void iniciarEdicion(p, event.currentTarget)}>Editar</button></div>
            {editando === p.id && <form onSubmit={guardarEdicion} className="inline-edit project-form-fields">
              <div className="field"><label htmlFor={`editar-proyecto-nombre-${p.id}`}>Nombre del proyecto</label><input id={`editar-proyecto-nombre-${p.id}`} className="text-input" value={edicion.nombre} onChange={(e) => { setEdicion({ ...edicion, nombre: e.target.value }); setValidationError(''); }} required autoFocus aria-invalid={Boolean(validationError)} aria-describedby={validationError ? 'project-edit-error' : undefined} />{validationError && <p id="project-edit-error" role="alert" className="error-text">{validationError}</p>}</div>
              <div className="field"><label htmlFor={`editar-proyecto-descripcion-${p.id}`}>Descripción del proyecto<OptionalTag /></label><input id={`editar-proyecto-descripcion-${p.id}`} className="text-input" value={edicion.descripcion} onChange={(e) => setEdicion({ ...edicion, descripcion: e.target.value })} /></div>
              {updateError && <p role="alert" className="error-text">{updateError.message} Tu borrador se conserva; vuelve a intentarlo.</p>}
              <div className="form-actions"><button className="primary" disabled={isUpdating}>Guardar</button><button className="secondary" type="button" disabled={isUpdating} onClick={() => void cancelarCreacion()}>Cancelar</button></div></form>}
          </article>
        ))}
        {/* Con pocos proyectos, el espacio libre guía el siguiente paso en vez de quedar vacío. */}
        {!busqueda && filtrados.length > 0 && filtrados.length < 3 && (
          <aside className="project-guide" aria-labelledby="project-guide-title">
            <span className="kicker">CÓMO AVANZAR</span>
            <h3 id="project-guide-title">De la evidencia al informe</h3>
            <ol>
              <li><strong>Personas</strong> definen a quién investigas.</li>
              <li><strong>Journey Map y Momentos críticos</strong> muestran dónde se traba su experiencia.</li>
              <li><strong>Card Sorting y Evaluación heurística</strong> ponen a prueba la estructura y la interfaz.</li>
              <li><strong>Analítica e informe PDF</strong> priorizan qué arreglar y lo comunican.</li>
            </ol>
            {canCreate && <button type="button" className="secondary" disabled={isPending || isUpdating} onClick={() => void abrirCreacion()}>Crear otro proyecto</button>}
          </aside>
        )}
        {!isLoading && !isError && proyectos && filtrados.length === 0 && <div className="panel empty-state"><span aria-hidden="true">⌕</span><p>{busqueda || salaFiltro ? 'No hay proyectos que coincidan con la búsqueda.' : 'No hay proyectos todavía.'}</p>{busqueda ? <button type="button" className="secondary" onClick={() => { const next = new URLSearchParams(searchParams); next.delete('q'); setSearchParams(next, { replace: true }); }}>Limpiar búsqueda</button> : canCreate && <button type="button" className="secondary" onClick={() => void abrirCreacion()}>Crear tu primer proyecto</button>}</div>}
      </div>
    </div>
  );
}
