
CREATE TABLE IF NOT EXISTS public.booking_reconciliation_audit (
  id BIGSERIAL PRIMARY KEY,
  booking_id BIGINT NOT NULL,
  booking_code TEXT NOT NULL,
  classification TEXT NOT NULL,
  reason TEXT NOT NULL,
  payment_count INTEGER NOT NULL DEFAULT 0,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_booking_reconciliation_audit_booking
  ON public.booking_reconciliation_audit(booking_id);

-- Classify relational-only rows conservatively. No booking is deleted or mutated.
INSERT INTO public.booking_reconciliation_audit
  (booking_id, booking_code, classification, reason, payment_count)
SELECT
  b.id,
  b.booking_code,
  'relational_only_preexisting',
  CASE
    WHEN COALESCE(p.payment_count,0) > 0
      THEN 'Relational booking has no legacy app_bookings counterpart but has payment history; preserve and audit runtime origin.'
    WHEN b.booking_status IN ('confirmed','completed') OR b.payment_status IN ('verified','paid')
      THEN 'Relational booking has a non-pending lifecycle state but no legacy app_bookings counterpart; preserve pending runtime-origin audit.'
    ELSE
      'Relational booking has no legacy app_bookings counterpart and no payment history; preserve as preexisting relational record pending runtime-origin audit.'
  END,
  COALESCE(p.payment_count,0)
FROM public.bookings b
LEFT JOIN (
  SELECT booking_code, count(*)::int AS payment_count
  FROM public.payment_transactions
  GROUP BY booking_code
) p ON p.booking_code=b.booking_code
WHERE NOT EXISTS (
  SELECT 1 FROM public.app_bookings a
  WHERE a.data->>'booking_code'=b.booking_code
)
ON CONFLICT (booking_id) DO UPDATE SET
  booking_code=EXCLUDED.booking_code,
  classification=EXCLUDED.classification,
  reason=EXCLUDED.reason,
  payment_count=EXCLUDED.payment_count,
  checked_at=NOW();

-- Mark legacy-linked rows as reconciled for completeness.
INSERT INTO public.booking_reconciliation_audit
  (booking_id, booking_code, classification, reason, payment_count)
SELECT
  b.id,
  b.booking_code,
  'legacy_linked',
  'Relational booking has a matching app_bookings booking_code.',
  COALESCE(p.payment_count,0)
FROM public.bookings b
LEFT JOIN (
  SELECT booking_code, count(*)::int AS payment_count
  FROM public.payment_transactions
  GROUP BY booking_code
) p ON p.booking_code=b.booking_code
WHERE EXISTS (
  SELECT 1 FROM public.app_bookings a
  WHERE a.data->>'booking_code'=b.booking_code
)
ON CONFLICT (booking_id) DO UPDATE SET
  classification=EXCLUDED.classification,
  reason=EXCLUDED.reason,
  payment_count=EXCLUDED.payment_count,
  checked_at=NOW();
