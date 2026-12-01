# Archived migration source drafts

These files are preserved verbatim from the pre-reconciliation `supabase/migrations/` directory.

The canonical, applied migration history is now represented by the top-level SQL files in `supabase/migrations/`, whose version prefixes and SQL statements were recovered from the connected project's `supabase_migrations.schema_migrations` ledger.

The archived files had legacy filename prefixes that did not match the applied migration ledger, or were source drafts not represented as separate applied migrations. They are retained for audit/history only and are deliberately outside `supabase/migrations/` so Supabase CLI migration discovery will not treat them as pending migrations.

No SQL from these files was executed as part of this archive operation. No database schema or business rows were changed.
