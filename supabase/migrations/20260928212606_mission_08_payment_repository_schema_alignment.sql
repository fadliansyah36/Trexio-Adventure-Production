ALTER TABLE public.payment_transactions
  ADD COLUMN IF NOT EXISTS signature_key TEXT,
  ADD COLUMN IF NOT EXISTS raw_response JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_payment_tx_transaction_id ON public.payment_transactions(transaction_id);
