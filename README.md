# Planner

## Free manual beta

Draw and furnish single-floor homes and shops in meters. **New** offers blank drawing, local PDF/image tracing and five furnished examples. Use the three-step guide or open `/help`, `/privacy` and `/terms` in English or Czech. The public beta needs no AI provider or payment credentials.

Guests and accounts awaiting email verification save in IndexedDB. Use **Verify email** to request a link. Complete verification in the same browser to transfer projects after registering through the editor. The transfer request lasts one day. **Import device projects** in the verified gallery can restart the transfer. Each successful upload removes the corresponding guest copy and its local checkpoints. The latest design and tracing image become the first cloud revision. Download any older versions you want to keep first. Accounts with verified email start in the searchable project gallery.

Use **Objects → Furniture sets** to place a starter layout or save a selection of up to 100 items. Rotate before placement and click to insert independent copies. Guest sets and catalog favorites stay on the device. Sets created in a verified account are private and available across devices.

In **Interior** or **Walk**, open **Graphics and movement** to save, rename, update, reorder or remove viewpoints. Choose a starting view and mode. Shared links open the latest saved tour or plan and support manual navigation, playback and fullscreen. Views that are blocked by later edits need updating. Link recipients can see the design and named views. Tracing images, private sets and layout checks stay private. Revoking a link prevents future loads. Anyone who has already opened the design may retain a copy.

**Export → Download project data** saves JSON including any tracing image. Keep the download private. Use **New → Open project file** to restore it as a new project. Guests can also use **Save & share** to download a file or publish a read-only snapshot. Snapshots use the shared cache for up to 30 days and disappear if the cache is flushed. Choose **Update link** to publish edits or **Revoke link** to stop future access. Keep the original browser data to manage links. Anyone with a link can save a separate copy. Tracing images and layout checks stay out of snapshots. **Settings → Delete account** requires your current password and removes cloud data, with private files queued for cleanup. Guest designs remain in the browser.

Choose Wall and click successive points. Escape finishes the chain. Drag a wall or select it to edit its endpoints. Shift-click selects multiple objects. Use Ctrl/Cmd-Z for undo and Ctrl/Cmd-D to duplicate selected furniture. Walk with WASD or the joystick and drag to turn. Room dimensions default to clear interior measurements. Choose **Centerline** to measure along wall axes. The rectangle tool accepts lengths in m, cm and mm, including decimal commas. Verify estimated dimensions against a known measurement before relying on them.

The editor upgrades version 1 projects to version 2 in memory when opened and writes the new format on save. The previous cloud revision remains available in the database. Fixed furniture uses proportionally scaled GLB models and modular pieces use adjustable procedural geometry. The catalog is shared between the browser and server in `models/catalog.json`. To regenerate the original local assets, run `node scripts/furniture.mjs` followed by `node scripts/previews.mjs` with Playwright Chromium installed and port 5239 free.

