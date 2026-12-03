# SG-P30 desktop media feasibility fixtures

Synthetic only. This experiment is not imported by the application and selects no
storage/provider policy. D-008 and D-013 remain Open. Existing fixtures are
preserved from the interrupted F1 run; `manifest.json` hashes all 13 image files.
`generate.py` documents creation with installed Pillow 10.2.0; do not regenerate
reviewed bytes without a separately identified fixture defect. The IPTC author
field contains the synthetic value `SYNTHETIC-AUTHO`; no personal image/data exists.

## Run with already installed tooling

From the repository root, use installed Node 24, Python 3 and Pillow with JPEG/WebP:

```sh
PATH="$PWD/.local/tooling/sg-p31-w2/node-v24.22.3-linux-x64/bin:$PATH" NODE_OPTIONS="--import=$PWD/.local/qa/sg-p31-p3b-final-01/offline-guard.mjs" node tests/media-processing.test.js
PATH="$PWD/.local/tooling/sg-p31-w2/node-v24.22.3-linux-x64/bin:$PATH" NODE_OPTIONS="--import=$PWD/.local/qa/sg-p31-p3b-final-01/offline-guard.mjs" npm test
```

The CLI defaults to help without processing. Explicit input must be an existing
synthetic file inside this fixture directory; output must be a NEW direct child
of the existing `.local/qa/sg-p30-feasibility-01/` directory. Existing outputs are
never overwritten. Example (choose a previously unused output directory):

```sh
node scripts/media-processing-feasibility.mjs --input tests/fixtures/media/metadata-oriented.jpg --out .local/qa/sg-p30-feasibility-01/new-example
```

## What the real implementation proves locally

Content signatures are checked independently of extensions/declarations. Pillow
performs fresh verification and actual decoding, including frame-count inspection.
Experimental targets are 8 MiB, 24 MP, 8192px maximum axis and a 100:1 maximum
aspect ratio. The aspect bound is an additional experimental safety choice, not
an approved product requirement. The desktop probe itself has a 25 MP decoder
warning ceiling; some application bounds are checked after decoding, under a
512 MiB address-space cap. This is not a production pre-allocation validator.

A separate real Pillow process applies EXIF transpose, composites alpha on white,
copies pixels into a fresh RGB image, and encodes quality-80 JPEGs for longest-edge
targets 480/960/1600 without upscaling. Output caps are 80/180/350 decimal KB.
No arbitrary retry/quality-search loop exists. The fresh image omits source
EXIF, XMP, IPTC, ICC and comments. An independent JavaScript JPEG marker parser
rejects APP1–APP15 and COM, validates dimensions/structure/end-of-image, and allows
JFIF APP0 only. Tests freshly decode outputs and inspect metadata. They are real
operations, not mocked transformations. CPU seconds, encoder elapsed time,
encoder subprocess round-trip time and process peak RSS are measured; round-trip
excludes initial validation, and RSS is the encoder child's peak, not total
application memory. These are desktop observations, not Worker cost estimates.

## Recovery evidence and safeguards

Minimal Node/Python probes reproduced synchronous `spawnSync` status 0 plus EPERM
with stdout captured. Async spawn returned actual zero status with no error;
the minimal Node 24 test runner passed. This matches the symptom in public Codex
issues #41175/#54765 but does NOT prove the exact kernel/AppArmor/seccomp cause.
No elevation or permission/configuration change was used.

The repair uses async spawn and waits for close with zero exit/no signal, valid
single JSON output, no stderr and no transport error. It enforces 15-second wall,
10-second child CPU, 512 MiB child address-space and 32 MiB stdout limits. Tests
lower timeout/output caps to exercise rejection; they cannot raise the maxima.
The trusted-local-program helper is exported solely for offline transport tests;
it must never accept application/request-supplied Python. A second bounded F1
repair moved Pillow verify before metadata access on a fresh PNG handle.
Failures and internal stderr are sanitized. Timeouts/output overflow terminate
the child and reject; no retry or network/provider path exists.

CLI writes exclusive files to a newly created QA directory. Failed writes remove
only that newly created directory. Tests use an explicitly named simulated write
failure to exercise ACTUAL cleanup; it is not evidence of object-store behavior.
Path checks are for this local experiment, not a hardened public upload API or
protection against a hostile concurrent local filesystem actor.

## Remaining gates

- C2PA fixture generation/verification is unavailable; absence of APP metadata
  in tested JPEGs is not certification of every C2PA input/format.
- HEIC, ICC color-managed conversion, every EXIF orientation, cross-device
  behavior, decoder CVE review and hostile corpus fuzzing remain unverified.
- White-background alpha handling is explicit, not preservation of transparency.
- Independent marker parsing and a separate verifier are used, but the decoding
  verifier still uses Pillow; no independent JPEG codec certification is claimed.
- Cloudflare Workers, R2, Images binding, service billing and production metadata
  behavior are UNVERIFIED. Desktop success cannot close those gates.
- No real upload, credentials, API calls, live guard resets, application changes,
  migrations, service activation, commits or deployment are part of this batch.
