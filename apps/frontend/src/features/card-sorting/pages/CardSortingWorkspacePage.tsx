import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CardSortingWorkspace } from '../components/CardSortingWorkspace';
import {
  useCardSortingSession,
  useCerrarCardSortingEstudio,
} from '../hooks/useCardSortingQueries';
import { notify } from '../../../shared/api/toast';
import { useAuthStore } from '../../auth/store/useAuthStore';
import { useActivePerspective } from '../../../shared/auth/useActivePerspective';
import { useProject } from '../../projects/hooks/useProjectsQueries';
import { Skeleton } from '../../../shared/components/ui/Skeleton';

export function CardSortingWorkspacePage() {
  const { estudioId } = useParams<{ estudioId: string }>();
  const navigate = useNavigate();
  const sessionQuery = useCardSortingSession(estudioId ?? null);
  const closeStudy = useCerrarCardSortingEstudio();
  const user = useAuthStore((state) => state.user);
  // Cerrar o reabrir el estudio es de quien lo creó; el docente solo consulta los de sus alumnos.
  const { data: proyecto } = useProject(sessionQuery.data?.proyectoId ?? null);
  const soloLectura = useActivePerspective() === 'DOCENTE' && proyecto?.creadoPorId !== user?.id;
  const [assignments, setAssignments] = useState<Record<string, string>>({});
  const [customCategories, setCustomCategories] = useState<string[]>([]);

  useEffect(() => {
    setAssignments({});
    setCustomCategories([]);
  }, [estudioId]);

  const session = sessionQuery.data;
  const canManageStudy =
    !!session && !soloLectura && (session.evaluadorId === user?.id || user?.rol === 'ADMIN');

  async function copyParticipantLink() {
    if (!session || !canManageStudy) return;
    const link = `${window.location.origin}/participar/${session.proyectoId}?estudio=${session.id}`;
    try {
      await navigator.clipboard.writeText(link);
      notify.success('Enlace de participación copiado.');
    } catch {
      notify.error('No se pudo copiar el enlace.');
    }
  }

  function toggleClosed() {
    if (!session || !canManageStudy) return;
    closeStudy.mutate(
      { estudioId: session.id, cerrado: !session.cerrado },
      {
        onSuccess: (updated) => {
          notify.success(updated.cerrado ? 'Card sorting cerrado.' : 'Card sorting reabierto.');
        },
      },
    );
  }

  if (sessionQuery.isLoading) return <Skeleton etiqueta="Cargando card sorting…" variante="tarjetas" cantidad={4} />;

  if (sessionQuery.error || !session) {
    return (
      <section className="panel">
        <h2>No se pudo abrir el Card Sorting</h2>
        <p role="alert" className="error-text">
          {sessionQuery.error instanceof Error
            ? sessionQuery.error.message
            : 'El card sorting no existe o no tienes acceso.'}
        </p>
        <button type="button" className="secondary" onClick={() => navigate(-1)}>Volver</button>
      </section>
    );
  }

  const participantLink = `${window.location.origin}/participar/${session.proyectoId}?estudio=${session.id}`;

  return (
    <div className="fade">
      <header className="page-head">
        <div>
          <span className="kicker">CARD SORTING · PRUEBA</span>
          <h2>{session.nombre}</h2>
        </div>
        <Link
          className="secondary button-like"
          to={`/proyectos/${session.proyectoId}/card-sorting`}
        >
          ← Todos los card sorting
        </Link>
      </header>

      <section className="panel cs-share-bar">
        <div className="cs-share-copy">
          <strong>{session.cerrado ? 'El card sorting está cerrado' : 'El card sorting recibe respuestas'}</strong>
          {canManageStudy && <details className="cs-help"><summary>Ver enlace</summary><code>{participantLink}</code></details>}
        </div>
        <div className="cs-share-actions">
          {canManageStudy && (
            <>
              <button type="button" className="primary" onClick={copyParticipantLink}>
                Copiar enlace
              </button>
              <button
                type="button"
                className={session.cerrado ? 'secondary' : 'danger'}
                onClick={toggleClosed}
                disabled={closeStudy.isPending}
              >
                {closeStudy.isPending
                  ? 'Guardando…'
                  : session.cerrado
                    ? 'Reabrir card sorting'
                    : 'Cerrar card sorting'}
              </button>
            </>
          )}
          <Link className="secondary button-like" to="resultados">Ver resultados</Link>
        </div>
      </section>

      {closeStudy.error && canManageStudy && (
        <p role="alert" className="error-text">{closeStudy.error.message}</p>
      )}

      <CardSortingWorkspace
        study={session}
        assignments={assignments}
        customCategories={customCategories}
        onAssignmentsChange={setAssignments}
        onCustomCategoriesChange={setCustomCategories}
        preview
      />
    </div>
  );
}
