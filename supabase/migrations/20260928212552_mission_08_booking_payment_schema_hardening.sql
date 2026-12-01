ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS ticket_token TEXT,
  ADD COLUMN IF NOT EXISTS checked_in BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS checkin_time TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_bookings_external_id ON public.bookings(external_id) WHERE external_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bookings_midtrans_order_id ON public.bookings(midtrans_order_id);
CREATE INDEX IF NOT EXISTS idx_bookings_updated_at ON public.bookings(updated_at);

ALTER TABLE public.payment_transactions
  ADD COLUMN IF NOT EXISTS data JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS user_id TEXT,
  ADD COLUMN IF NOT EXISTS payment_method TEXT,
  ADD COLUMN IF NOT EXISTS currency TEXT DEFAULT 'IDR';

CREATE INDEX IF NOT EXISTS idx_payment_tx_user_id ON public.payment_transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_payment_tx_updated_at ON public.payment_transactions(updated_at);

-- Harden timestamp trigger function search_path.
ALTER FUNCTION public.update_timestamp_column() SET search_path = pg_catalog, public;

-- The RLS bootstrap helper is an administrative function, not an application RPC.
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM anon, authenticated;

-- Reconcile canonical IDs/data for legacy bookings without deleting relational rows.
UPDATE public.bookings b
SET
  external_id = COALESCE(b.external_id, NULLIF(a.data->>'id',''), NULLIF(a.id,'')),
  data = CASE WHEN jsonb_typeof(a.data)='object' THEN a.data ELSE b.data END,
  ticket_token = COALESCE(b.ticket_token, NULLIF(a.data->>'ticket_token','')),
  checked_in = COALESCE(b.checked_in, FALSE),
  checkin_time = CASE WHEN b.checkin_time IS NULL AND NULLIF(a.data->>'checkin_time','') IS NOT NULL
                      THEN (a.data->>'checkin_time')::timestamptz ELSE b.checkin_time END,
  updated_at = NOW()
FROM public.app_bookings a
WHERE b.booking_code = NULLIF(a.data->>'booking_code','');

-- Preserve payment legacy records in the relational store.
INSERT INTO public.payment_transactions (
  tx_id, booking_code, order_id, amount, status, payment_type, transaction_id,
  user_id, payment_method, currency, data, created_at, updated_at
)
SELECT
  COALESCE(NULLIF(a.data->>'tx_id',''), NULLIF(a.data->>'payment_id',''), a.id),
  COALESCE(NULLIF(a.data->>'booking_code',''), ''),
  COALESCE(NULLIF(a.data->>'order_id',''), NULLIF(a.data->>'booking_code',''), a.id),
  COALESCE(NULLIF(a.data->>'amount','')::numeric, 0),
  COALESCE(NULLIF(a.data->>'status',''), NULLIF(a.data->>'payment_status',''), 'pending'),
  NULLIF(a.data->>'payment_type',''),
  NULLIF(a.data->>'transaction_id',''),
  NULLIF(a.data->>'user_id',''),
  NULLIF(a.data->>'payment_method',''),
  COALESCE(NULLIF(a.data->>'currency',''),'IDR'),
  a.data,
  NOW(), NOW()
FROM public.app_payments a
WHERE NOT EXISTS (
  SELECT 1 FROM public.payment_transactions p
  WHERE p.tx_id = COALESCE(NULLIF(a.data->>'tx_id',''),NULLIF(a.data->>'payment_id',''),a.id)
     OR p.order_id = COALESCE(NULLIF(a.data->>'order_id',''),NULLIF(a.data->>'booking_code',''),a.id)
);