-- stripe-checkout-fulfillment writes provisioning_error on its failure paths
-- (unknown product key, invalid entitlement, catch-all error record).
-- The column was never added, so every failure-state upsert was rejected and
-- failed checkouts left no bcs_orders row. Adds the missing column.
ALTER TABLE public.bcs_orders
  ADD COLUMN IF NOT EXISTS provisioning_error text;
