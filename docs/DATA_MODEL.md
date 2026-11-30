# Data model — current and proposed

## Current
At current W8A checkpoint `a919b0247efac7f70a892552c0b0c837e1207796` (SG-DOC03 reconciliation; earlier Phase 3B baseline `46ea431817c88f9f5d7e0ed2270f7462bef558fa`), the guide record remains a D1-oriented `guides` row: `id`, `edit_token_hash`, `content_json`, `created_at`, `updated_at`. Inspect `schema.sql` and `src/worker.js` for authoritative implementation. Content contains property name, welcome, Wi-Fi, check-in/out, rules, appliances, parking, local tips, emergency, contact and additional text. W1 stores an internal `__stayguide_revision` nonce inside the existing JSON column; guest/book content projection excludes that metadata. Guide saves use atomic expected-revision/owner comparison; no new column or migration is introduced by this reconciliation.

## Implemented translation foundation

`translation_sources` records property/section source text, explicitly known or unknown source language and monotonic version. `translations` associates property/section/source/target/version/model/prompt/provider mode with saved text, status, generated/manual origin and lease/claim identity. `translation_attempts` records reservations, status, provider mode, reported usage and conservative cost; `translation_policy` supplies bounded global fixture limits. Migrations 0000/0001/0002 and fresh `schema.sql` are authoritative; local JSON/SQLite parity and actual disposable local workerd/D1 checks pass through W8A. Production/distributed D1 behavior remains unverified; technical evidence is not a production migration or release approval.

Source-section changes invalidate affected cached versions; current manual corrections use submitted version/translation/text expectations in an atomic update. Stale corrections are not silently reused as current. The C3 correction UI/API retains drafts in editor memory and protects submitted snapshots; durable/account retention policy and production quotas remain open. The six owner-selected milestone languages are Greek, English, German, French, Italian and Spanish; current host/guest/book selections use their six supported locale tags, while language selection is not qualified validation or permission to advertise wider legacy language metadata as validated. See [acceptance criteria and open policies](LAUNCH_ACCEPTANCE_MATRIX.md).

## Future logical entities (NOT permission to migrate yet)
- Host account and secure sessions.
- Property and guide content.
- Account-linked translation allocations, correction-review lifecycle and retention/deletion policies extending the implemented section/version/provenance foundation; no new schema approved here.
- Images with storage references and validated metadata.
- Trial lifecycle/ownership transfer and expiration.
- Billing/entitlements with verified provider event IDs and renewal dates.

## Constraints
Stable public guide URL across edits; no secrets in public content; same content feeds guest HTML and printable PDF; omit empty sections; no generation on guest views or PDF exports; saved translations/current manual corrections are reused by W6/W7B readers. W8A is committed but parent SG-P31 remains IN PROGRESS; W8B, real devices, PDF accessibility and production gates remain outstanding. Keep migrations versioned and reversible. Do not implement future tables before a scoped task is approved.
