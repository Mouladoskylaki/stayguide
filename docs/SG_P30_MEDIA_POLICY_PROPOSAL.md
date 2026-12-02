# SG-P30-A — Photography policy and technical contract proposal

Date: 2026-12-02. Baseline: `main` at `3888fb8932065fedf8fb89ba52a00202c3b74629`.

**Status: PROPOSAL FOR INDEPENDENT REVIEW.** Authorization covers this document and local review evidence only, not implementation, service activation, paid processing, credentials, migrations, configuration or deployment. D-008 and D-013 remain Open. The completed SG-OPS-PILOT-P30-PREP-01 and SG-P30-POLICY-RESEARCH-01 conversation reports are inputs, not new approvals. All numeric media limits and lifecycle timings below are **PROPOSED**.

## Authority and classification

- **APPROVED EXISTING REQUIREMENT:** an already approved product requirement, not proof of implementation or permission to activate infrastructure.
- **RECOMMENDED PROPOSAL:** the preferred design/default for owner consideration; not fixed.
- **OPEN OWNER DECISION:** explicit approval is required before the choice becomes authoritative.
- **UNVERIFIED TECHNICAL GATE:** evidence required before relying on a capability; mocks and documentation alone cannot close production gates.

Existing authority remains [DECISIONS.md](DECISIONS.md), [PRODUCT_SPEC.md](PRODUCT_SPEC.md), [ARCHITECTURE.md](ARCHITECTURE.md), [DATA_MODEL.md](DATA_MODEL.md), [SECURITY.md](SECURITY.md) and [Matrix A/B](LAUNCH_ACCEPTANCE_MATRIX.md). Follow the [controlled batch contract](../AGENTS.md#explicitly-approved-sequential-batches). SG-P31 remains IN PROGRESS; photography remains a planning proposal. No acceptance finding, commercial entitlement or architectural decision is changed. Equal feature access without artificial tiers and the provisional €1/property/year target remain intact. Free Core and AI Publishing remain strategic research only.

## 1. Architecture contract

**RECOMMENDED PROPOSAL:** private R2 Standard storage, upload-time image processing and persisted fixed derivatives. Use Cloudflare Images processing from a server-only boundary; never transform on guest views. Managed Cloudflare Images storage with predefined variants is the fallback if reduced operational complexity justifies its delivery-linked costs and its security gates pass. Neither service is selected or activated by this document.

```text
Authenticated owner -> bounded upload + expected slot revision
                    -> private quarantine + resource reservation
                    -> validate/decode/process/verify sanitized outputs
                    -> fixed immutable JPEG derivatives in private R2
                    -> atomic owner/revision-checked publication in D1
                         |-> saved-only guest SSR -> same-origin media delivery
                         `-> owner book snapshot -> existing pdfmake/Noto PDF
```

The current [Worker](../src/worker.js), [guide CAS](../src/guide-store.js), [saved projection](../src/saved-guide.js), [book client](../public/book-content.js) and [PDF module](../public/welcome-book.js) are reuse boundaries. Their current text allowlists and strong export checks must be deliberately extended, not bypassed by inserting arbitrary URLs. The [Wrangler configuration](../wrangler.jsonc) currently has assets/D1, not a media binding. Production ownership remains blocked by the prototype token system; local prototype checks are not commercial account security.

**VERIFIED documentation, not StayGuide runtime verification:** Cloudflare documents transforming upload bytes with an Images binding and storing results in R2; the tutorial requires an Images Paid subscription. The binding does not require public source URLs. Persisting outputs avoids repeated guest-time processing. [Upload-to-R2 tutorial](https://developers.cloudflare.com/images/tutorials/optimize-user-uploaded-image/) (updated 2026-06-10), [Images binding](https://developers.cloudflare.com/images/optimization/binding/) (updated 2026-11-30); consulted in the preceding research on 2026-12-02.

### Unresolved metadata and binding gates

**UNVERIFIED TECHNICAL GATE:** prove complete required metadata removal for every accepted input/output path before publication. The documented `metadata=none` option removes C2PA/EXIF/XMP/IPTC, but the Images binding does not expose that option. Unchanged-source responses may retain metadata. Neither successful resizing nor re-encoding alone is accepted as evidence of sanitization. [Metadata behavior](https://developers.cloudflare.com/images/optimization/features/#metadata) (updated 2026-11-25; research checked 2026-12-02).

Preferred feasibility candidate: raw-byte binding plus a proven, narrowly scoped metadata removal/verification path. Alternatives require owner approval: a reviewed stripping dependency or a `cf.image` path with explicit metadata removal and protected origin access. Do not silently add a library, expose quarantine, use arbitrary remote URLs or redirect failures to originals. Metadata verification must distinguish private GPS/device/author data from rights records retained privately by the application; stripping metadata does not establish image rights or remove secrets visible in pixels.

**UNVERIFIED TECHNICAL GATE:** installed-tooling compatibility, offline simulator fidelity, stream replay/buffering, decoder/resource limits, orientation/color behavior, worker CPU and output byte limits. Current documentation describes limited offline Images simulation, not full production parity. Any later remote binding or real service validation needs separate credential/spend authorization. [Local binding support](https://developers.cloudflare.com/workers/local-development/bindings-per-env/) (updated 2026-11-28). Failure of an essential gate blocks that processing path; the fallback is not automatically approved.

## 2. Product limits and UX

Optional property/section photography and photographic PDFs are **APPROVED EXISTING REQUIREMENTS** under [Matrix B6](LAUNCH_ACCEPTANCE_MATRIX.md#b-full-public-stayguide-launch--additional-gates). Every default in this table is a **RECOMMENDED PROPOSAL**, not an approved value.

| Item | PROPOSED default and tradeoff |
|---|---|
| Cover | One optional property cover; no mandatory onboarding photo |
| Section media | One optional photo per existing section; eleven photos maximum including cover; no gallery builder or separate media editor |
| Inputs | JPEG, PNG and non-animated WebP initially; reject SVG, animated images and unsupported formats explicitly |
| Upload bound | 8 MiB starting limit, 24 megapixels and 8,192 pixels maximum on either axis; enforce all three server-side |
| Variants | Three aspect-preserving, non-upscaled JPEG renditions with longest-edge bounds of 480/960/1,600 pixels |
| Output bytes | Starting caps of 80/180/350 decimal KB respectively; starting quality around 80, subject to fixture evaluation; no unbounded compression retries |
| Fit | Preserve full instructional content; no destructive automatic crop; cover may use CSS presentation crop only with an uncropped view |
| Alt text | Informative images require a short description, maximum 200 Unicode code points; decorative cover may use empty alt with an explicit decorative choice |
| Captions | Optional, maximum 160 Unicode code points; no auto-generated captions |
| Language | Explicit source-language declaration; optional manual overrides for el-GR/en-GB/de-DE/fr-FR/it-IT/es-ES; original fallback marked with its source language |
| Original | Private temporary upload only; delete after successful publication; failed/abandoned quarantine expires within 24 hours; no permanent original/master backup |
| PDF | Reuse the saved 1,600px JPEG in existing A4/A5 pdfmake/Noto; maximum eleven photos and 5 MB aggregate encoded image payload per export |

Byte caps are hypotheses requiring visual/legibility tests, not promises that every photo meets them. Do not silently drop detail or upscale to satisfy a preset. Reject unsuitable results with an actionable message and preserve the old published image. JPEG simplifies browser/PDF compatibility; extra WebP/AVIF outputs remain a separate optimization proposal. Losing the original means later higher-resolution output may require re-upload. Aggregate PDF payload does not bound browser decoded memory or final PDF bytes; these need separate measurements.

Small/medium/extensive examples are three/six/eleven photos, not tiers: all hosts have equal capability. At the proposed rendition caps their derivative totals are 1.83/3.66/6.71 decimal MB per property. Lazy loading and responsive selection mean a guest need not download every rendition.

### Language and existing workflow protection

Interface locale, photo-text source language, guest selection and PDF language remain separate. Show source alt/caption when a requested manual locale is absent; escape text and use appropriate language tags. Changing a photo must not invalidate unchanged prose translations. Media-text edits invalidate only their own stale manual overrides using an explicit text revision. No new fields enter the existing AI translation payload or change translation identity without separate approval. No AI calls occur on upload, locale changes, guest views or PDF export.

Use minimal Add photo / Replace / Remove controls within existing property/section surfaces. Preserve drafts, focus, guide revision protections and property-switch identity. Preview the selected file privately; do not make a local preview look published. Failures keep the previous photo. Offline/browser failures show a clear non-destructive status; no persistent upload queue or silent replay. Manual retry is an explicit new bounded operation, not a bypass of resource accounting.

### HEIC and iPhone public-launch gate

**OPEN OWNER DECISION:** initial exclusion of HEIC is a prototype proposal, not resolution of iPhone usability. Cloudflare documents HEIC input support, but that does not verify this application's selection, orientation, metadata, decoding or export path. [Formats and limits](https://developers.cloudflare.com/images/get-started/limits/) (updated 2026-11-17; research checked 2026-12-02).

Before public launch, test actual iPhone/Safari file selection and camera/gallery behavior. Approve either validated HEIC handling or a clear, tested JPEG-export path acceptable to representative hosts; document the remaining friction. Never rely on browsers always converting HEIC automatically. Add HEIC only after privacy, decoder/resource, orientation and output tests pass. No HEIC conversion dependency is selected here.

## 3. Security, concurrency and lifecycle contract

All operations and timings here are **RECOMMENDED PROPOSALS** requiring explicit API/schema/security approval before implementation.

### Proposed data boundary

Separate internal media assets from property/section slot associations. Internal metadata contains media ID, property ID, fixed slot, immutable asset version, mutable slot revision, processing-policy version, verified format/dimensions, derivative keys/MIME/bytes/hashes, language-tagged alt/caption, private quarantine expiry, operation identity, timestamps and lifecycle state. Proposed states: uploading, ready, published, retired, failed and cleanup-pending. An idempotency identity must be scoped to owner/property/operation; matching retries return known state without repeating paid processing.

Public projection exposes only published delivery URLs, dimensions, immutable version and resolved language-tagged media text. Never expose raw originals, internal storage keys, original filenames, ownership credentials or upload records. No binaries/base64 in guide JSON or D1. A separate additive media schema may be appropriate, but no migration, SQL contract or endpoint is approved by this proposal.

### Proposed operations and validation

1. Authenticate and authorize the property before body processing. Validate the existing fixed slot and mandatory expected slot revision, including a revision for an empty slot. Do not accept client-supplied storage keys or remote source URLs.
2. Atomically claim a bounded upload operation and reserve count/processing resources before expensive work. Enforce per-property and global byte/count/rate limits; exact rates and spend ceilings remain owner decisions. Expired claims must not permit unaccounted duplicate processing.
3. Enforce actual streamed bytes even when Content-Length is absent or dishonest. Store only in private quarantine with generated keys; cap parsing, timeout and memory use. Detect MIME/content, dimensions, frame count and successful decoding, not extension alone.
4. Apply orientation/color handling; produce only the approved variants. Verify output signatures, bytes, dimensions, required metadata absence and plain-text alt/caption. Strip/verify C2PA/EXIF/XMP/IPTC according to the approved privacy policy, rather than assuming binding defaults. Never publish raw files when processing fails.
5. Publish only after every required object is complete and verified. Atomically compare ownership, expected slot revision and operation identity when attaching the immutable asset. Never refresh a stale expectation silently. A concurrent replace/remove or changed owner fences late publication.
6. On failure/conflict, preserve the current published association, sanitize errors and retain durable cleanup/accounting state. Releasing storage quota must not erase already consumed processing usage. Interrupted/uncertain operations are inspected before any new dispatch; no blind automatic retries.

Preserve [guide save CAS](../src/guide-store.js), [saved translation rules](../src/saved-guide.js) and existing source-version/manual-correction contracts. Proposed media slot revisions are separate from prose source versions. Media-only writes must not reconstruct/overwrite newer guide JSON, and must not invalidate unchanged text or reset translation reservations. Ownership checks belong in the atomic mutation, not only a prior read. Verify local adapter, SQLite and actual disposable local D1 semantics before relying on them.

### Publication, replacement, removal and cleanup

D1/R2 do not form one transaction. Write immutable objects first, then conditionally attach; record failed attachments for idempotent cleanup. A cleanup operation must recheck references so it cannot delete a newly attached object. Only published attachments are readable through guest delivery; ready/quarantined objects remain private.

Replacement publishes a new immutable identity and retires the old association without a visibility gap. Removal immediately detaches/fences further publication; repeated removal returns the known outcome. Proposed physical cleanup deadline: within 24 hours, with visible cleanup-pending state and operational evidence. Originals are removed after success; abandoned quarantine and retired derivatives use bounded cleanup. No promise of instantaneous deletion from browser copies, downloaded PDFs or backups; backup/legal retention still requires explicit policy. Visible secrets in photos require review/takedown handling; metadata stripping is not content classification.

### Guest SSR and cache strategy

Reuse saved-only SSR with escaped alt/caption, explicit dimensions, responsive variants, eager cover and lazy section images; text remains readable without JS or when images fail. Same-origin delivery from private R2 is preferred to preserve current CSP and central publication checks. Do not expose a public transform endpoint, permit arbitrary dimensions or fetch arbitrary source URLs.

Proposed starting cache policy: browser max-age 5 minutes, shared edge TTL 1 hour, no stale-on-error retention for removed media, explicit purge for removal. Use immutable/versioned URLs for replacement, but do not claim long-lived immutable cache directives and immediate revocation simultaneously. Cached delivery bypasses origin publication checks until expiry/purge; verify that exposure window with the owner. The route must reject detached assets on cache miss. Cache purge failure remains pending and reported, not successful erasure. [Cloudflare URL purge and limitations](https://developers.cloudflare.com/cache/how-to/purge-cache/purge-by-single-file/) (updated 2026-11-27; research checked 2026-12-02).

### PDF consistency and resource accounting

Extend the existing owner-authenticated book DTO/snapshot identity to include published media versions, hashes, ordering and resolved media text. Load only fixed approved JPEG variants under bounded concurrency/bytes/decoded pixels; verify hashes and recheck the complete snapshot before download. Replace/delete during export causes a stale-snapshot rejection, not mixed content. Preserve current saved/manual translated prose, text-only output, canonical QR, font/privacy checks and existing pdfmake/Noto; no second renderer or public PDF processor.

Reserve upload/transform resources in durable application state; cap concurrent processing, attempts, daily bytes and account spend. Exact numeric rate/cost ceilings remain **OPEN OWNER DECISIONS**. Reject abusive work before dispatch where possible; distinguish reserved budget from actual provider billing and uncertain usage. Alerts or provider free tiers are not application hard caps. No service is activated by these recommendations.

## 4. Decision matrix and implementation readiness

| Topic | Classification | Proposed next evidence or owner action |
|---|---|---|
| Optional property/section photography, photographic A4/A5, preserved text-only mode | APPROVED EXISTING REQUIREMENT | Preserve Matrix B6; no claim it is implemented |
| Existing pdfmake/Noto and shared saved-content model | APPROVED EXISTING REQUIREMENT | Extend existing snapshot/layout only |
| Mobile-first/no-JS SSR, accessibility, equal host access and provisional price target | APPROVED EXISTING REQUIREMENT | Preserve existing product/security/Matrix A/B gates |
| R2 Standard + upload-time processing + persisted derivatives | RECOMMENDED PROPOSAL | D-008 owner selection after feasibility evidence |
| Managed Images fallback | RECOMMENDED PROPOSAL | Owner must explicitly select it if preferred path fails; delivery economics and privacy gates apply |
| Counts, formats, byte/pixel limits, renditions, captions and manual language fallback | RECOMMENDED PROPOSAL | D-013 acceptance after visual/accessibility/device tests |
| Private quarantine, CAS publication, bounded cleanup, same-origin delivery and PDF identity | RECOMMENDED PROPOSAL | Approve exact data/API/lifecycle design before implementation |
| Storage/provider activation, Images Paid subscription, migration/API/configuration changes | OPEN OWNER DECISION | Separate explicit authorization; documentation approval is not activation permission |
| HEIC/iPhone path, original retention, deletion/cache window, rights and numeric resource budgets | OPEN OWNER DECISION | Select and document policies; no implied approval here |
| Complete metadata removal and supported binding path | UNVERIFIED TECHNICAL GATE | Prove absence using independent inspection for every accepted path; fail closed if unavailable |
| Installed simulator/decoder compatibility and production fidelity | UNVERIFIED TECHNICAL GATE | Verify offline subset, then separately authorize any necessary synthetic service validation |
| CPU/memory, output quality, real cache hit rate and mobile/PDF limits | UNVERIFIED TECHNICAL GATE | Measure representative/adversarial workloads; estimates do not close gates |
| Account ownership, abuse protection, production/distributed behavior and service recovery | UNVERIFIED TECHNICAL GATE | Preserve existing public-launch blockers; mock success is insufficient |

### D-008 and D-013 approval sheet

D-008 remains Open: choose R2/Images architecture, processing path, delivery/cache model, operational cleanup/monitoring, exact budget limits and deployment/service prerequisites. D-013 remains Open: choose photo counts/format/size/variant/retention/rights rules, HEIC behavior, media-language UX and PDF limits. This proposal does not resolve D-013's separate volume-discount questions or any D-010/D-011 commercial/authentication decisions. Decisions must be recorded later only under explicit owner authorization; this task does not modify the decision log.

### Smallest proposed first coding batch: OFFLINE FEASIBILITY ONLY

This is a future manifest outline, **not approved for execution**. One sequential agent, three bounded tasks, maximum two in-scope repair passes each. Pin the then-current clean baseline and exact files before approval. No services, secrets, remote bindings, uploads, new dependencies or configuration changes without separate approval. Use synthetic fixtures only. Do not copy production data or historical live guards. Any indispensable uninstalled decoder/inspector is a blocker, not permission to install one.

| Task / dependency | Bounded proposed scope | Required acceptance evidence |
|---|---|---|
| F1: fixture and processing contract; no predecessor | Proposed new synthetic fixture directory `tests/fixtures/media/`, `tests/media-processing.test.js`; pure experimental contract helpers only if explicitly scoped | Valid JPEG/PNG/still WebP; mislabeled HTML/SVG, malformed/truncated files, animation, EXIF GPS/device/author, XMP/IPTC/C2PA, rotated/color-profile images, limits and pathological aspect ratios. Record actual detected metadata, not real personal metadata. |
| F2: isolated processing feasibility; F1 PASS | Proposed experimental `scripts/media-processing-feasibility.mjs` and F1 tests; use already installed local Images simulation where available, no app route imports that start servers | Correct decoding, strict actual byte/pixel/frame limits, orientation/color correctness, no source passthrough, three fixed output sizes, independent metadata inspection, output signatures/bytes/dimensions, bounded calls/streams/memory and sanitized faults. Unsupported simulator features explicitly BLOCKED/UNVERIFIED; mocks test contracts, not actual sanitization. |
| F3: regression/evidence assessment; F1/F2 PASS | Same experimental files plus this proposal's evidence section only if authorized | Full guarded offline Node suite; independent output checks; resource/quality measurements labeled local; exact diff and evidence integrity; compact manifest-verified review package. No migration, storage schema, production adapter or UI work. |

**Before storage and processing choices become fixed:** pass the F1/F2 tests for every supported input, demonstrate that no private source bytes reach public output, establish a compatible independently verifiable metadata-removal path, verify private R2 object/lifecycle behavior with disposable local resources under a later scoped test, and review competing publication/cleanup/ownership operations. Record unavailable features rather than accepting a mock as proof. Any remaining service-specific gate needs a separately approved bounded synthetic validation with explicit credential/spend limits; if unavailable, the affected processing choice remains provisional.

Later packages, each separately approved: (1) additive storage/lifecycle and SQLite/local D1 CAS parity; (2) upload boundary and minimal six-language host controls; (3) saved-only guest delivery/cache; (4) photographic snapshot/A4-A5 integration. Tests must cover cross-owner requests, concurrent replacement/removal, stale/late results, resource reservations and uncertain failures, orphan cleanup, draft preservation, no-JS/keyboard/responsive behavior, fallback languages, no AI calls, cached deletion windows and text/font/QR/PDF regressions. Real iPhone/Android, assistive technology, physical print and production behavior remain distinct gates.

## Cost assumptions and uncertainties

Reuses the dated SG-P30-POLICY-RESEARCH-01 model, not new market research or a quote. Official sources were checked in that research on 2026-12-02: [R2 pricing](https://developers.cloudflare.com/r2/pricing/) (updated 2026-10-30), [Images pricing](https://developers.cloudflare.com/images/pricing/) (updated 2026-10-19), [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) (updated 2026-11-18). Recheck before any purchase/activation. USD excluding tax; no EUR/USD parity assumed.

Model inputs are **PROPOSED workload assumptions**, not measured usage: small/medium/extensive guides have 3/6/11 photos, 20/100/500 views per property/month and 3/6/11 image deliveries/view. Three stored derivatives total 610 decimal KB/photo, average original is 3 MB, 10% monthly replacement, one-day quarantine, three transformations and four R2 writes per upload, up to three processing reads, 90% R2 delivery cache hits, one Worker request per guide/image/upload and 2 CPU-ms/request. Approximate storage including steady quarantine is 620 KB/photo. Actual CPU, memory, cache hit rates, output sizes, retry/failure charges and view/churn rates are **UNVERIFIED**. Cleanup/metadata operations and other app traffic can add costs.

Published research rate inputs: R2 Standard $0.015/GB-month, Class A $4.50/million, Class B $0.36/million, with 10 GB/1 million/10 million monthly allowances and no internet egress charge; apply documented billing-unit rounding. Images transformations: first 5,000/month included, then $0.50/1,000 on Paid. Managed Images: storage increments of $5/100,000 images and delivery $1/100,000 qualifying deliveries. Workers Paid: $5/month minimum, 10 million requests and 30 million CPU-ms included; overages $0.30/million requests and $0.02/million CPU-ms. Allowances are account-level, not per property. Images Paid is a documented binding prerequisite even when transformation usage falls inside included volume; account-specific minimums/terms must be confirmed before activation.

Formula: replacement uploads = properties × photos × 0.1; transformations = uploads × 3; image deliveries = properties × views × images/view; R2 reads = deliveries × 0.1 + uploads × 3; writes = uploads × 4. Charge storage/operations after shared allowances and published rounding, add transformation overages and allocated Worker fee/usage. No assumption that cached Worker invocations are free.

| Properties | Small: monthly USD | Medium: monthly USD | Extensive: monthly USD |
|---:|---:|---:|---:|
| 100 | 5.00 | 5.00 | 5.00 |
| 1,000 | 5.00 | 5.00 | 5.00 |
| 10,000 | 7.14 | 11.92 | 36.69 |
| 100,000 | 50.14 | 118.15 | 394.58 |

These are recurring modeled R2 + transformation + allocated Workers costs, with unused account allowances and no additional Images minimum assumed beyond published meters; not full platform invoices. At 100,000 properties, annual per-property estimates are $0.0060/$0.0142/$0.0473. At 100 properties the allocated Worker floor alone is $0.60/property/year. Initial population transformations are additional: at 100,000 properties approximately $447.50/$897.50/$1,647.50. Failed processing, added sanitization passes and quota abuse can increase this. Retaining 3 MB originals adds approximately $13.50/$27/$49.50 monthly storage at that scale, apart from operations. The extensive case with zero R2 delivery cache hits adds about $178/month versus the 90% assumption.

Managed Images fallback storage/delivery-only comparisons at 100,000 properties are approximately $75/$630/$5,555 monthly, excluding application Workers/D1; repeated qualifying deliveries remain metered. The comparison is not like-for-like total app billing. Dynamic re-transformation of unchanged media each calendar month would also materially change the preferred model.

Excluded: D1, existing translation processing, accounts, payment/tax fees, support, backups, domain, observability, optional cache/security plans and operational failure handling. Existing application usage shares allowances. Consequently the provisional €1/property/year target is neither changed nor certified viable. Free Core remains strategic research: unpaid media populations would still incur storage/processing/delivery expense; no permanent free media entitlement follows from free tiers.

## Review and execution boundary

SG-P30-A subtasks 1–4: proposal sections completed sequentially for independent review, not implementation acceptance. Metadata/runtime/HEIC/resource/production gates remain open. No owner decision is inferred. No service is activated, no new capability is claimed tested, and no existing milestone status is advanced. The task's explicit single-file scope supersedes general roadmap/progress update guidance here; those existing files remain untouched.

Required task verification is local documentation/link/consistency/whitespace checking and guarded offline Node regression testing, with results supplied in the review ZIP/report rather than new claims of photographic runtime testing. No new live service validation is authorized. STOP for independent owner review.
