
BEGIN;

ALTER TABLE public.users ADD COLUMN IF NOT EXISTS tenant_id text;
ALTER TABLE public.vendors ADD COLUMN IF NOT EXISTS tenant_id text;
ALTER TABLE public.trips ADD COLUMN IF NOT EXISTS tenant_id text;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS tenant_id text;
ALTER TABLE public.payment_transactions ADD COLUMN IF NOT EXISTS tenant_id text;

-- Backfill from existing JSONB/application tenant assignments first.
UPDATE public.users
SET tenant_id = NULLIF(data->>'tenant_id','')
WHERE tenant_id IS NULL AND NULLIF(data->>'tenant_id','') IS NOT NULL;

UPDATE public.vendors
SET tenant_id = NULLIF(data->>'tenant_id','')
WHERE tenant_id IS NULL AND NULLIF(data->>'tenant_id','') IS NOT NULL;

UPDATE public.trips
SET tenant_id = NULLIF(data->>'tenant_id','')
WHERE tenant_id IS NULL AND NULLIF(data->>'tenant_id','') IS NOT NULL;

UPDATE public.bookings
SET tenant_id = NULLIF(data->>'tenant_id','')
WHERE tenant_id IS NULL AND NULLIF(data->>'tenant_id','') IS NOT NULL;

UPDATE public.payment_transactions
SET tenant_id = NULLIF(data->>'tenant_id','')
WHERE tenant_id IS NULL AND NULLIF(data->>'tenant_id','') IS NOT NULL;

-- Derive missing tenant ownership from existing relational relationships.
UPDATE public.vendors v
SET tenant_id = u.tenant_id
FROM public.users u
WHERE v.tenant_id IS NULL AND v.user_id = u.uid AND u.tenant_id IS NOT NULL;

UPDATE public.trips t
SET tenant_id = v.tenant_id
FROM public.vendors v
WHERE t.tenant_id IS NULL AND t.vendor_id = v.id AND v.tenant_id IS NOT NULL;

UPDATE public.bookings b
SET tenant_id = t.tenant_id
FROM public.trips t
WHERE b.tenant_id IS NULL AND b.trip_id = t.id AND t.tenant_id IS NOT NULL;

UPDATE public.payment_transactions p
SET tenant_id = b.tenant_id
FROM public.bookings b
WHERE p.tenant_id IS NULL AND p.booking_code = b.booking_code AND b.tenant_id IS NOT NULL;

-- Preserve existing single-tenant/default behavior for legacy rows that have
-- no explicit tenant assignment.
UPDATE public.users SET tenant_id='tenant_default'
WHERE tenant_id IS NULL;
UPDATE public.vendors SET tenant_id='tenant_default'
WHERE tenant_id IS NULL;
UPDATE public.trips SET tenant_id='tenant_default'
WHERE tenant_id IS NULL;
UPDATE public.bookings SET tenant_id='tenant_default'
WHERE tenant_id IS NULL;
UPDATE public.payment_transactions SET tenant_id='tenant_default'
WHERE tenant_id IS NULL;

ALTER TABLE public.users ALTER COLUMN tenant_id SET NOT NULL;
ALTER TABLE public.vendors ALTER COLUMN tenant_id SET NOT NULL;
ALTER TABLE public.trips ALTER COLUMN tenant_id SET NOT NULL;
ALTER TABLE public.bookings ALTER COLUMN tenant_id SET NOT NULL;
ALTER TABLE public.payment_transactions ALTER COLUMN tenant_id SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_users_tenant_id ON public.users(tenant_id);
CREATE INDEX IF NOT EXISTS idx_vendors_tenant_id ON public.vendors(tenant_id);
CREATE INDEX IF NOT EXISTS idx_trips_tenant_id ON public.trips(tenant_id);
CREATE INDEX IF NOT EXISTS idx_bookings_tenant_id ON public.bookings(tenant_id);
CREATE INDEX IF NOT EXISTS idx_payment_transactions_tenant_id ON public.payment_transactions(tenant_id);

COMMIT;
