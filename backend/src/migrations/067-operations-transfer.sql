-- 067: Centro de importación y exportación.
--
-- 1. `operations.params`: parámetros con los que se pidió la operación
--    (filtros, columnas, modo de importación, archivo original). Permiten
--    repetir una exportación y explicar qué se importó.
-- 2. `operations.progress`: avance de una importación ({processed, total}).
-- 3. `invitation_branches`: sedes que recibirá el miembro al aceptar la
--    invitación (la importación de miembros puede asignarlas de una vez).

ALTER TABLE public.operations ADD COLUMN IF NOT EXISTS params jsonb;
ALTER TABLE public.operations ADD COLUMN IF NOT EXISTS progress jsonb;

CREATE TABLE IF NOT EXISTS public.invitation_branches (
    company_id    uuid NOT NULL,
    invitation_id uuid NOT NULL,
    branch_id     uuid NOT NULL,
    PRIMARY KEY (company_id, invitation_id, branch_id),
    FOREIGN KEY (company_id, invitation_id)
        REFERENCES public.invitations (company_id, id) ON DELETE CASCADE,
    FOREIGN KEY (company_id, branch_id)
        REFERENCES public.branches (company_id, id) ON DELETE CASCADE
);

ALTER TABLE public.invitation_branches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS invitation_branches_tenant_isolation ON public.invitation_branches;
CREATE POLICY invitation_branches_tenant_isolation ON public.invitation_branches
    USING (
        company_id = NULLIF(current_setting('app.company_id', true), '')::uuid
    )
    WITH CHECK (
        company_id = NULLIF(current_setting('app.company_id', true), '')::uuid
    );
