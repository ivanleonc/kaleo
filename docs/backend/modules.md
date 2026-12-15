# Module registry

> **Estado:** registrado y sincronizado desde manifests en código.
> Los módulos `core.*` son always-on; los packs se habilitan por empresa.

## Modelo

| Tabla | Uso |
|---|---|
| `modules` | Catálogo de módulos (`code`, `name`, `vertical`, `version`, `is_core`, `status`) |
| `module_dependencies` | Dependencias declaradas entre módulos |
| `company_modules` | Habilitación explícita por empresa (`enabled`, `trial`, `read_only`, `disabled`) |

Reglas:

- `core.*` siempre está habilitado y no necesita fila en `company_modules`.
- Un módulo shared/pack aparece si está incluido en el plan (salvo que tenga
  fila `disabled`) o si tiene fila `enabled`, `trial` o `read_only` aunque haya
  salido del plan. `shared.documents`, `shared.parties` y `shared.catalog` se
  incluyen hoy en el plan core.
- Analítica y Minería son packs de la vertical `energy` (`energy.analytics`,
  `energy.mining`) desde la migración 065; antes Analítica era `core.analyses`.
- Un módulo `core.*` no puede depender de un pack.
- Los ciclos de dependencias se rechazan al arrancar.
- `modules` y `module_dependencies` son catálogo global de solo lectura para `kaleo_app`.
- `company_modules` tiene RLS por `company_id`.

## Manifests

Código fuente: `backend/src/kernel/modules/module-manifests.ts`.

Cada manifest declara:

- `code`, `name`, `version`, `vertical`, `isCore`
- `dependsOn`
- `permissions`
- `routes` (path, nombre, título, permiso, icono, orden)
- `onboarding` opcional (pasos recomendados del pack)
- `featureFlags` opcional

Al iniciar, `ModuleRegistryService`:

1. Valida códigos, dependencias, ciclos y la regla core→pack.
2. Hace upsert de `modules` y `module_dependencies` con el DataSource `auth`.
3. Registra en logs cuántos módulos sincronizó.

## Endpoints

```http
GET /api/modules
GET /api/modules/available
PUT /api/modules/:code/selection
x-company-id: <uuid>
Authorization: Bearer <token>
```

- `GET /modules` devuelve solo módulos habilitados (sidebar/router).
- `GET /modules/available` incluye módulos del plan desactivados; lo usa el
  onboarding para poder reactivarlos.
- `PUT /modules/:code/selection` activa/desactiva un módulo shared/pack incluido
  en el plan. Requiere `core.company.update`; los `core.*` no se pueden tocar.

Devuelve los manifests habilitados con su estado:

```json
{
  "success": true,
  "data": [
    {
      "code": "core.users",
      "name": "Usuarios y miembros",
      "version": "1.0.0",
      "vertical": null,
      "isCore": true,
      "dependsOn": [],
      "permissions": ["core.users.read", "..."],
      "routes": [
        {
          "path": "/members",
          "name": "Members",
          "title": "Equipo",
          "permission": "core.users.read",
          "icon": "users",
          "order": 30
        }
      ],
      "status": "enabled"
    }
  ]
}
```

## Habilitar/deshabilitar

Solo super-admin:

```http
PUT /api/modules/:code
x-company-id: <uuid>
Authorization: Bearer <token>

{ "enabled": true }
```

Reglas:

- Los `core.*` no se pueden deshabilitar.
- Al habilitar, todas las dependencias deben estar habilitadas.
- Al deshabilitar, no debe haber módulos activos que dependan de él.
- La escritura queda auditada.

`GET /api/modules/catalog` devuelve todos los manifests (super-admin).

## Configuración por módulo

Super-admin:

```http
GET /api/modules/:code/config
PUT /api/modules/:code/config
x-company-id: <uuid>

{ "config": { "threshold": 10 } }
```

- Se guarda en `company_modules.config` (JSONB).
- Los `core.*` siempre permiten configuración.
- Un pack/shared debe estar habilitado antes de configurarse.
- La escritura queda auditada.
- La UI de administración de módulos incluye un editor JSON por módulo.

## Asignar módulos a una empresa

Tres capas, de lo comercial a lo operativo:

| Capa | Dónde | Qué decide |
|---|---|---|
| **Plan** | Super-admin → Planes | Paquete de módulos (ej. `energy` = Analítica + Minería). Se asigna a la empresa. |
| **Selección** | Super-admin → Módulos | Dentro del plan, activar o desactivar módulos para esa empresa. |
| **Roles y permisos** | Empresa → Roles | Qué puede hacer cada persona dentro de los módulos activos. |

- **Módulos** (`/companies/:id/modules`) agrupa el catálogo por línea de negocio
  (Energía, Construcción, Comercio…, Compartidos, Plataforma), muestra el plan
  asignado y permite cambiarlo con una vista previa de los módulos que se
  habilitan o dejan de estar disponibles.
- Un módulo fuera del plan aparece como “No incluido” y no se puede activar
  desde ahí: se cambia de plan o se agrega al plan.
- `GET /api/permissions` con `x-company-id` anota cada permiso con su módulo y
  `available`. El editor de roles solo ofrece permisos de módulos asignados.
- En backend, `@UseGuards(ModuleAccessGuard)` + `@RequireModule('<code>')`
  bloquea un controlador cuando la empresa no tiene el módulo
  (`403 MODULE_NOT_ENABLED`). Analítica ya lo usa.

Para una empresa nueva con una combinación propia de módulos: crea un plan con
esos módulos y asígnaselo. Las dependencias se marcan solas en el editor de planes.

## Frontend shell

- `useModulesStore` carga `GET /api/modules` al cambiar de empresa en `AuthenticatedLayout`.
- El sidebar agrupa por secciones: Panel → líneas de negocio → Compartidos →
  Administración (core). La agrupación vive en `utils/module-catalog.ts`.
- Si hay más de una línea de negocio, aparece un selector para filtrarlas.
- Las rutas llevan `meta.moduleCode`; el router bloquea módulos de pack/shared no habilitados.
- Los `core.*` pasan siempre, incluso antes de que termine la carga.
- Super-admin: `/companies/:companyId/modules` permite activar/desactivar packs.
- En Ajustes aparece el botón “Módulos” solo para super-admin.

## Agregar un módulo

1. Añadir el manifest en `module-manifests.ts` con su `vertical` (si la
   vertical es nueva, agregarla a `ModuleVertical` y a `utils/module-catalog.ts`).
2. Declarar sus dependencias y permisos (los permisos deben compartir prefijo
   `<dominio>.<recurso>` para que el editor de roles los asocie al módulo).
3. Migración: fila en `modules` y, si aplica, en `plan_modules` de los planes
   que lo venden.
4. Proteger el controlador con `ModuleAccessGuard` + `@RequireModule`.
5. Ruta del frontend con `meta.moduleCode`.
6. Test de validación: dependencia faltante, ciclo o core→pack debe fallar.

## Despliegue

Aplicar `040-module-registry.sql` **antes** de desplegar este backend: el
servicio sincroniza el catálogo al arrancar y falla si las tablas no existen.

La migración es aditiva; el backend anterior sigue funcionando si se aplica
primero.
