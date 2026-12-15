-- 065: Pack de Energía (Analítica + Minería) asignable por plan.
--
-- Antes `core.analyses` era always-on: todas las empresas veían Analítica y
-- Minería. Ahora son módulos de pack y llegan por plan, igual que Construcción:
--
--   energy.analytics  Analítica (reemplaza a core.analyses, mismos datos)
--   energy.mining     Minería de datos (depende de energy.analytics)
--
-- Para no cambiar nada a las empresas actuales, el plan `core` incluye ambos.
-- Se crea el plan `energy` (solo Energía + plataforma) y se asigna a
-- RLH Enterprise, que debe ver únicamente Analítica y Minería.
--
-- Los permisos `core.analyses.*` no cambian (no se toca la lógica del módulo).

-- 1. Catálogo -------------------------------------------------------------

INSERT INTO public.modules (code, name, vertical, version, is_core, status) VALUES
    ('energy.analytics', 'Analítica',        'energy', '1.0.0', false, 'active'),
    ('energy.mining',    'Minería de datos', 'energy', '1.0.0', false, 'active')
ON CONFLICT (code) DO UPDATE SET
    name = EXCLUDED.name,
    vertical = EXCLUDED.vertical,
    is_core = EXCLUDED.is_core,
    status = EXCLUDED.status;

INSERT INTO public.module_dependencies (module_code, depends_on_module_code)
VALUES ('energy.mining', 'energy.analytics')
ON CONFLICT DO NOTHING;

-- 2. core.analyses -> energy.analytics (conserva límites, consumo y overrides)

INSERT INTO public.plan_modules (plan_id, module_code)
SELECT plan_id, 'energy.analytics'
FROM public.plan_modules
WHERE module_code = 'core.analyses'
ON CONFLICT DO NOTHING;

INSERT INTO public.plan_limits
    (plan_id, module_code, feature_code, limit_value, period, is_hard, limit_kind)
SELECT plan_id, 'energy.analytics', feature_code, limit_value, period, is_hard, limit_kind
FROM public.plan_limits
WHERE module_code = 'core.analyses'
ON CONFLICT (plan_id, module_code, feature_code) DO NOTHING;

INSERT INTO public.usage_counters
    (company_id, module_code, feature_code, period_start, used, updated_at)
SELECT company_id, 'energy.analytics', feature_code, period_start, used, updated_at
FROM public.usage_counters
WHERE module_code = 'core.analyses'
ON CONFLICT (company_id, module_code, feature_code, period_start)
DO UPDATE SET used = public.usage_counters.used + EXCLUDED.used;

UPDATE public.company_entitlements c
SET module_code = 'energy.analytics'
WHERE c.module_code = 'core.analyses'
  AND NOT EXISTS (
    SELECT 1 FROM public.company_entitlements e
    WHERE e.company_id = c.company_id
      AND e.module_code = 'energy.analytics'
      AND e.feature_code = c.feature_code
  );

UPDATE public.company_modules c
SET module_code = 'energy.analytics'
WHERE c.module_code = 'core.analyses'
  AND NOT EXISTS (
    SELECT 1 FROM public.company_modules e
    WHERE e.company_id = c.company_id AND e.module_code = 'energy.analytics'
  );

UPDATE public.documents SET module_code = 'energy.analytics'
WHERE module_code = 'core.analyses';

UPDATE public.ai_tools SET module_code = 'energy.analytics'
WHERE module_code = 'core.analyses';

-- Las filas que quedaron con el código viejo se borran en cascada.
DELETE FROM public.modules WHERE code = 'core.analyses';

-- 3. Plan core: conserva Analítica y Minería para las empresas existentes ---

INSERT INTO public.plan_modules (plan_id, module_code)
SELECT p.id, m.code
FROM public.plans p
CROSS JOIN (VALUES ('energy.analytics'), ('energy.mining')) AS m(code)
WHERE p.code = 'core'
ON CONFLICT DO NOTHING;

