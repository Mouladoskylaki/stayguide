# SG-P30 local Images binding feasibility — review evidence

Date: 2026-12-03. Baseline `02d30cf6ec55234848a7d4d50d48b871e9e9ae15`;
branch `batch/sg-p30-binding-feasibility-01`. This is a standalone experiment,
not application integration. D-008 and D-013 remain Open. No paid service,
remote binding, credential access, dependency, migration or deployment is enabled.

## Provenance and execution boundary

F1 initially failed inside Codex with `listen EPERM` on 127.0.0.1. The owner then
ran the approved synthetic JPEG info probe on the host: HTTP 200, image/jpeg,
244578 bytes, 1200x800, outbound=0, PROBE_EXIT=0. This is VERIFIED HOST-RUN,
not a successful sandbox listener test. The denied sandbox probe was not repeated.

The owner subsequently executed the prepared `--matrix` command and reported
MATRIX_EXIT=0. Its retained report at
`.local/qa/sg-p30-binding-feasibility-01/host-matrix-lcIEey/report.json` contains
30 observations: 13 info requests and 17 transforms, with completed=true and
workerOutboundAttempts=0. Fourteen JPEGs were saved; three transform requests
returned sanitized rejections. Existing evidence was inspected without rewriting.
Source/fixture hashes were not bound into the report at host execution time;
current hashes and unchanged fixture manifests were checked afterward. This is
trusted owner-run evidence, not cryptographic execution attestation.

Installed versions: Wrangler 4.166.0, Miniflare 5.20261119.0-beta,
workerd 1.20261119.1, Sharp 0.35.5; Node 24.22.3. Pillow 10.2.0 provides desktop
verification. Miniflare's installed `imagesLocalFetcher` uses Sharp. Therefore
local success is NOT production Cloudflare Images decoder/metadata certification.
No Images Paid subscription or Cloudflare login was used.

## Capability observations

| Capability | Observed result | Classification / limitation |
|---|---|---|
| JPEG/PNG/still WebP info | Correct content format, input byte count and 1200x800 dimensions | VERIFIED LOCAL SIMULATOR via host execution |
| Resize/JPEG | Twelve principal outputs at 480/960/1600 targets, HTTP 200 image/jpeg | VERIFIED LOCAL SIMULATOR; target1600 stays longest-edge1200, no upscaling |
| Orientation | EXIF-6 input becomes 320x480, 640x960, 800x1200 | VERIFIED LOCAL SIMULATOR, confirmed by desktop decoded color-quadrant tests; other orientations untested |
| Metadata | All fourteen outputs have no APP1–APP15/COM; Pillow exposes no EXIF/GPS/XMP/IPTC/ICC/comment | VERIFIED for tested bytes. Removal evidence is specifically from the tagged JPEG; PNG/WebP inputs have no corresponding metadata payload |
| Animated WebP | Info reports ordinary dimensions without frame count; JPEG output is a 32x24 still | VERIFIED LOCAL SIMULATOR acceptance, NOT animation rejection. Existing desktop contract rejects the two-frame input |
| SVG disguised as PNG | Info reports image/svg+xml; transform produces 1x1 JPEG | VERIFIED LOCAL SIMULATOR; future StayGuide allowlist must reject SVG before processing |
| PNG named JPEG | Info reports image/png | VERIFIED LOCAL SIMULATOR detection; no declared-MIME/extension enforcement supplied by this Worker |
| Truncated JPEG, corrupt PNG, disguised HTML | Info and transform each return Worker-sanitized 422 after binding failure | VERIFIED LOCAL SIMULATOR for these inputs only; .info is not a full hostile-file validator |
| 24.6MP / 8193px axis / extreme aspect | Info reports actual dimensions | VERIFIED LOCAL SIMULATOR info only; no large-image transform test or application-limit enforcement claimed |
| JPEG quality option | Worker requests quality80, but installed local `runTransform` calls Sharp .jpeg() without forwarding quality | Quality-option fidelity UNSUPPORTED LOCALLY in this installed path; acceptance of an option is not proof of its effect |
| HEIC/C2PA/full color management | Not exercised | UNVERIFIED; genuine fixture/coverage missing |
| Remote binding/production resource limits, billing, privacy | Never invoked | UNVERIFIED REMOTELY |

