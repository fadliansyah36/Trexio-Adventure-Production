
ALTER TABLE public.archive_app_bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.archive_app_payments ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.legacy_archive_retirement_gate (
  id BIGSERIAL PRIMARY KEY,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  booking_archive_rows BIGINT NOT NULL,
  booking_legacy_rows BIGINT NOT NULL,
  booking_exact_matches BIGINT NOT NULL,
  payment_archive_rows BIGINT NOT NULL,
  payment_legacy_rows BIGINT NOT NULL,
  payment_exact_matches BIGINT NOT NULL,
  status TEXT NOT NULL,
  blocking_reasons JSONB NOT NULL DEFAULT '{}'::jsonb
);

INSERT INTO public.legacy_archive_retirement_gate (
  booking_archive_rows, booking_legacy_rows, booking_exact_matches,
  payment_archive_rows, payment_legacy_rows, payment_exact_matches,
  status, blocking_reasons
)
SELECT
  (SELECT COUNT(*) FROM public.archive_app_bookings),
  (SELECT COUNT(*) FROM public.app_bookings),
  (SELECT COUNT(*) FROM public.app_bookings b JOIN public.archive_app_bookings a ON a.id=b.id AND a.data=b.data),
  (SELECT COUNT(*) FROM public.archive_app_payments),
  (SELECT COUNT(*) FROM public.app_payments),
  (SELECT COUNT(*) FROM public.app_payments p JOIN public.archive_app_payments a ON a.id=p.id AND a.data=p.data),
  CASE
    WHEN (SELECT COUNT(*) FROM public.app_bookings) =
         (SELECT COUNT(*) FROM public.archive_app_bookings)
     AND (SELECT COUNT(*) FROM public.app_payments) =
         (SELECT COUNT(*) FROM public.archive_app_payments)
     AND (SELECT COUNT(*) FROM public.app_bookings b JOIN public.archive_app_bookings a ON a.id=b.id AND a.data=b.data) =
         (SELECT COUNT(*) FROM public.app_bookings)
     AND (SELECT COUNT(*) FROM public.app_payments p JOIN public.archive_app_payments a ON a.id=p.id AND a.data=p.data) =
         (SELECT COUNT(*) FROM public.app_payments)
    THEN 'ARCHIVE_READY'
    ELSE 'BLOCKED'
  END,
  jsonb_build_object(
    'archive_parity_complete',
    (SELECT COUNT(*) FROM public.app_bookings) = (SELECT COUNT(*) FROM public.archive_app_bookings)
    AND (SELECT COUNT(*) FROM public.app_payments) = (SELECT COUNT(*) FROM public.archive_app_payments)
  );
