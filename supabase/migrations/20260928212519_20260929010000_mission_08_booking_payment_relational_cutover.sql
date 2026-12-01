ALTER TABLE IF EXISTS public.bookings
  ADD COLUMN IF NOT EXISTS external_id TEXT,
  ADD COLUMN IF NOT EXISTS data JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_external_id
  ON public.bookings(external_id) WHERE external_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_bookings_midtrans_order_id ON public.bookings(midtrans_order_id);
CREATE INDEX IF NOT EXISTS idx_bookings_updated_at ON public.bookings(updated_at);

ALTER TABLE IF EXISTS public.payment_transactions
  ADD COLUMN IF NOT EXISTS data JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS user_id TEXT,
  ADD COLUMN IF NOT EXISTS payment_method TEXT,
  ADD COLUMN IF NOT EXISTS currency TEXT DEFAULT 'IDR';

CREATE INDEX IF NOT EXISTS idx_payment_tx_user_id ON public.payment_transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_payment_tx_updated_at ON public.payment_transactions(updated_at);

-- Legacy stores are empty in production, so this cutover has no data to backfill.
-- Keep the migration idempotent and preserve legacy tables for the parity/retirement phase.

DROP TRIGGER IF EXISTS trg_bookings_updated_at ON public.bookings;
CREATE TRIGGER trg_bookings_updated_at
BEFORE UPDATE ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.update_timestamp_column();

DROP TRIGGER IF EXISTS trg_payment_transactions_updated_at ON public.payment_transactions;
CREATE TRIGGER trg_payment_transactions_updated_at
BEFORE UPDATE ON public.payment_transactions
FOR EACH ROW EXECUTE FUNCTION public.update_timestamp_column();