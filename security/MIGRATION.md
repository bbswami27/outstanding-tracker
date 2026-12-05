# Firebase V2 staging migration
Do not deploy these rules to the existing production database: legacy collections are deliberately denied. Use a separate Firebase project with synthetic data first.
- Create named Firebase Auth accounts; disable anonymous access in staging.
- Provision abr_v2_users/{uid} using trusted Admin SDK or Firebase console only. Fields: active (boolean), role (superadmin/admin/executive). No client role writes.
- Managers are Haryana-wide in this draft; unit-scoped managers require additional rules.
- abr_v2_customers/{partyId}: stable encoded BA/customer identifier, executiveUid assigned by management.
- abr_v2_activity: append-only visit/followup, ownerUid, partyId, kind, payload, server timestamp. Validate payload schema before production.
- Executive queries must constrain executiveUid or ownerUid to authenticated UID. Rules are not filters.
- Test unauthenticated, anonymous, disabled account, self-role escalation, cross-executive access, reassignment, manager access and forged activity.
- Legacy dataset, plans, provision, contacts and historical migration are not implemented by these rules. Back up and reconcile before migration. Remove plaintext PINs and replace legacy authentication before production cutover.
- Never store service account credentials in GitHub or frontend. No production deploy until emulator tests and access review pass.
