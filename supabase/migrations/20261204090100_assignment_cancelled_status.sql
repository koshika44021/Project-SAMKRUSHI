-- Phase 8 (ADR-0016): an assignment that had not left yet is closed as
-- `cancelled` when its order is cancelled. Own migration: a new enum value
-- cannot be used in the transaction that adds it.
alter type public.delivery_assignment_status add value if not exists 'cancelled';
