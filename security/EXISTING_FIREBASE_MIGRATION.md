# Existing Firebase migration — dbcl-haryana-abr

Do not publish the staging rules file to the existing project: it denies legacy collections. Do not remove the client production-project guard until the following gates pass.

1. Obtain the currently published Firestore rules from Firebase Console and inventory legacy collections, including any recursive wildcard allow rules. Back up existing data using an authorized method and verify restoration.
2. Review anonymous authentication and legacy client-side PIN access. Do not disable anonymous authentication until legacy clients have migrated. Never treat a client PIN as server authorization.
3. Merge narrowly scoped rules for abr_v2_users, abr_v2_customers, abr_v2_activity and abr_v2_staff into reviewed existing rules. Firestore overlapping allow statements are ORed; a broad existing allow can bypass the new rules. Remove or narrow such rules only after testing legacy access. Prefer the append-only activity policy in security/firestore.v2.staging.rules, not the alternative root rules file.
4. Test rules with synthetic data and Firebase emulator: anonymous denied for every v2 collection, inactive user denied, executive A cannot read or write executive B's customer/activity, executive cannot read staff, manager can manage assigned records, activity cannot be edited or deleted. Validate activity payloads and role membership server-side. Confirm legacy workflows remain functional.
5. Create named test accounts in Authentication and trusted UID profiles in abr_v2_users using console/admin tooling. Do not put passwords or service account keys in GitHub.
6. Only after rules are verified, enable existing-project client configuration and test two devices. Keep live deployment unchanged until acceptance.
7. Repository contains staff contact data; restrict repository access and remove bundled staff records before production distribution. Review history exposure with the data owner.

Required input: current published Firestore Rules text, not credentials. This document does not change Firebase or activate synchronization.
