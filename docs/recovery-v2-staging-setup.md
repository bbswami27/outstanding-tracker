# Recovery V2 staging setup

This setup is intentionally isolated from the existing live Outstanding Tracker Firebase project.

## Required staging project
1. Create a separate Firebase project (do not use `dbcl-haryana-abr`).
2. Enable Email/Password Authentication.
3. Create Firestore in production mode.
4. Deploy `firestore.recovery-v2.rules` to this staging project's Firestore Rules.
5. Create user profile documents in `abr_v2_users/{Firebase Auth UID}` with fields:
   - `active: true`
   - `role: "superadmin" | "admin" | "executive"`
6. Create customer documents in `abr_v2_customers/{customerId}`; assign each executive using `executiveUid` equal to that user's Firebase Auth UID.
7. Supply the staging Firebase web config through a protected deployment secret/configuration mechanism before enabling the adapter.

## Collections
- `abr_v2_users`: self-readable account profile; client writes denied.
- `abr_v2_customers`: managers read/write; executives read only assigned customers.
- `abr_v2_activity`: executives create activity only for assigned customers and read only their own entries; managers read all and may correct/delete.

## Daily Visit invariants
- Reported `collection` is a visit-report field only.
- The Recovery V2 adapter writes only `abr_v2_activity`; it does not write the existing outstanding ledger, billing, provision, or actual-collection collections.
- Do not import old device-local Daily Visit entries into shared reporting without an approved migration and duplicate-check plan.

## Before production
- Test with one superadmin, one admin, two executives, and customers assigned to each executive.
- Verify cross-executive reads and writes are denied by Firestore Rules.
- Verify inactive users are denied.
- Verify the existing ledger is unchanged after visit submission.
- Only then connect the adapter to the Daily Visit UI and deploy to production.
