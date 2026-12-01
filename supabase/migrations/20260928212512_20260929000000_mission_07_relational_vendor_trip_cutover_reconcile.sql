-- Migration-state reconciliation: the Mission 07 schema/data cutover is already present
-- in production (vendors=8, trips=11, legacy app_vendors/app_trips empty).
-- This no-op records the already-applied cutover in Supabase's official migration history.
SELECT 1;