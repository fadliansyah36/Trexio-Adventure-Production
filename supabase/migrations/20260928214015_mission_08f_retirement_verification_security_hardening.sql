
CREATE POLICY archive_app_bookings_service_role_only
  ON public.archive_app_bookings
  FOR ALL TO service_role
  USING (true) WITH CHECK (true);

CREATE POLICY archive_app_payments_service_role_only
  ON public.archive_app_payments
  FOR ALL TO service_role
  USING (true) WITH CHECK (true);

CREATE POLICY legacy_archive_retirement_gate_service_role_only
  ON public.legacy_archive_retirement_gate
  FOR ALL TO service_role
  USING (true) WITH CHECK (true);

REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM anon, authenticated;
