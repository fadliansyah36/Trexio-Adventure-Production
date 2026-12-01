-- 10P.10: add only the four compatibility stores required by existing runtime
-- routes and confirmed absent from the existing Trexio schema. No existing
-- business table is replaced or modified by this migration.
CREATE TABLE IF NOT EXISTS public.app_carts (
  id text PRIMARY KEY,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.app_wishlists (
  id text PRIMARY KEY,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.app_payouts (
  id text PRIMARY KEY,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.app_push_subscriptions (
  id text PRIMARY KEY,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.app_carts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_wishlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_push_subscriptions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='app_carts' AND policyname='service_role_all_app_carts') THEN
    CREATE POLICY service_role_all_app_carts ON public.app_carts FOR ALL TO service_role USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='app_wishlists' AND policyname='service_role_all_app_wishlists') THEN
    CREATE POLICY service_role_all_app_wishlists ON public.app_wishlists FOR ALL TO service_role USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='app_payouts' AND policyname='service_role_all_app_payouts') THEN
    CREATE POLICY service_role_all_app_payouts ON public.app_payouts FOR ALL TO service_role USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='app_push_subscriptions' AND policyname='service_role_all_app_push_subscriptions') THEN
    CREATE POLICY service_role_all_app_push_subscriptions ON public.app_push_subscriptions FOR ALL TO service_role USING (true) WITH CHECK (true);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS app_carts_owner_user_idx ON public.app_carts ((COALESCE(data->>'user_id', data->>'userId', data->>'owner_user_id')));
CREATE INDEX IF NOT EXISTS app_wishlists_owner_user_idx ON public.app_wishlists ((COALESCE(data->>'user_id', data->>'userId', data->>'owner_user_id')));
CREATE INDEX IF NOT EXISTS app_payouts_tenant_idx ON public.app_payouts ((COALESCE(data->>'tenant_id', data->>'tenantId')));
CREATE INDEX IF NOT EXISTS app_push_subscriptions_owner_user_idx ON public.app_push_subscriptions ((COALESCE(data->>'user_id', data->>'userId', data->>'owner_user_id')));
