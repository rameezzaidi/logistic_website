# Acceptance criteria (brief section 18) → evidence

| Criterion | Evidence |
|---|---|
| All agreed pages complete and approved | Page list in `PHASES.md`; approval status per block in **Staff → Page content** |
| Website functions pass tests | `test_public_pages_seo_and_headers` |
| Forms submit, store and notify correctly | `test_enquiry_is_stored_notified_and_registered_in_crm`, `test_upload_rejects_disguised_files` |
| Enquiries registered correctly in the CRM | same + `test_duplicate_company_contact_and_lead_are_not_created` |
| Customer data separated between accounts | `test_customers_only_see_their_own_records`, `test_earlier_anonymous_enquiries_attach_to_new_account` |
| Staff and admin permissions work as agreed | `test_staff_see_own_and_unassigned_managers_see_all`, `test_customer_cannot_reach_staff_api`, `test_mfa_for_privileged_accounts` |
| CRM workflows and reports tested | `test_lead_to_opportunity_to_won_requires_reason`, `test_quotation_needs_second_person_approval_before_sending`, `test_quotation_expiry`, `test_pipeline_configuration_rules` |
| Agreed integrations demonstrated | Email outbox, `test_tracking_webhook_signed_and_idempotent`, AI test panel in **Staff → AI knowledge** |
| Security checks completed and documented | `SECURITY.md` + `test_csrf_required_for_cookie_sessions`, `test_suspension_revokes_sessions_and_lockout`, `test_export_escapes_formula_injection` |
| Backup restoration demonstrated | `test_backup_and_restore_roundtrip`; weekly `--test` log |
| SEO and mobile checks completed | Sitemap/robots/meta tests; responsive layouts down to 360 px |
| No unapproved claims in production | `test_unapproved_content_hidden_in_production` |
| Deliverables and credentials handed over | Handover checklist in `DEPLOYMENT.md` |

Run: `pytest -q` → 21 passed.
