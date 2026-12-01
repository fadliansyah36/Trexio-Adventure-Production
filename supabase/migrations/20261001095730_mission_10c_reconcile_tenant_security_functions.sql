DROP POLICY IF EXISTS tenant_isolation_app_tenants ON public.app_tenants;
CREATE POLICY tenant_isolation_app_tenants ON public.app_tenants FOR SELECT TO authenticated USING (public.current_user_is_global_admin() OR id = public.current_user_tenant_id());
DROP FUNCTION IF EXISTS public.current_user_is_platform_admin();
REVOKE EXECUTE ON FUNCTION public.current_user_tenant_id() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.current_user_is_global_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_user_tenant_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.current_user_is_global_admin() TO authenticated, service_role;