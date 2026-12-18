-- =============================================================================
-- TERAVIX — Supabase Row Level Security (RLS) & Multi-Tenant Isolation Policies
-- =============================================================================
-- Security Rules Followed:
-- 1. Never trust user_metadata in JWTs; resolve tenant membership via auth.uid()
--    against public.users (or app_metadata).
-- 2. Never use deprecated auth.role(); always specify TO authenticated.
-- 3. Every UPDATE policy specifies both USING and WITH CHECK.
-- 4. Helper lookup functions live in private schema (not exposed via Data API).
-- =============================================================================

CREATE SCHEMA IF NOT EXISTS private;

-- Resolve current authenticated user's organization_id safely
CREATE OR REPLACE FUNCTION private.current_org_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT u.organization_id
    FROM public.users u
    WHERE u.auth_user_id = (SELECT auth.uid())
      AND u.is_active = true
    LIMIT 1;
$$;

-- Resolve current authenticated user's role safely
CREATE OR REPLACE FUNCTION private.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT u.role
    FROM public.users u
    WHERE u.auth_user_id = (SELECT auth.uid())
      AND u.is_active = true
    LIMIT 1;
$$;

REVOKE ALL ON FUNCTION private.current_org_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION private.current_user_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.current_org_id() TO authenticated;
GRANT EXECUTE ON FUNCTION private.current_user_role() TO authenticated;

-- Enable RLS on all 15 tables
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commodities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monitoring_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plantations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monitoring_areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.satellite_scenes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.satellite_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vegetation_indices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vegetation_observations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.change_detection_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.change_detection_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monitoring_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Reference Tables: readable by all authenticated users
CREATE POLICY "commodities_read_authenticated" ON public.commodities
    FOR SELECT TO authenticated USING (true);

CREATE POLICY "vegetation_indices_read_authenticated" ON public.vegetation_indices
    FOR SELECT TO authenticated USING (true);

-- Organizations: members can read own org; OWNER/ADMIN can update own org
CREATE POLICY "orgs_select_own" ON public.organizations
    FOR SELECT TO authenticated
    USING (id = (SELECT private.current_org_id()));

CREATE POLICY "orgs_update_owner_admin" ON public.organizations
    FOR UPDATE TO authenticated
    USING (
        id = (SELECT private.current_org_id())
        AND (SELECT private.current_user_role()) IN ('OWNER', 'ADMIN')
    )
    WITH CHECK (
        id = (SELECT private.current_org_id())
        AND (SELECT private.current_user_role()) IN ('OWNER', 'ADMIN')
    );

-- Users: members can view users in own org; OWNER/ADMIN manage users in own org
CREATE POLICY "users_select_own_org" ON public.users
    FOR SELECT TO authenticated
    USING (organization_id = (SELECT private.current_org_id()));

CREATE POLICY "users_insert_owner_admin" ON public.users
    FOR INSERT TO authenticated
    WITH CHECK (
        organization_id = (SELECT private.current_org_id())
        AND (SELECT private.current_user_role()) IN ('OWNER', 'ADMIN')
    );

CREATE POLICY "users_update_owner_admin" ON public.users
    FOR UPDATE TO authenticated
    USING (
        organization_id = (SELECT private.current_org_id())
        AND (SELECT private.current_user_role()) IN ('OWNER', 'ADMIN')
    )
    WITH CHECK (
        organization_id = (SELECT private.current_org_id())
        AND (SELECT private.current_user_role()) IN ('OWNER', 'ADMIN')
    );

-- Tenant-scoped tables: uniform organization isolation
DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'monitoring_projects',
        'plantations',
        'monitoring_areas',
        'satellite_scenes',
        'satellite_assets',
        'vegetation_observations',
        'change_detection_jobs',
        'change_detection_results',
        'monitoring_alerts',
        'reports'
    ]
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS "%s_select_org" ON public.%I;', tbl, tbl);
        EXECUTE format(
            'CREATE POLICY "%s_select_org" ON public.%I FOR SELECT TO authenticated USING (organization_id = (SELECT private.current_org_id()));',
            tbl, tbl
        );

        EXECUTE format('DROP POLICY IF EXISTS "%s_insert_org" ON public.%I;', tbl, tbl);
        EXECUTE format(
            'CREATE POLICY "%s_insert_org" ON public.%I FOR INSERT TO authenticated WITH CHECK (organization_id = (SELECT private.current_org_id()) AND (SELECT private.current_user_role()) IN (''OWNER'', ''ADMIN'', ''ANALYST''));',
            tbl, tbl
        );

        EXECUTE format('DROP POLICY IF EXISTS "%s_update_org" ON public.%I;', tbl, tbl);
        EXECUTE format(
            'CREATE POLICY "%s_update_org" ON public.%I FOR UPDATE TO authenticated USING (organization_id = (SELECT private.current_org_id()) AND (SELECT private.current_user_role()) IN (''OWNER'', ''ADMIN'', ''ANALYST'')) WITH CHECK (organization_id = (SELECT private.current_org_id()) AND (SELECT private.current_user_role()) IN (''OWNER'', ''ADMIN'', ''ANALYST''));',
            tbl, tbl
        );

        EXECUTE format('DROP POLICY IF EXISTS "%s_delete_org" ON public.%I;', tbl, tbl);
        EXECUTE format(
            'CREATE POLICY "%s_delete_org" ON public.%I FOR DELETE TO authenticated USING (organization_id = (SELECT private.current_org_id()) AND (SELECT private.current_user_role()) IN (''OWNER'', ''ADMIN''));',
            tbl, tbl
        );
    END LOOP;
END;
$$;

-- Audit Logs: immutable read for OWNER/ADMIN, insert within own org
CREATE POLICY "audit_logs_select_admin" ON public.audit_logs
    FOR SELECT TO authenticated
    USING (
        organization_id = (SELECT private.current_org_id())
        AND (SELECT private.current_user_role()) IN ('OWNER', 'ADMIN')
    );

CREATE POLICY "audit_logs_insert_org" ON public.audit_logs
    FOR INSERT TO authenticated
    WITH CHECK (organization_id = (SELECT private.current_org_id()));
