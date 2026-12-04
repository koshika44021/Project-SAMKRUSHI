-- =============================================================================
-- DEV-ONLY Phase 9 seed (ADR-0017, decision 51). Never run in production.
-- SMS template IDs and text are placeholders: production uses the templates
-- registered on DLT with the chosen SMS provider (set them in Settings).
-- Variables in {braces} are filled by the dispatcher (order number only).
-- =============================================================================

insert into public.app_settings (key, value, description, is_customer_visible) values
  ('notification.sms_templates',
   '{"order_confirmed": {"templateId": "DEV-TPL-ORDER-CONFIRMED", "text": "DEV: SAMKRUSHI order {orderNumber} is confirmed."}, "out_for_delivery": {"templateId": "DEV-TPL-OUT-FOR-DELIVERY", "text": "DEV: SAMKRUSHI order {orderNumber} is out for delivery."}, "delivered": {"templateId": "DEV-TPL-DELIVERED", "text": "DEV: SAMKRUSHI order {orderNumber} was delivered."}, "refund_processed": {"templateId": "DEV-TPL-REFUND-PROCESSED", "text": "DEV: The refund for SAMKRUSHI order {orderNumber} has been processed."}}',
   'DEV placeholder SMS templates (decision 51); replace with DLT-registered templates before production.',
   false)
on conflict (key) do nothing;
