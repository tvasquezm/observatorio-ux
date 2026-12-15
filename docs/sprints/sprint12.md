# Sprint 12: Documentación técnica, manual de usuario y ADRs

Semana del 02-11 al 06-11-2026. Planificado: 21 SP (1 SP = 1 hora). Hito verificable del cronograma: documentación técnica, manual de usuario y ADRs completos.

## Actividades del backlog

| ID | Actividad | Responsable | SP | Estado | Evidencia en el repositorio |
| --- | --- | --- | --- | --- | --- |
| L1 | Completar `docs/ARCHITECTURE.md` | Dreller, N. | 3 | Completado | Sí: ver "Arquitectura" |
| L2 | Redactar ADRs (auth, bloqueo pesimista, versionado append-only) | Vásquez, T. | 3 | Completado | Sí: ver "ADRs" |
| L3 | Manual de usuario por rol (estudiante, docente, admin) | Gómez, B. | 4 | Completado | Sí: ver "Manual de usuario" |
| L4 | Actualizar README y guía de comandos | Dreller, N. | 1 | Completado | Sí: ver "README y guía de comandos" |
| L5 | Redacción del Capítulo 4 (continuación), al 80 % | Equipo | 4 | Completado según el equipo | No: el manuscrito no está en el repo |
| L6 | Documentación incremental Sprint 12 | Equipo | 2 | Completado (este documento) | Sí |
| R12 | Reunión semanal con el profesor guía | Equipo | 1 | Completado según el equipo | No: el acta está en el archivo «Reuniones Trabajo de título», fuera del repo |
| BUF-S12 | Buffer / contingencia | - | 3 | Reserva (3 SP sin consumir según el backlog) | - |

Los cuatro entregables documentales (L1 a L4) llegaron al repositorio en el PR #75 (`2bba268`, 02-11-2026, `docs(sprint-12): agregar manual de usuario, ADRs y actualizar guías de instalación local`). El mismo PR actualizó `joi` a 18.3.1 para mitigar la vulnerabilidad alta GHSA-4528-x5fx-h6hg, un cambio de dependencias fuera del alcance documental.

## Arquitectura (L1)

`docs/ARCHITECTURE.md` abre ahora con la sección "Arquitectura vigente al 2 de noviembre de 2026", que describe el sistema final y deja debajo el historial por sprint y ronda:

- **Componentes y recorrido de los datos:** web (React, Vite, React Router, TanStack Query), contratos compartidos (`packages/shared-types`), API NestJS y PostgreSQL con Prisma, más un ejemplo de escritura de punta a punta (bloqueo, versión esperada, inserción, conflicto).
- **Límites de acceso:** alcance de estudiante, docente y administrador; lectura de proyectos ajenos para docente y administrador; identidad separada del participante de Card Sorting.
- **Organización de la evidencia:** salas, equipos y proyectos; `UxArtifact` (Personas, Journey Maps, Momentos críticos); Card Sorting; Evaluación Heurística; informes JSON y PDF.
- **Ejecución y despliegue:** tabla de tres entornos (Compose de desarrollo, Compose productivo con Nginx, Vercel + Render + Neon) y `GET /api/health`.
- **Enlaces** a los tres ADR y a las fuentes de implementación (rutas, módulos, `schema.prisma`, Compose, `vercel.json`, `render.yaml`).

El archivo siguió editándose después del sprint (`b661219`, 23-11-2026, solo por cambios de fases posteriores).

## ADRs (L2)

Tres registros en `docs/adr/`, cada uno con estado, contexto, decisión y consecuencias:

| ADR | Decisión |
| --- | --- |
| [001 · Autenticación](../adr/001-autenticacion.md) | Dos recorridos separados. El equipo usa JWT firmado con `JWT_SECRET` en la cookie HttpOnly `evaluadorToken`, con CSRF (`x-csrf-token`) y Bearer opcional para clientes de la API. El participante usa otro JWT firmado con `JWT_PARTICIPANTE_SECRET`, guardado en `sessionStorage`, con estrategia y guard propios. |
| [002 · Bloqueo pesimista](../adr/002-bloqueo-pesimista.md) | Reserva temporal de la edición con `lockedById` y `lockedUntil` (5 min por defecto, máximo 30), adquirida con actualización condicional; si otra persona la tiene, HTTP 409. También se comprueba `expectedVersion` al guardar. |
| [003 · Versionado append-only](../adr/003-versionado-append-only.md) | Cada guardado inserta el contenido completo en una fila nueva (`artefactoLogicoId`, versión, autor, fecha); conflicto 409 con `expectedVersion`; unicidad `(artefactoLogicoId, version)`; borrado lógico con `deletedAt`. |

## Manual de usuario (L3)

[`docs/manual-de-usuario.md`](../manual-de-usuario.md) acompaña a una sala desde la creación de cuentas hasta la descarga del informe. Secciones: Acceso (contraseña o Google, selección de perspectiva), Estudiante (registrar evidencia en un proyecto), Docente (preparar una sala y revisar el trabajo), Administrador (dar acceso y comprobar permisos) y "Si algo impide continuar". Remite a los usuarios de seed de `docs/COMANDOS.md` para practicar en una instalación local.

## README y guía de comandos (L4)

- **README:** arranque nuevo en dos pasos (`docker compose up -d --build db shared-types backend`, comprobar `/api/health`, luego `docker compose up -d --wait`); verificación en `localhost:5173` y `localhost:5173/api/health`; el seed se ejecuta de forma explícita; `docker compose down` conserva los datos; `pnpm install --frozen-lockfile` y `pnpm build:shared` en el flujo sin Docker. Índice con enlaces a arquitectura, ADRs y manual.
- **`docs/COMANDOS.md`:** actualizado en el mismo PR (diagnóstico de primer arranque y usuarios de seed solo para desarrollo local).

## Pendientes y verificación

- [ ] Capítulo 4 (L5), 80 %: el manuscrito no está en el repo; confirmar dónde queda para el profesor.
- [ ] Acta de la reunión R12: está fuera del repo; indicar la fecha exacta.
- [ ] El backlog (L6) dice que `docs/ARCHITECTURE.md` se actualizó el 10-11; el historial de git solo muestra cambios en ese archivo el 02-11 (#75) y el 23-11 (#84). Aclarar a qué cambio se refiere.
- [ ] Las fechas de entrega del backlog (06-11-2026) son anteriores a algunas ediciones; el repo no registra las horas reales de cada actividad.
- [ ] Probar el arranque del README en una copia limpia para respaldar el criterio de L4 ("permite levantar el proyecto sin dudas"); este documento no lo verifica.
- [ ] Sumar los sprints 10 y 11 al índice del README, que hoy llega hasta el Sprint 9.