## Independent verification and desktop comparison

A separate Python verifier reopens and actually decodes all fourteen JPEGs,
checks signatures, hashes, byte counts, dimensions, metadata and source-byte
inequality. Twelve principal outputs also pass decoded quadrant/orientation
checks. The independent JS JPEG parser is rerun against actual saved bytes,
not merely report assertions. It agrees with recorded marker/dimension results.
Pillow is a different decoder from the simulator's Sharp/libvips path, but no
universal independent-codec certification or complete adversarial corpus is claimed.

| Input | Simulator bytes at 480 / 960 / 1600 targets | Earlier desktop Pillow bytes |
|---|---|---|
| JPEG | 32503 / 110073 / 160521 | 32527 / 110211 / 160539 |
| PNG | 33263 / 110816 / 173381 | 33456 / 110978 / 173399 |
| Still WebP | 31042 / 101937 / 160956 | 32055 / 108439 / 160974 |
| Tagged/oriented JPEG | 32657 / 110194 / 163147 | 32648 / 110184 / 163165 |

All principal outputs fall below the PROPOSED 80/180/350 KB caps for these samples.
The two processors are not byte-identical. Desktop validation rejects animated
WebP, SVG, oversized dimensions/aspect and MIME mismatch; the raw binding Worker
intentionally does not add that application policy. No runtime/CPU/RSS performance
measurements were collected by the host matrix; earlier Pillow timings cannot
be transferred to Workers or this simulator.

## Documentation comparison (official pages checked 2026-12-03)

- [Images binding](https://developers.cloudflare.com/images/optimization/binding/)
  documents .info(), raw-byte input/output and limited low-fidelity offline
  simulation. Installed local results support only the exercised subset.
- [Metadata](https://developers.cloudflare.com/images/optimization/features/#metadata)
  documents metadata=none, but excludes that parameter from the binding and warns
  that unchanged source responses retain metadata. Local stripping does not
  close this production gate, especially C2PA/copyright-bearing sources.
- [Limits/formats](https://developers.cloudflare.com/images/get-started/limits/)
  documents broad format support and a binding input ceiling. These are not
  StayGuide's proposed 8 MiB / 24MP / 8192px limits and do not enforce its policy.

## Safety tests and limitations

The standalone Worker has no application/provider imports or external fetch
path. Miniflare uses 127.0.0.1, ephemeral ports, cf=false, no remote connection,
no account/secrets/D1 and an outbound rejection handler. Host execution used the
existing transport/credential-denial guard in loopback mode. Counter0 means no
Worker egress attempts were observed; it is not an OS packet-capture audit.
No claim is made that arbitrary malicious SVG cannot initiate decoder-side work.

Focused tests cover local-only options, absence of application/external fetch
paths, real metadata-failure classification and failure disposal/evidence.
The orchestration fault test is SIMULATED ONLY: an injected dispatch failure
uses no Images service; the runner really invokes dispose and creates a partial
failure record without a success report. Native successful runs close in finally.
Cleanup on an actual workerd crash, constructor/listener failure, timeout kill
or hostile local filesystem race is not verified. Partial QA outputs are retained
as evidence, never published; no production upload/object cleanup is implemented.

Ordinary npm tests exercise these non-listener safeguards only; they do not
silently rerun host binding operations. `--matrix` is an explicit opt-in local
experiment and may require a separately approved host execution. Do not retry
listeners, change permissions, or use remote fallback on failure. The harness
is trusted local test code, not an unrestricted public upload/transform endpoint.

## Next proposed package

An explicitly scoped offline admission/validation boundary could combine format,
animation and dimensional checks with these observed processing contracts,
without application routes/storage integration. Separately decide how production
metadata removal will be guaranteed: local Sharp results do not prove the real
binding strips all metadata. Any remote synthetic validation or stripping
library needs separate owner approval; no architecture choice is fixed here.