The account layouts and interface copy are adapted from the [Thinkycz Laravel Inertia Stack](https://github.com/thinkycz/laravel-inertia-stack/tree/a9ac805c62d35b34131bc03be202b28cc8d4fee2).

## Placing furniture and checking clearances

Select furniture and open **Position & rotation** to enter coordinates or a gap from a wall. While dragging, hold Shift to constrain movement to one axis or Alt/Option to bypass snapping. Shift-click several pieces and choose **Arrange** to align them, distribute them or set a clear gap. A locked piece or the first selected piece anchors alignment and spacing.

Choose **Repeat** for a row or grid. Counts include the original. Set the direction and gaps, check the preview and apply. Each copy can be edited independently. Repeating a group keeps each copy grouped separately. Undo removes the entire repeat in one step.

Open **Review → Draw clearance** and mark the centerline of a passage. Add points at bends and choose **Finish guide**. Edit its name, points or target width later. Home and shop presets start at 0.90 m and 1.20 m respectively. Changing the preset affects new guides. These widths are adjustable design targets and do not certify compliance with local regulations.

Review checks the full route, furniture overlaps, door openings and swings. Select an issue to find it on the plan. Warnings allow saving and exporting. Guides and review settings are private to the editor and are excluded from shared views, PDFs and PNGs.

## Saving and recovering work

Choose the save indicator or **View → Version history** to preview earlier versions, name a checkpoint, restore a design or branch it into another project. Guests retain up to 20 automatic and 10 named checkpoints per project on this browser. Checkpoints reuse the project's tracing image. Cloud history includes every saved revision. Restoring adds a new revision, and older revisions without dates retain their original numbers.

The editor journals pending changes in IndexedDB. Signed-in users can keep editing an already loaded project during an outage. Reconnection retries outstanding saves. Opening the editor with an interrupted draft recovers it, and the gallery offers pending account drafts. If another tab has saved changes, compare the versions and choose which one to keep or save a separate copy. Wait for **Saved** before clearing site data or changing devices. Recovery needs browser storage, and a fresh page load needs connectivity.

## Exporting designs

Choose **Export** in the header or **View → Export** on a phone. PDF output is vector-based, uses embedded DejaVu Sans for Czech text and excludes private references. Select A4 or A3 and a scale from 1:20 to 1:200. Print at actual size (100%) and check the scale bar. Fit-to-page previews are unscaled. Calibrate estimated plans before scaled printing. Use these sheets for planning and presentation.

From any 3D mode, choose PNG for the current camera and lighting at 1280 or 2048 pixels on the longest edge. Both exports run in the browser, are free for guests and owners, and are unavailable on shared links. See `public/DejaVu-LICENSE.txt` for font licensing.

## Local development

Use the Go version in `go.mod` and a Node version supported by `package.json`. Start PostgreSQL and create a database for the app. Keep your local configuration in `.env`. For a new checkout, use `.env.example` as a starting point, set `DATABASE_URL` to your database, and generate an `APP_KEY` if it is empty.

```sh
npm ci
laravel key:generate
laravel migrate
npm run dev
```

Open the address in `APP_URL`, which defaults to `http://localhost:8000`. The development script runs the Go server, queue worker, and Vite together. If you run the server separately, start `go run . queue:work` to deliver verification and password reset emails. The example configuration uses `MAIL_MAILER=log`, so local mail appears in the worker's logs. Configure a real mail transport and sender before delivering mail to users.

After migrating an empty local database, run `laravel db:seed` to create the verified demo account. Sign in with `test@test.com` and password `password`. The seeder skips databases that already contain users and skips staging and production.

## Release checklist

- Build the Go executable and frontend from the same revision. Keep a copy of the previous release and hashed assets. Run the tests below against a disposable PostgreSQL database.
- Set `APP_ENV=production`, `APP_DEBUG=false`, a persistent private `APP_KEY`, the HTTPS `APP_URL`, PostgreSQL `DATABASE_URL`, a private persistent filesystem and a working mail transport. Provide secrets through the server environment. Keep `AI_ENABLED=false` and `BILLING_ENABLED=false` (defaults). Do not seed demo accounts in production.
- The initial per-account limits are `PLANNER_PROJECTS=100`, `PLANNER_SETS=100`, `PLANNER_BYTES=1000000000`. Usage counts saved project documents, thumbnails, revision documents and labels, tracing files and furniture sets. The gallery and help panel display warnings at 80%. Writes exceeding a limit return HTTP 413. Users can still download projects and delete data. Retain disk headroom for database overhead, logs and backups.
- Before migration, stop old workers and drain writes. Take an encrypted PostgreSQL backup with `pg_dump -Fc`, snapshot private storage at the same cutoff and retain both off-host. Restore into an empty staging database with `pg_restore --exit-on-error` and a separate private storage copy. Verify a traced plan, revision restoration and a revoked link. Repeat backups daily and rehearse recovery before public launch.
- Apply forward migrations once with `go run . migrate`. Run the app, queue worker and scheduled tasks under supervision. Run `go run . schedule:run` every minute for file cleanup and release of any outstanding reservations from old installations. Keep logs free of signed URLs, request bodies and share tokens. The local log mailer is for tests only.
- Restrict public routing to the application and its public assets. Configure HTTPS, upload limits compatible with tracing crops, trusted proxy settings and secure session cookies. Probe `/up` and monitor mail failures, queue age, failed jobs, cleanup backlog, disk usage, request latency and HTTP 5xx rates. Exercise registration, verification, password reset and cloud saving with a test mailbox before opening registration.
- Confirm operator identity, privacy contacts, retention periods and applicable terms once hosting is chosen. Test on physical desktop, tablet and phone hardware. Keep the evaluation server private. Do not expose the database, private storage or local development tooling.
- For rollback, pause writes and workers, preserve new data, then restore the last compatible application and assets. Keep AI and billing endpoints blocked at the proxy if the old release lacks the switches. Use the rehearsed database and storage restore only when required, after reconciling changes since the backup.

## Dormant services

The following instructions apply to isolated development of deferred features. Both flags must be explicitly enabled to exercise the old credit-backed generation workflow. Never enable them on the free public deployment.

Manual editing and tracing work without AI credentials. A signed-in project stores its reference crop on the private default filesystem. Set `FILESYSTEM_DISK=s3` and the framework AWS bucket, region and credential settings for private object storage. The original multipage PDF stays in the browser.

### AI import beta

Run the forward migration with `go run . migrate` before restarting the app and queue workers together. Drain older workers before rollout so they cannot process new reservations under the old rules. Existing completed imports keep their projects. The new review workflow uses PostgreSQL for temporary draft documents and raster layers. The original crop stays on the private filesystem.

Set `OPENAI_API_KEY` on the server and worker. `PLANNER_MODEL` defaults to `gpt-4.1` and must accept images and strict JSON schemas. Use a database queue and run `go run . queue:work`. Schedule `go run . schedule:run` once a minute for stalled jobs, preview expiration and private crop cleanup. Monitor pending imports older than 30 minutes and outstanding rows in `import_cleanup`. Failed deletions are retried independently of credit refunds.

1. Choose **Generate with AI**, select a page, rotate it and drag the crop handles. Optionally enter the horizontal width of the entire crop in meters. Changing the crop resets the measurement. Check the preview and consent before sending the cropped JPEG, intended use and optional width. Furniture suggestions use a second request with the recognized plan. No original PDF is sent.
2. One credit is reserved. The beta accepts three new imports per account per rolling 24 hours, including failed or rejected attempts. Repeating the same request ID does not count again. Close the window and return through **My projects → AI imports**.
3. Review the original and server-rendered layers side by side or as an overlay. Colored markers identify checks and repairs. **Accept and edit** spends the reserved credit and creates the first editable revision. A rejection or failure returns the credit. Unreviewed previews expire after 24 hours. Stalled processing is refunded after 30 minutes.
4. In the editor, use **Import review** to focus elements, inspect the original, resolve checks or remove proposed furniture. Use a known length to calibrate estimated dimensions. Diagnostics are private. Furnishing failures leave the architectural draft available.

### Local evaluation

Run `npm run evaluate` from the repository root and open [AI Evaluation](http://127.0.0.1:8139). This starts a separate loopback-only process. It refuses production mode and generates a temporary simulated demo without provider credentials. Open **Explore offline demo** or choose one or more local v2 reports. The normal application has no evaluation routes. The separate origin uses its own IndexedDB database and serves no customer files. Stop the evaluation server with Ctrl+C.

```sh
go run . planner:benchmark --report=/tmp/planner-simulated.json
go run . planner:benchmark --group=pilot --report=/tmp/planner-pilot.json
```

Both commands are offline. Use a new filename or append `--resume` to an interrupted command with matching options. The generator produces 20 dimensioned PDFs and 20 clean scans split evenly between homes and shops, plus 10 harder cases. It renders locally using PDF.js. Geometry, opening indices, main entrances, room polygons, shared edges, wall lengths and the JPEG are hashed together. Development has 30 clean examples, held-out has 10 and difficult has 10. Run `node scripts/benchmark.mjs /path/to/empty/directory >/dev/null` to inspect the sources and labels. Only regenerate the manifest with `node scripts/benchmark.mjs --freeze` following an intentional dataset change and visual review. Rasterizer or font changes can also cause hash differences.

Simulated runs perturb endpoints and deliberately omit the main entrance in case 47. The synthetic chair checks placement logic. The simulation tests the scoring and repair pipeline only. It cannot establish provider accuracy, latency or cost.

#### Paid pilot

The only live mode is `--live --group=pilot --budget=5` with `--report` and server credentials. This opts into external processing of eight frozen synthetic crops, one with and one without furniture for each combination of home/shop and PDF/scan. Verify [GPT-4.1 pricing](https://developers.openai.com/api/docs/models/gpt-4.1) before running. The conservative defaults use USD 2 per million input tokens and USD 8 per million output tokens. Set `--input-price`, `--output-price` and `--max-request` higher if needed. The default allowance is USD 0.40 per attempt. An allowance must cover 131,072 input and 16,384 output tokens at the configured rates. Set a provider spending limit for independent enforcement. Local estimates depend on those rates.

The process reserves the full allowance on disk before each architecture, retry or furniture call. Successful usage releases the unused amount. Unknown outcomes retain the reservation and are never replayed. A single locked checkpoint per local OS account under the user configuration directory in `Planner/pilot-v2` prevents starting a fresh paid run by changing the output filename. Resume with identical flags and `--resume`. A partial run stays inconclusive. Further paid evaluation needs a separate decision. Offline checkpoints live next to their report. No benchmark spends customer credits.

#### Evidence and blind reviews

Use **Cases** to inspect synchronized overlays, repairs, usage and 3D results. Wall coverage uses a 10 cm tolerance after calibration to crop width. Openings match once by type, host direction and position within 20 cm. Rooms require at least 80% polygon intersection over union and matching shared-wall adjacency. Initial and calibrated dimension errors are separate. A missing entrance, incomplete room mapping, footprint overlap below 95%, wall F1 below 95%, opening F1 below 85% or median calibrated length error above 3% fails the automated check. Furniture placement is scored separately with the editor's collision engine.

For a real evaluation use an approved private v2 JSON report. Use the offline report shape as a template. Each real case needs a unique SHA-256 hash, `group` set to `real`, `purpose` set to `Apartment` or `Shop`, a base64 JPEG in `source`, independently labeled `truth`, `polygons`, `adjacency`, `entrances` (zero-based opening indices) and `dimensions` in wall order. Supply the actual provider draft, elapsed seconds and request records. Each case must carry explicit `approved`, `anonymized` and `externalApproved` attestations. Never submit unapproved documents to any external service. No real-document uploader is enabled. Keep all files outside the repository. Reports, browser storage and exported packages can contain private drawings.

1. From **Blind review**, export the filtered, randomized package. It excludes model identity, reference labels and scores. Have the reviewer open only the package in a fresh local workspace.
2. Start the timer, calibrate, make corrections and submit the outcome. Pausing or hiding the tab stops timing. Reopen the same package on the same origin to resume an interrupted task. Export submissions, then open them in the original evaluator window with the matching report selected.
3. **Report** saves the full JSON evidence and **PDF** prints a visual summary. The pricing tab models variable costs, rejection, expiration and payment fees. Currency rates, processing fees and other default inputs are examples. Replace them with verified dated inputs. The per-credit floor is (variable cost per acceptance + fixed fee / package size) divided by (0.25 − percentage fee as a fraction).

A controlled beta needs a complete live report with ten held-out cases and ten distinct approved real plans split evenly between homes and shops. At least nine real cases must pass with minor corrections within five minutes and all main entrances must match. Also require 90% usable architecture and room counts, 95% wall F1 and footprint overlap, 85% opening F1, median calibrated error at most 3% and median latency at most 45 seconds in both groups. The initial pilot alone cannot satisfy this gate. Commercial approval remains pending until willingness to pay is tested.

### Test checkout

Checkout uses one-time test purchases of one or five credits. Configure `STRIPE_SECRET` with a test secret key, `STRIPE_TEST_PRICE` with the one-credit test Price ID, `STRIPE_WEBHOOK_SECRET` with the endpoint signing secret and `APP_URL` with the app origin. Forward test events `checkout.session.completed` and `checkout.session.async_payment_succeeded` to `POST /api/stripe`. Only signed paid sessions matching a recorded purchase grant credits. Live keys are rejected.

Before live pricing, measure provider cost, failed attempts, latency and corrected dimensions across clean plans, scans, rotated drawings and ambiguous documents.

## Verification

```sh
go test ./...
go vet ./...
npm run types:check
npm run check
npm run build
npx playwright install chromium
# Separate terminal, with an isolated development database and APP_URL set
QUEUE_CONNECTION=sync MAIL_MAILER=log go run . serve >storage/framework/browser-mail.log 2>&1
# Test terminal
PLANNER_MAIL_LOG=storage/framework/browser-mail.log npx playwright test --output=storage/framework/browser-results
```

The account tests follow signed verification links from the disposable mail log. Keep it private and remove it when finished. The two mocked AI browser scenarios require both feature flags on an isolated test server and `PLANNER_AI_TESTS=1`. With the local evaluation server running, set `PLANNER_EVALUATION=1` to include blind sessions and evaluation dashboard checks. Run browser tests against a disposable running application. They create accounts and projects. Set `PLANNER_URL` to override the default `http://localhost:8000` and `PLANNER_PDF` to exercise local PDF tracing with a specific file. Set `PLANNER_VISUALS=1` on macOS to compare the row preview, clearance review, five café views and apartment, shop and café exports against the checked-in Chromium snapshots. The layout tests measure review time for 1,000 objects and simulated dragging with 300 chairs. The walkthrough tests report animation frame rates after a warm-up at desktop and phone viewport sizes. Measure on physical devices before drawing conclusions about hardware performance.

The Go feature tests use Laravel's isolated PostgreSQL test databases and fake mail delivery. The test database role needs permission to create databases. Available health and version checks are `/up` and `/api/version`.

## About Laravel

Laravel for Go is a full-stack web framework built for ambitious applications. We believe building software should be a productive, rewarding experience from day one. Laravel gives you everything you need out of the box by handling the foundational pieces of modern web development, such as:

- [Simple, fast routing engine](https://laravel.com/go/docs/routing).
- Expressive [request validation](https://laravel.com/go/docs/validation).
- Multiple back-ends for [session](https://laravel.com/go/docs/session) and [cache](https://laravel.com/go/docs/cache) storage.
- Expressive, intuitive [database ORM](https://laravel.com/go/docs/models).
- Database agnostic [schema migrations](https://laravel.com/go/docs/migrations).
- [Robust background job processing](https://laravel.com/go/docs/queues).
- [Concurrent task management](https://laravel.com/go/docs/tasks).
- [Durable, fault-tolerant workflows](https://laravel.com/go/docs/workflows).
- [Real-time event broadcasting](https://laravel.com/go/docs/broadcasting).
- Modern full-stack frontend integration with [Inertia](https://laravel.com/go/docs/inertia).

Laravel is accessible, powerful, and provides tools required for large, robust applications.

## Learning Laravel

Laravel for Go has extensive and thorough [documentation](https://laravel.com/go/docs), making it a breeze to get started with the framework. If you're new to Laravel for Go, start with the [installation guide](https://laravel.com/go/docs/installation).

## Code of Conduct

In order to ensure that the Laravel community is welcoming to all, please review and abide by the [Code of Conduct](https://laravel.com/docs/contributions#code-of-conduct).

## Security Vulnerabilities

If you discover a security vulnerability within Laravel, please send an e-mail to Taylor Otwell via [taylor@laravel.com](mailto:taylor@laravel.com). All security vulnerabilities will be promptly addressed.

## License

Laravel for Go is open-sourced software licensed under the [MIT license](https://opensource.org/licenses/MIT).
