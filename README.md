# Playwright Sharding

A Playwright test project that runs Chromium login checks against [ScriptedQA](https://www.scriptedqa.com/) and demonstrates splitting tests into four CI shards. GitHub Actions also produces Playwright and Allure reports and publishes the Allure report to GitHub Pages on pushes to the configured branches.

## Requirements

- Node.js 22.x and npm
- Git
- Network access to `www.scriptedqa.com`
- Chromium for local test runs

## Install

From the repository root:

```sh
npm ci
npx playwright install chromium
```

The browser install is generally needed for local runs. The GitHub Actions workflow uses the Playwright Docker image, which includes the browser dependencies.

## Run tests

Run the complete suite:

```sh
npx playwright test
```

Run a single spec:

```sh
npx playwright test tests/login1.spec.ts
```

Run the Chromium project explicitly:

```sh
npx playwright test --project=chromium
```

Run one of the four shards locally:

```sh
npx playwright test --shard=1/4
```

The other shard indexes are `2/4`, `3/4`, and `4/4`. A single shard runs only its portion of the suite; GitHub Actions starts all four shards in parallel and merges their reports.

The project does not define npm scripts, so invoke Playwright with `npx` rather than `npm test`.

## Run a shard in Docker

The CI workflow runs tests inside `mcr.microsoft.com/playwright:v1.66.1-noble`. With Docker Desktop running, this PowerShell command runs shard 1 of 4 from the repository root and writes reports to the working tree. An anonymous Docker volume keeps the container's Linux `node_modules` separate from any Windows `node_modules` directory:

```powershell
$repo = (Get-Location).Path
docker run --rm --ipc=host `
  --mount "type=bind,source=$repo,target=/work" `
  --mount "type=volume,target=/work/node_modules" `
  --workdir /work `
  mcr.microsoft.com/playwright:v1.66.1-noble `
  bash -lc "npm ci && npx playwright test --shard=1/4 --reporter=blob,allure-playwright"
```

Change `1/4` to `2/4`, `3/4`, or `4/4` to run a different shard. This command runs only one shard; GitHub Actions runs all four concurrently and collects each shard's `blob-report/` and `allure-results/` output as separate artifacts.

## Reports

The configured local reporters produce:

- `playwright-report/` - interactive Playwright HTML report
- `allure-results/` - raw Allure test results

Open the Playwright report after a run:

```sh
npx playwright show-report
```

Generate and open an Allure report:

```sh
npx allure generate ./allure-results --clean -o ./allure-report
npx allure open ./allure-report
```

Playwright screenshots, videos, and traces are captured according to the settings in `playwright.config.ts`; test output and report directories are ignored by Git.

## Tests and test data

The specs are `tests/login1.spec.ts` through `tests/login8.spec.ts`. Each opens the ScriptedQA login page, submits the sample login inputs defined in the spec, and checks that navigation reaches `/home`.

There are no separate fixture, data, or `.env` files required by the current tests. Login inputs are currently embedded in the spec files. Do not put real account credentials in source files or this README; use GitHub Actions secrets or local environment variables if the tests are adapted to use a private account.

## Configuration

| File | Purpose |
| --- | --- |
| `playwright.config.ts` | Test directory, CI-only retries/workers and `forbidOnly`, reporters, browser project, and failure artifacts. |
| `tsconfig.json` | TypeScript target/module settings and Node type definitions. |
| `package.json` | Development dependencies: Playwright, Node type definitions, and Allure. |
| `package-lock.json` | Locks npm dependency versions for reproducible installs. |
| `.github/workflows/playwright.yml` | GitHub Actions test sharding, report merging, artifact uploads, and Pages deployment. |

Important Playwright settings:

- Tests are discovered under `tests/` and run fully in parallel.
- The only enabled project is Chromium with the Desktop Chrome device profile.
- On CI (`CI` is set), `forbidOnly` is enabled, retries are set to 2, and workers are set to 4. Locally, retries are disabled and Playwright chooses the worker count.
- Screenshots are saved on failure, videos are retained on failure, and traces are recorded on the first retry.
- The configured local reporters are line, HTML, and Allure.

## GitHub Actions and GitHub Pages

The workflow runs on pushes and pull requests targeting `main` or `master`. It runs four matrix shards concurrently in the `mcr.microsoft.com/playwright:v1.66.1-noble` container with Node.js 22. Each shard uploads uniquely named Playwright blob and Allure result artifacts.

### Shard execution

The workflow uses a matrix index and the shared `SHARD_TOTAL: 4` value to run one quarter of the tests per job:

```yaml
env:
  SHARD_TOTAL: 4
strategy:
  fail-fast: false
  matrix:
    shardIndex: [1, 2, 3, 4]
container:
  image: mcr.microsoft.com/playwright:v1.66.1-noble
  options: --init --ipc=host
steps:
  - run: npm ci
  - run: npx playwright test --shard=${{ matrix.shardIndex }}/${{ env.SHARD_TOTAL }} --reporter=blob,allure-playwright
    env:
      HOME: /root
  - uses: actions/upload-artifact@v6
    if: ${{ !cancelled() }}
    with:
      name: blob-report-${{ matrix.shardIndex }}
      path: blob-report
      retention-days: 1
  - uses: actions/upload-artifact@v6
    if: ${{ !cancelled() }}
    with:
      name: allure-results-${{ matrix.shardIndex }}
      path: allure-results
      retention-days: 1
```

### Merge the shard reports

The merge job downloads every shard's blob artifact into one directory. `merge-multiple: true` puts the report files together so Playwright can generate a single HTML report:

```yaml
- uses: actions/download-artifact@v8
  with:
    path: all-blob-reports
    pattern: blob-report-*
    merge-multiple: true

- run: npx playwright merge-reports --reporter=html ./all-blob-reports

- uses: actions/upload-artifact@v6
  with:
    name: playwright-html-report
    path: playwright-report
    retention-days: 7
```

Allure results are merged the same way, then turned into one report:

```yaml
- uses: actions/download-artifact@v8
  with:
    path: all-allure-results
    pattern: allure-results-*
    merge-multiple: true

- run: npx allure generate ./all-allure-results --clean -o ./allure-report

- uses: actions/upload-artifact@v6
  with:
    name: allure-html-report
    path: allure-report
    retention-days: 7
```

These are the report-generation steps used by the workflow. For a local merge, first place all four shard blob files in `all-blob-reports/` and all four shard result sets in `all-allure-results/`, then run the same two commands:

```sh
npx playwright merge-reports --reporter=html ./all-blob-reports
npx allure generate ./all-allure-results --clean -o ./allure-report
```

For Pages deployment:

1. In the repository's **Settings → Pages**, set the source to **GitHub Actions**.
2. Push to `main` or `master`. Pull request runs create reports but do not deploy Pages.
3. The workflow uploads the Allure report and deploys it to the repository's GitHub Pages site.

The workflow requests `pages: write` and `id-token: write` for deployment. The uploaded Playwright HTML and Allure HTML report artifacts are retained for seven days; shard result artifacts are retained for one day.