-- 4. Permiso de Minería ----------------------------------------------------
--
-- Antes Minería usaba `core.analyses.read`. Todo rol que ya podía ver
-- Analítica recibe el nuevo permiso para no quitar acceso a nadie.

INSERT INTO public.permissions (code, module, name) VALUES
    ('energy.mining.read', 'mining', 'Ver minería de datos (focos críticos y segmentación)')
ON CONFLICT (code) DO UPDATE SET
    module = EXCLUDED.module,
    name = EXCLUDED.name;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT DISTINCT rp.role_id, mining.id
FROM public.role_permissions rp
JOIN public.permissions p ON p.id = rp.permission_id
CROSS JOIN public.permissions mining
WHERE p.code IN ('core.analyses.read', 'analyses:read')
  AND mining.code = 'energy.mining.read'
ON CONFLICT DO NOTHING;

-- 5. Plan "Energía": plataforma + Analítica + Minería ----------------------

INSERT INTO public.plans (code, name, trial_days, billing_interval, price, currency_code)
VALUES ('energy', 'Energía · Analítica y Minería', 14, 'month', 0, 'COP')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.plan_modules (plan_id, module_code)
SELECT p.id, m.code
FROM public.plans p
CROSS JOIN public.modules m
WHERE p.code = 'energy'
  AND (m.is_core = true OR m.code IN ('energy.analytics', 'energy.mining'))
ON CONFLICT DO NOTHING;

-- Mismos límites que core para los módulos del plan.
INSERT INTO public.plan_limits
    (plan_id, module_code, feature_code, limit_value, period, is_hard, limit_kind)
SELECT energy.id, l.module_code, l.feature_code, l.limit_value, l.period, l.is_hard, l.limit_kind
FROM public.plan_limits l
JOIN public.plans core ON core.id = l.plan_id AND core.code = 'core'
CROSS JOIN public.plans energy
WHERE energy.code = 'energy'
  AND EXISTS (
    SELECT 1 FROM public.plan_modules pm
    WHERE pm.plan_id = energy.id AND pm.module_code = l.module_code
  )
ON CONFLICT (plan_id, module_code, feature_code) DO NOTHING;

-- 6. RLH Enterprise -> plan "Energía" --------------------------------------
--
-- Solo si la empresa existe (en una base nueva no hace nada). La suscripción
-- vigente cambia de plan (como en el admin de Planes); ningún dato se borra. Los packs que
-- tuviera activados de forma explícita quedan `disabled` para que no sigan
-- visibles en solo lectura.

DO $$
DECLARE
    v_company_id uuid;
    v_plan_id    uuid;
BEGIN
    SELECT id INTO v_company_id
    FROM public.companies
    WHERE deleted_at IS NULL
      AND (name ILIKE 'RLH Enterprise%' OR slug ILIKE 'rlh-enterprise%')
    ORDER BY created_at
    LIMIT 1;

    IF v_company_id IS NULL THEN
        RAISE NOTICE '065: RLH Enterprise no existe; asígnale el plan "energy" desde Planes.';
        RETURN;
    END IF;

    SELECT id INTO v_plan_id FROM public.plans WHERE code = 'energy';

    -- Igual que PlanRepository.assignSubscription: reemplaza la vigente.
    UPDATE public.subscriptions
    SET plan_id = v_plan_id, status = 'active',
        current_period_start = now(), current_period_end = NULL
    WHERE company_id = v_company_id
      AND status IN ('trialing', 'active', 'past_due');

    IF NOT FOUND THEN
        INSERT INTO public.subscriptions (company_id, plan_id, status, current_period_start)
        VALUES (v_company_id, v_plan_id, 'active', now());
    END IF;

    UPDATE public.company_modules cm
    SET status = 'disabled', disabled_at = now()
    WHERE cm.company_id = v_company_id
      AND cm.status <> 'disabled'
      AND NOT EXISTS (
        SELECT 1 FROM public.plan_modules pm
        WHERE pm.plan_id = v_plan_id AND pm.module_code = cm.module_code
      );
END $$;
