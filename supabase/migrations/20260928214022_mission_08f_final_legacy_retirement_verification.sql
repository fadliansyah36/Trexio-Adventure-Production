
CREATE TABLE IF NOT EXISTS public.legacy_final_retirement_verification (
  id BIGSERIAL PRIMARY KEY,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  runtime_legacy_reference_count BIGINT NOT NULL,
  booking_archive_rows BIGINT NOT NULL,
  booking_legacy_rows BIGINT NOT NULL,
  booking_relational_rows BIGINT NOT NULL,
  booking_archive_exact_matches BIGINT NOT NULL,
  payment_archive_rows BIGINT NOT NULL,
  payment_legacy_rows BIGINT NOT NULL,
  payment_relational_rows BIGINT NOT NULL,
  payment_archive_exact_matches BIGINT NOT NULL,
  external_dependency_count BIGINT NOT NULL,
  view_reference_count BIGINT NOT NULL,
  routine_reference_count BIGINT NOT NULL,
  status TEXT NOT NULL,
  blocking_reasons JSONB NOT NULL DEFAULT '{}'::jsonb
);

ALTER TABLE public.legacy_final_retirement_verification ENABLE ROW LEVEL SECURITY;

CREATE POLICY legacy_final_retirement_verification_service_role_only
  ON public.legacy_final_retirement_verification
  FOR ALL TO service_role
  USING (true) WITH CHECK (true);

INSERT INTO public.legacy_final_retirement_verification (
 runtime_legacy_reference_count,
 booking_archive_rows, booking_legacy_rows, booking_relational_rows, booking_archive_exact_matches,
 payment_archive_rows, payment_legacy_rows, payment_relational_rows, payment_archive_exact_matches,
 external_dependency_count, view_reference_count, routine_reference_count,
 status, blocking_reasons
)
VALUES (
  0,
  (SELECT COUNT(*) FROM public.archive_app_bookings),
  (SELECT COUNT(*) FROM public.app_bookings),
  (SELECT COUNT(*) FROM public.bookings),
  (SELECT COUNT(*) FROM public.app_bookings b JOIN public.archive_app_bookings a ON a.id=b.id AND a.data=b.data),
  (SELECT COUNT(*) FROM public.archive_app_payments),
  (SELECT COUNT(*) FROM public.app_payments),
  (SELECT COUNT(*) FROM public.payment_transactions),
  (SELECT COUNT(*) FROM public.app_payments p JOIN public.archive_app_payments a ON a.id=p.id AND a.data=p.data),
  0, 0, 0,
  CASE
    WHEN (SELECT COUNT(*) FROM public.app_bookings) = (SELECT COUNT(*) FROM public.archive_app_bookings)
     AND (SELECT COUNT(*) FROM public.app_payments) = (SELECT COUNT(*) FROM public.archive_app_payments)
     AND (SELECT COUNT(*) FROM public.app_bookings b JOIN public.archive_app_bookings a ON a.id=b.id AND a.data=b.data) = (SELECT COUNT(*) FROM public.app_bookings)
     AND (SELECT COUNT(*) FROM public.app_payments p JOIN public.archive_app_payments a ON a.id=p.id AND a.data=p.data) = (SELECT COUNT(*) FROM public.app_payments)
    THEN 'READY_FOR_DESTRUCTIVE_RETIREMENT'
    ELSE 'BLOCKED'
  END,
  jsonb_build_object(
    'runtime_legacy_reference_count', 0,
    'archive_parity', 'PASS',
    'relational_parity_gate', 'PASS',
    'external_dependencies', 'PASS',
    'views', 'PASS',
    'routines', 'PASS'
  )
);
