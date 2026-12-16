# 🔬 Observatorio UX — Plataforma SaaS de Investigación UX

![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white)
![NestJS](https://img.shields.io/badge/NestJS-E0234E?style=for-the-badge&logo=nestjs&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![Prisma](https://img.shields.io/badge/Prisma-3982CE?style=for-the-badge&logo=Prisma&logoColor=white)

[![CI](https://github.com/tvasquezm/observatorio-ux/actions/workflows/ci.yml/badge.svg)](https://github.com/tvasquezm/observatorio-ux/actions/workflows/ci.yml)

Plataforma SaaS para la ejecución, gestión y análisis matemático de metodologías de investigación en Experiencia de Usuario (UX), desarrollada para el **Observatorio UX para la Inclusión Social** de la Universidad Tecnológica Metropolitana (UTEM).

Trabajo de título de **Ingeniería en Informática (UTEM)**. Centraliza en un solo lugar cinco metodologías de UX Research —Evaluación Heurística, Card Sorting, Perfil de Persona, Journey Map y Mapa de Momentos Críticos—, con autenticación por roles, gestión de proyectos y un modelo de datos pensado para el análisis, no solo el almacenamiento.

> **Estado:** en desarrollo activo. Los entregables técnicos de los Sprints 1–7 están implementados (incluye reportería PDF/JSON y prueba de carga k6) y sobre ellos se sumó el flujo completo de Evaluación Heurística. Los cambios recientes están en la sección *Unreleased* de [`CHANGELOG.md`](CHANGELOG.md); las reuniones y validaciones humanas pendientes se registran por separado. Antes de auditar o contribuir, revisa [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). Vulnerabilidades: [`SECURITY.md`](SECURITY.md).

## Tabla de contenidos

- [🔬 Observatorio UX — Plataforma SaaS de Investigación UX](#-observatorio-ux--plataforma-saas-de-investigación-ux)
  - [Tabla de contenidos](#tabla-de-contenidos)
  - [Sobre el proyecto](#sobre-el-proyecto)
  - [Funcionalidades](#funcionalidades)
    - [Técnicas de investigación](#técnicas-de-investigación)
    - [Evaluación heurística: flujo completo](#evaluación-heurística-flujo-completo)
    - [Gestión y administración](#gestión-y-administración)
  - [Arquitectura](#arquitectura)
  - [Modelo de datos](#modelo-de-datos)
  - [Stack tecnológico](#stack-tecnológico)
  - [Roles y acceso](#roles-y-acceso)
  - [Estructura del monorepo](#estructura-del-monorepo)
  - [Instalación y despliegue local](#instalación-y-despliegue-local)
    - [1. Clonar el repositorio](#1-clonar-el-repositorio)
    - [2. Configurar variables de entorno](#2-configurar-variables-de-entorno)
    - [3. Levantar todo con Docker Compose](#3-levantar-todo-con-docker-compose)
    - [Despliegue productivo](#despliegue-productivo)
  - [Testing](#testing)
  - [CI](#ci)
  - [Documentación adicional](#documentación-adicional)
  - [Licencia](#licencia)
  - [Autoría y contexto académico](#autoría-y-contexto-académico)

## Sobre el proyecto

Los equipos de investigación UX suelen trabajar con herramientas fragmentadas (hojas de cálculo, formularios sueltos, notas dispersas), lo que dificulta la trazabilidad y hace inviable un análisis matemático riguroso. Observatorio UX resuelve esto con un modelo de datos único y módulos de reportería comunes (exportación a PDF y JSON) para comparar evidencia entre sesiones y proyectos.

## Funcionalidades

### Técnicas de investigación

| Técnica | Qué permite |
| --- | --- |
| **Card Sorting** | Estudios abiertos, cerrados o híbridos con tarjetas y categorías. Los participantes responden por un enlace, sin cuenta y con consentimiento. Incluye vista de resultados y exportación CSV/PDF. |
| **Evaluación Heurística** | Recorrido completo con configuración, trabajo individual de expertos, consenso, informe y comparación entre evaluaciones. Ver la sección siguiente. Las evaluaciones anteriores al flujo nuevo se conservan en su propia sección. |
| **Perfil de Persona** | Personas con relación y rol en el servicio, características distintivas, evidencia, estado y observaciones de validación. |
| **Journey Map** | Etapas del recorrido de la persona usuaria, con acciones, emociones y oportunidades por etapa; se pueden crear y quitar etapas. |
| **Mapa de Momentos Críticos** | Incidentes positivos y negativos con causas y acciones, y una matriz accesible de impacto y frecuencia. |

Persona, Journey Map y Momentos Críticos se guardan como artefactos versionados con bloqueo de edición, para que dos personas no pisen el mismo trabajo (ver [Arquitectura](#arquitectura)).

### Evaluación heurística: flujo completo

- **Fases:** `BORRADOR → EN_EVALUACION → PENDIENTE_CONSENSO → CONSOLIDADA → FINALIZADA`. Iniciar fija la configuración; entregar no equivale a consolidar.
- **Roles:** el coordinador configura y cierra; de 1 a 5 expertos trabajan de forma independiente; los lectores autorizados solo ven el consolidado.
- **Biblioteca de metodologías:** Nielsen, Shneiderman, Tognazzini, Bastien y Scapin, Gerhardt-Powals, Hassan Montero y Martín Fernández (con su checklist web), Bertini et al. para móvil, WCAG 2.2, COGA 2021, Amershi et al. para interacción con IA y la Rúbrica UTEM. Cada criterio conserva su autor y fuente. Los originales son inmutables: se puede usar una copia completa, marcar criterios sueltos de una o varias metodologías, o empezar de cero, y guardar el resultado en tus metodologías.
- **Escalas:** Sí/No, cumplimiento de 1 a 5, severidad de Nielsen de 0 a 4, o una escala propia por metodología o por criterio.
- **Trabajo individual:** cada criterio se valora o se marca como no aplica con motivo; los hallazgos llevan severidad, prioridad y recomendación; las capturas admiten anotaciones (rectángulo, círculo, flecha, destacado y texto) sin perder la imagen original; hay autoguardado y protección del borrador.
- **Consenso manual:** se vinculan los hallazgos de origen, se aceptan o descartan con justificación y todos los expertos confirman la propuesta. Admite aspectos positivos, conclusión con recomendaciones finales y mejoras antes/después con capturas.
- **Informe y PDF:** el consolidado determina las métricas; una nueva revisión crea una evaluación independiente.
- **Comparación:** entre dos evaluaciones finalizadas del mismo producto, con vínculos y estados confirmados manualmente.

Diseño y decisiones: [`docs/superpowers/specs/2026-10-09-flujo-heuristica.md`](docs/superpowers/specs/2026-10-09-flujo-heuristica.md).

### Gestión y administración

- **Proyectos y miembros:** cada proyecto tiene miembros y puede vincularse a una sala. La eliminación es lógica.
- **Salas y equipos:** los docentes organizan estudiantes en salas y equipos; las salas eliminadas se recuperan desde su papelera (DOCENTE y ADMIN).
- **Participantes:** acceso sin cuenta, con consentimiento por proyecto; las invitaciones nominales con código siguen disponibles para estudios controlados.
- **Comentarios:** discusión sobre los artefactos de un proyecto.
- **Analítica:** vista por proyecto, restringida a DOCENTE y ADMIN.
- **Reportes:** exportación del proyecto a PDF y JSON (`GET /api/projects/:id/reports/pdf` y `/json`), con control de acceso.
- **Panel de administración (`/admin`, solo ADMIN):** cuentas y cambio de rol, CRUD de proyectos y resumen de sesiones por proyecto.
- **Privacidad:** política visible en `/privacidad`.

## Arquitectura

Monorepo con **arquitectura de slices verticales** (bajo acoplamiento, alta cohesión):

- `apps/backend/` — API RESTful en NestJS. `core/` = infraestructura transversal (acceso, caché, configuración, base de datos, decoradores, filtros, guards y pipes). `modules/` = un slice por dominio: `auth`, `users`, `projects`, `artifacts`, `salas`, `equipos`, `comments`, `reports` y `sessions` (con las metodologías `card-sorting`, `evaluacion-heuristica` —sesiones y analítica de las evaluaciones anteriores— y `heuristica-flujo` —el flujo completo—); **ninguna metodología importa código de otra**.
- `apps/frontend/` — SPA en React. `shared/` = UI base y hooks globales. `features/` = lógica e interfaces por dominio (`admin`, `auth`, `card-sorting`, `comments`, `equipos`, `evaluacion-heuristica`, `heuristica-flujo`, `journey-map`, `legal`, `momentos-criticos`, `onboarding`, `persona`, `projects`, `reports`, `salas`), en espejo con `modules/` del backend.
- `packages/shared-types/` — contratos DTO y validación compartidos entre ambos.

La interfaz usa CSS propio, con las variables de diseño (color primario teal) en `apps/frontend/src/styles/theme.css`.

> Los recursos de un proyecto cuelgan de `/api/projects/:id/...` (`artifacts`, `comments`, `reports` y `evaluacion-heuristica`); `auth`, `users`, `salas` (con sus `equipos`) y `card-sorting` tienen su propio prefijo. En `projects` y `artifacts` se eliminaron los alias en español y quedó un solo idioma. Ver `docs/ARCHITECTURE.md` §5.

## Modelo de datos

PostgreSQL con Prisma; el esquema y las migraciones están en `apps/backend/prisma/`.

| Dominio | Modelos |
| --- | --- |
| Núcleo | `Proyecto`, `ProyectoMiembro`, `Usuario` (roles `ESTUDIANTE`, `DOCENTE`, `ADMIN`) |
| Participación | `Participante`, `Consentimiento` |
| Organización | `Sala`, `SalaEstudiante`, `Equipo`, `EquipoMiembro` |
| Sesiones | `ResearchSession` (Card Sorting y evaluaciones heurísticas anteriores), `EvidenciaHeuristica` |
| Card Sorting | `Card`, `Category`, `CardGrouping`, `CardSortingQuestion`, `CardSortingAnswer` (tipos `ABIERTO`, `CERRADO`, `HIBRIDO`) |
| Artefactos | `UxArtifact`: un solo modelo para `PERSONA`, `JOURNEY_MAP` y `MOMENTOS_CRITICOS`, con contenido JSON y versionado append-only |
| Flujo heurístico | `EvaluacionHeuristicaCompleta`, `MetodologiaHeuristica`, `EvidenciaHeuristicaCompleta` |
| Comentarios | `Comentario` |

El flujo heurístico nuevo usa tablas propias y no modifica los resultados de `ResearchSession`.

## Stack tecnológico

- **Runtime:** Node.js ≥ 24, pnpm 10.34.5 (monorepo), TypeScript 5.9
- **Backend:** NestJS 12 (ESM), Prisma 7 (generador `prisma-client` + adapter `@prisma/adapter-pg`), PostgreSQL, validación con `class-validator` y Zod 4, Swagger
- **Frontend:** React 18 (Vite 8), React Router 7, Zustand, TanStack Query, CSS propio (`src/styles/theme.css`), `pdfmake` para exportar PDF
- **Concurrencia:** bloqueo pesimista con TTL para edición de artefactos (`POST`/`DELETE .../artifacts/:id/lock`) + constraints a nivel de base de datos
- **Infra:** Docker Compose para desarrollo y despliegue productivo con Nginx como reverse proxy
- **Reportería:** PDF por proyecto + exportación JSON, con control de acceso
- **Pruebas:** Jest 30 (backend), Vitest 4 (frontend), Playwright (E2E escritorio y móvil) y k6 (carga del flujo de participantes, rampa hasta 200 VUs)

## Roles y acceso

- **ADMIN, DOCENTE y ESTUDIANTE:** cuentas con autenticación y control de permisos por rol. El primer administrador se crea con `pnpm --filter backend run bootstrap:admin`.
- **Salas y equipos:** los docentes organizan estudiantes en salas (con período y fechas) y, opcionalmente, en equipos. Los proyectos pueden vincularse a una sala.
- **Participantes:** acceden a las sesiones (p. ej. Card Sorting) sin cuenta, con consentimiento y límite de acceso por proyecto.
- **Comentarios:** discusión sobre los artefactos de un proyecto.

El detalle de permisos está en [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) y [`docs/sprints/sprint4-auth-roles.md`](docs/sprints/sprint4-auth-roles.md).

## Estructura del monorepo

```
observatorio-ux/
├── apps/
│   ├── backend/                 # API RESTful (NestJS 12, ESM)
│   │   ├── prisma/              # Esquema, migraciones, seeds y bootstrap-admin
│   │   ├── prisma.config.ts     # Configuración de Prisma 7
│   │   └── src/{core,modules}/  # Infra transversal + slices de dominio
│   │       └── generated/       # Cliente de Prisma (se genera; no se versiona)
│   └── frontend/                # Cliente SPA (React)
│       └── src/{features,layouts,pages,shared}/
├── packages/shared-types/       # Contratos DTO compartidos Frontend/Backend
├── tests/{e2e,load}/            # Playwright (E2E) y k6 (carga)
├── deploy/nginx/                # Configuración del proxy productivo
├── postman/                     # Colecciones Postman para pruebas manuales
├── docs/                        # Documentación técnica y académica
├── SECURITY.md                  # Política de seguridad
└── CHANGELOG.md
```

## Instalación y despliegue local

Guía detallada del backend en [`docs/BACKEND.md`](docs/BACKEND.md).

**Requisitos:** Docker + Docker Compose, Git. Para correr sin Docker: Node.js ≥ 24, pnpm 10.34.5 y PostgreSQL 15+.

### 1. Clonar el repositorio

```bash
git clone https://github.com/tvasquezm/observatorio-ux.git
cd observatorio-ux
```

### 2. Configurar variables de entorno

Copia el archivo de ejemplo de la **raíz del proyecto** a `.env` (es el que lee Docker Compose vía `env_file`):

```bash
cp env.example .env
```

Los valores por defecto ya funcionan para desarrollo local con Docker (incluye `DATABASE_URL` apuntando al servicio `db` interno) — no necesitas editar nada para el primer arranque. `NODE_ENV=development` viene seteado explícito a propósito: sin esa variable la aplicación no arranca (ver `docs/ARCHITECTURE.md` sobre por qué se decidió así).

> ⚠️ No confundir con `apps/backend/.env.example` ni `apps/frontend/.env.example` — esos son solo para quien corra esos servicios de forma individual fuera de Docker.

### 3. Levantar todo con Docker Compose

En una instalación nueva, inicia primero la base, los tipos compartidos y la API:

```sh
docker compose up -d --build db shared-types backend
```

Espera a que `http://localhost:3000/api/health` devuelva `"status":"ok"`. En la primera ejecución se instalan dependencias, se aplican migraciones y se compila el backend. Luego incorpora el frontend:

```sh
docker compose up -d --wait
docker compose ps
```

Si la API demora en responder o Compose indica `unhealthy`, consulta el [diagnóstico de primer arranque](docs/COMANDOS.md#primer-arranque-lento).

Después de un `git pull` que cambie dependencias (`pnpm-lock.yaml`), basta `docker compose up`: cada servicio detecta el cambio al arrancar y reinstala solo lo suyo. Si un `node_modules` sigue inconsistente, ejecuta `docker compose down` y luego `docker compose up --build -V` para recrear los volúmenes de dependencias.

- Backend: `http://localhost:3000/api` (Swagger en `/api/docs`)
- Frontend: `http://localhost:5173`

Comprueba que el navegador abre `http://localhost:5173` y que `http://localhost:5173/api/health` devuelve `"status":"ok"`. Esta segunda dirección prueba también la conexión de Vite con la API. Si el arranque falla, revisa `docker compose logs --tail=80 backend frontend shared-types db`.

Para entrar **por primera vez en una base local de demostración**, ejecuta `docker compose exec backend pnpm --filter backend seed` y utiliza una de las [cuentas de ejemplo](docs/COMANDOS.md#usuarios-de-seed-solo-desarrollo-local). El seed puede restablecer datos y cuentas demo. En los arranques siguientes basta con `docker compose up -d --wait`.

Para detener los servicios y conservar tus proyectos:

```bash
docker compose down
```

<details>
<summary>Alternativa sin Docker (Node.js 24+, pnpm 10.34.5, PostgreSQL 15+ local)</summary>

```bash
pnpm install --frozen-lockfile
pnpm build:shared

# Solo en una instalación nueva: ajusta DATABASE_URL a tu PostgreSQL local
cp apps/backend/.env.example apps/backend/.env

# Genera el cliente de Prisma en apps/backend/src/generated/prisma (no se versiona;
# hay que regenerarlo tras clonar y tras cambiar schema.prisma)
pnpm --filter backend exec prisma generate

# Aplica migraciones (usa "migrate deploy", no "migrate dev", para replicar el mismo comportamiento que Docker)
pnpm --filter backend exec prisma migrate deploy

# Datos demo (ver docs/BACKEND.md); solo en desarrollo
pnpm --filter backend run seed

# Backend (http://localhost:3000/api)
pnpm --filter backend start:dev

# Frontend (http://localhost:5173), en otra terminal
pnpm --filter frontend dev
```
</details>

### Despliegue productivo

El stack productivo sirve frontend y API desde un único puerto y no ejecuta
datos demo. La guía completa está en
[`docs/sprints/sprint6-despliegue.md`](docs/sprints/sprint6-despliegue.md).

```bash
cp env.production.example .env.production
# Reemplazar secretos, contraseña, DATABASE_URL y CORS_ORIGIN.
docker compose --env-file .env.production -f docker-compose.production.yml up -d --build --wait --wait-timeout 180
```

Con el puerto predeterminado, la aplicación queda en `http://localhost:8080`.
Para publicación real se requiere HTTPS delante de Nginx.

## Testing

```bash
pnpm --filter backend test        # pruebas unitarias del backend
pnpm --filter frontend test       # componentes, hooks y permisos del frontend
pnpm -r test                      # corre las pruebas de todos los workspaces
```

Las pruebas E2E cubren, en `tests/e2e/`:

- Card Sorting sin confundir evaluador y participante.
- El recorrido `login → proyecto → 5 técnicas`.
- La restricción de Analítica para estudiantes.
- El panel y las cuentas administrativas, solo para ADMIN.
- Crear, leer y editar un momento crítico contra la API real.
- La ausencia de desbordamiento en escritorio (1440×900) y móvil táctil (390×844).

Para ejecutarlas:

```bash
docker compose up -d db           # Playwright prepara migraciones y seed
# Solo la primera vez: crea la base aislada que usa el recorrido E2E
docker compose exec db psql -U postgres -d postgres -c "CREATE DATABASE observatorio_ux_e2e"
pnpm exec playwright install chromium  # solo la primera vez
pnpm test:e2e                     # escritorio + móvil
pnpm test:e2e:mobile              # solo viewport móvil
pnpm test:e2e:desktop             # solo escritorio
```

Playwright usa por defecto los puertos 5174/3001 y la base `observatorio_ux_e2e`.
Si se configuran `E2E_BASE_URL` y `E2E_BACKEND_URL`, puede reutilizar servidores de prueba existentes. El seed exige una base cuyo nombre termine en `_e2e` o `_test`.
En CI levanta ambos servicios, ejecuta las pruebas y conserva capturas, video y
trace cuando hay una falla.

## CI

Cada `push` a `main` y cada Pull Request disparan un workflow de GitHub
Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) con tres jobs:

- `dependency-audit`: `pnpm audit --audit-level high`.
- `build-and-test`: contra un Postgres real, build de `shared-types`, `prisma generate` + `migrate deploy`, validación de scripts de arranque, tests del backend y frontend, build del frontend y E2E responsive (escritorio + móvil).
- `deployment-smoke`: construye y levanta el stack productivo desde cero y verifica frontend, proxy y API.

Dependabot ignora los saltos mayores de `@nestjs/*`; esos se hacen por fases ([`.github/dependabot.yml`](.github/dependabot.yml)). No requiere ninguna acción manual — se ve en la pestaña
**Actions** del repo, o como check ✅/❌ directo en la página del Pull Request.
Si falla, el log de cada paso está ahí mismo.

## Documentación adicional

**Logs maestros** (ver `docs/sprints/GUIA-IA-DOCUMENTACION.md` para el criterio de cuándo actualizar cada uno):
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — decisiones de arquitectura por sprint, mecanismos (versionado append-only, bloqueo pesimista), y hallazgos/correcciones de auditoría técnica
- [`docs/AUDIT_LOG.md`](docs/AUDIT_LOG.md) — tabla de hallazgos de auditoría/bugs y su corrección
- [`docs/CAMBIOS.md`](docs/CAMBIOS.md) — changelog granular, archivo por archivo modificado

**Guías de referencia:**

- [Arquitectura vigente](docs/ARCHITECTURE.md) y decisiones sobre [autenticación](docs/adr/001-autenticacion.md), [bloqueo de edición](docs/adr/002-bloqueo-pesimista.md) y [versionado de artefactos](docs/adr/003-versionado-append-only.md).
- [Manual de usuario](docs/manual-de-usuario.md) — recorridos de estudiante, docente y administrador.

- [`docs/integracion-card-sorting-momentos-criticos.md`](docs/integracion-card-sorting-momentos-criticos.md) — comparación de los PR #27/#28, unificación de Card Sorting, mejoras de Momentos Críticos y verificaciones
- [`docs/superpowers/specs/2026-10-09-flujo-heuristica.md`](docs/superpowers/specs/2026-10-09-flujo-heuristica.md) — diseño del flujo completo de Evaluación Heurística
- [`docs/superpowers/plans/2026-10-09-flujo-heuristica.md`](docs/superpowers/plans/2026-10-09-flujo-heuristica.md) — plan de implementación del flujo
- [`docs/superpowers/plans/2026-10-09-heuristica-api.md`](docs/superpowers/plans/2026-10-09-heuristica-api.md) — contrato de integración y API del flujo
- [`docs/BACKEND.md`](docs/BACKEND.md) — guía de arranque del backend y flujo completo de autenticación/artefactos
- [`docs/ONBOARDING-FRONTEND.md`](docs/ONBOARDING-FRONTEND.md) — guía de arranque para `apps/frontend`
- [`docs/COMANDOS.md`](docs/COMANDOS.md) — referencia rápida de todos los comandos del proyecto
- [`docs/comandos-backend.md`](docs/comandos-backend.md) — flujo de backend sin Docker (Node/pnpm local)
- [`docs/Guia_Prueba_E2E_Card_Sorting_Participantes.md`](docs/Guia_Prueba_E2E_Card_Sorting_Participantes.md) — prueba E2E de Card Sorting con participantes
- [`docs/deuda-tecnica-heuristica.md`](docs/deuda-tecnica-heuristica.md) — registro histórico de deuda técnica del módulo de Evaluación Heurística (03/08/2026) — la mayoría de esos ítems ya están resueltos, revisar `ARCHITECTURE.md` para el estado vigente
- [`docs/PLAN_AJUSTES.md`](docs/PLAN_AJUSTES.md) — plan de ajustes por fases (salas, equipos, comentarios, permisos, módulo admin) y su bitácora
- [`docs/deuda-tecnica.md`](docs/deuda-tecnica.md) — deuda técnica vigente
- [`docs/UX_UI_IMPROVEMENTS.md`](docs/UX_UI_IMPROVEMENTS.md) — mejoras de UX/UI
- [`docs/retroalimentacion-profesores.md`](docs/retroalimentacion-profesores.md) — retroalimentación de profesores
- [`docs/CAMBIOS-Y-VERIFICACION.md`](docs/CAMBIOS-Y-VERIFICACION.md) — cambios y verificaciones
- [`docs/dudas-profesor.md`](docs/dudas-profesor.md) — dudas y pendientes que dependen de información que solo puede confirmar el profesor (incluye D7 y R4)

**Registros por sprint** (`docs/sprints/`):
- [`docs/sprints/GUIA-IA-DOCUMENTACION.md`](docs/sprints/GUIA-IA-DOCUMENTACION.md) — convenciones para asistentes de IA (nomenclatura, vocabulario técnico, qué doc actualizar)
- [`docs/sprints/sprint3-herramientas-ux.md`](docs/sprints/sprint3-herramientas-ux.md) — Sprint 3, Persona/Journey Map/Momentos Críticos
- [`docs/sprints/sprint4-auth-roles.md`](docs/sprints/sprint4-auth-roles.md) — Sprint 4, roles + segregación de auth
- [`docs/sprints/sprint4-referencias-marco-teorico.md`](docs/sprints/sprint4-referencias-marco-teorico.md) — referencias complementarias y texto puente para el capítulo 2
- [`docs/sprints/sprint5-panel-administrativo.md`](docs/sprints/sprint5-panel-administrativo.md) — alcance, decisiones y estado verificable del panel administrativo
- [`docs/sprints/sprint5-pauta-evaluacion-usabilidad.md`](docs/sprints/sprint5-pauta-evaluacion-usabilidad.md) — pauta borrador lista para revisión del profesor
- [`docs/sprints/sprint6-despliegue.md`](docs/sprints/sprint6-despliegue.md) — despliegue productivo reproducible, operación y estado F1–F8/R6
- [`docs/sprints/sprint7.md`](docs/sprints/sprint7.md) — exportación PDF/JSON por proyecto, datos incluidos y permisos
- [`docs/sprints/sprint8.md`](docs/sprints/sprint8.md) — pruebas automatizadas y requisitos para ejecutar la carga con k6
- [`docs/sprints/sprint9.md`](docs/sprints/sprint9.md) — registro de incidencias y verificaciones
- [`docs/sprints/sprint12.md`](docs/sprints/sprint12.md) — documentación técnica, manual de usuario y ADRs
- [`docs/sprints/remediacion-auditoria-2026-09-24.md`](docs/sprints/remediacion-auditoria-2026-09-24.md) — plan de remediación de la auditoría del 24/09/2026

- [`postman/`](postman/) — colecciones Postman por módulo (token de prueba vía `/auth/test-token`, deshabilitado automáticamente cuando `NODE_ENV=production`)

## Licencia

Sin licencia declarada aún (por defecto, todos los derechos reservados). Pendiente de definición como equipo.

## Autoría y contexto académico

- **Autores:** Dreller, Nicolás Exequiel · Gómez Moya, Benjamín Alberto · Vásquez Madrid, Tomás Nelson
- **Profesor guía:** Méndez Sánchez, Ronald Enrique
- **Institución:** UTEM — Facultad de Ingeniería, Escuela de Informática y Computación
- **Contexto:** Trabajo de título para el Observatorio UX para la Inclusión Social, Santiago, Chile (marzo–diciembre 2026)
