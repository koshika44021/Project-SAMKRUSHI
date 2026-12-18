-- M2-6 step 6.2 (ADR-0022 §2): milk is measured by volume (ml, with litres for
-- totals). Own migration: a new enum value cannot be used in the transaction
-- that adds it, and 20261218100100_milk_catalog.sql inserts the volume units.
alter type public.unit_dimension add value if not exists 'volume';
