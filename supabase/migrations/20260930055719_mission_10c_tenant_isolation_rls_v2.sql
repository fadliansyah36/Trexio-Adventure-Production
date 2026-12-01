
CREATE OR REPLACE FUNCTION public.current_user_tenant_id()
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$ SELECT u.tenant_id FROM public.users u WHERE u.supabase_uid = auth.uid()::text LIMIT 1 $$;

CREATE OR REPLACE FUNCTION public.current_user_is_platform_admin()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$ SELECT EXISTS (SELECT 1 FROM public.users u WHERE u.supabase_uid = auth.uid()::text AND u.role IN ('admin','super_admin')) $$;

REVOKE EXECUTE ON FUNCTION public.current_user_tenant_id() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.current_user_is_platform_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_user_tenant_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_user_is_platform_admin() TO authenticated;

DROP POLICY IF EXISTS tenant_isolation_users_select ON public.users;
DROP POLICY IF EXISTS tenant_isolation_users_insert ON public.users;
DROP POLICY IF EXISTS tenant_isolation_users_update ON public.users;
DROP POLICY IF EXISTS tenant_isolation_users_delete ON public.users;
DROP POLICY IF EXISTS tenant_isolation_vendors_all ON public.vendors;
DROP POLICY IF EXISTS tenant_isolation_trips_all ON public.trips;
DROP POLICY IF EXISTS tenant_isolation_bookings_all ON public.bookings;
DROP POLICY IF EXISTS tenant_isolation_payments_all ON public.payment_transactions;
DROP POLICY IF EXISTS tenant_isolation_app_tenants ON public.app_tenants;

CREATE POLICY tenant_isolation_users_select ON public.users FOR SELECT TO authenticated
USING (supabase_uid = auth.uid()::text OR public.current_user_is_platform_admin() OR tenant_id = public.current_user_tenant_id());

CREATE POLICY tenant_isolation_users_insert ON public.users FOR INSERT TO authenticated
WITH CHECK (public.current_user_is_platform_admin() OR tenant_id = public.current_user_tenant_id());

CREATE POLICY tenant_isolation_users_update ON public.users FOR UPDATE TO authenticated
USING (public.current_user_is_platform_admin() OR tenant_id = public.current_user_tenant_id() OR supabase_uid = auth.uid()::text)
WITH CHECK (public.current_user_is_platform_admin() OR tenant_id = public.current_user_tenant_id() OR supabase_uid = auth.uid()::text);

CREATE POLICY tenant_isolation_users_delete ON public.users FOR DELETE TO authenticated
USING (public.current_user_is_platform_admin() OR supabase_uid = auth.uid()::text);

CREATE POLICY tenant_isolation_vendors_all ON public.vendors FOR ALL TO authenticated
USING (public.current_user_is_platform_admin() OR tenant_id = public.current_user_tenant_id())
WITH CHECK (public.current_user_is_platform_admin() OR tenant_id = public.current_user_tenant_id());

CREATE POLICY tenant_isolation_trips_all ON public.trips FOR ALL TO authenticated
USING (public.current_user_is_platform_admin() OR tenant_id = public.current_user_tenant_id())
WITH CHECK (public.current_user_is_platform_admin() OR tenant_id = public.current_user_tenant_id());

CREATE POLICY tenant_isolation_bookings_all ON public.bookings FOR ALL TO authenticated
USING (public.current_user_is_platform_admin() OR tenant_id = public.current_user_tenant_id())
WITH CHECK (public.current_user_is_platform_admin() OR tenant_id = public.current_user_tenant_id());

CREATE POLICY tenant_isolation_payments_all ON public.payment_transactions FOR ALL TO authenticated
USING (public.current_user_is_platform_admin() OR tenant_id = public.current_user_tenant_id())
WITH CHECK (public.current_user_is_platform_admin() OR tenant_id = public.current_user_tenant_id());

CREATE POLICY tenant_isolation_app_tenants ON public.app_tenants FOR SELECT TO authenticated
USING (public.current_user_is_platform_admin() OR id = public.current_user_tenant_id());
