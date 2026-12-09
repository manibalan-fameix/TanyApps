-- A login for the Tany super admin's WhatsApp totals. It can read only what is needed to count by product. It cannot read a business's
-- name or number, a customer's details, message text, webhook contents, sign-in data or the records table's data.
-- The business id is readable because it joins the tables and marks test set-ups; the admin never shows it.
--
-- Run it on the WhatsApp database (not Tany's), in Neon's SQL Editor, as the database owner.
-- First replace REPLACE_WITH_A_LONG_PASSWORD. Do not save the real password in this file.
-- Create the login with this SQL: a role made with Neon's "New role" button can read and change everything.

CREATE ROLE tany_admin_readonly LOGIN PASSWORD 'REPLACE_WITH_A_LONG_PASSWORD';
ALTER ROLE tany_admin_readonly SET default_transaction_read_only = on;
GRANT USAGE ON SCHEMA public TO tany_admin_readonly;

GRANT SELECT (id, legacy_business_id, vertical, status, settings) ON messaging_businesses TO tany_admin_readonly;
GRANT SELECT (id, messaging_business_id, status, phone_number_id, test_passed, validation_mode, tested_at, setup_type, activated_at, updated_at) ON whatsapp_accounts TO tany_admin_readonly;
GRANT SELECT (phone_number_id, messaging_business_id, whatsapp_account_id) ON whatsapp_phone_mappings TO tany_admin_readonly;
GRANT SELECT (messaging_business_id, last_incoming_at, last_outgoing_at) ON whatsapp_conversations TO tany_admin_readonly;
-- meta_message_id is only used to match a delivery receipt to its message. The screens never show it.
GRANT SELECT (messaging_business_id, meta_message_id, direction, delivery_status, processing_status, provider_timestamp, created_at) ON whatsapp_messages TO tany_admin_readonly;
GRANT SELECT (messaging_business_id, meta_message_id, status) ON whatsapp_message_events TO tany_admin_readonly;
GRANT SELECT (messaging_business_id, processing_status, received_at) ON whatsapp_webhook_events TO tany_admin_readonly;
GRANT SELECT (messaging_business_id, status, updated_at) ON whatsapp_templates TO tany_admin_readonly;
GRANT SELECT (messaging_business_id, status) ON automation_definitions TO tany_admin_readonly;
GRANT SELECT (messaging_business_id, started_at) ON automation_runs TO tany_admin_readonly;
GRANT SELECT (messaging_business_id, collection, updated_at) ON messaging_runtime_records TO tany_admin_readonly;
