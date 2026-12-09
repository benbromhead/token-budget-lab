# token-budget-lab

A replayable 2×2 experiment harness that measures whether CLI output filtering and evidence span selection remove different kinds of noise — or pay twice to remove the same boilerplate — with stage-by-stage character accounting and verified code-point receipts.

**Live Demo:** [benbromhead.github.io/token-budget-lab/](https://benbromhead.github.io/token-budget-lab/) — interactive static web UI displaying the archived live `osp-gen1` run (`2026-12-09`) by default, with a one-click toggle to the offline synthetic fixture replay.

## How `osp-gen1` is used

In the two selector arms (`plain_selector` and `filter_selector`), `osp-gen1` acts as an evidence span selector that pulls only the exact lines needed to answer a developer question from noisy CLI stdout, either directly on raw output or after an offline CLI output filter:

1. **Input (`POST /v1/extract`)**: The harness sends the user question and the CLI transcript (either raw `stdout` or output pre-trimmed by the stand-in filter) to `POST /v1/extract` with `model="osp-gen1"`, `effort="auto"`, and `return_evidence=true`.
2. **Exact spans or abstention**: `osp-gen1` returns exact Unicode character offsets (`[start, end)`) pointing to verbatim lines in the submitted transcript — or abstains with zero spans when the answer is not present (including when an upstream filter accidentally deleted it).
3. **Verified handoff**: The harness locally checks every span (`text[start:end] == quote`) and records `raw_stdout`, `selector_input`, and `downstream_context` character counts separately so you can see whether filtering and span selection remove overlapping or distinct noise.

## What it compares

Across 6 synthetic CLI transcripts (`git status`, `rg`, `pytest`), the harness evaluates four arms:
- `plain_none`: raw stdout passed straight through.
- `filter_none`: deterministic offline stand-in output filter (`rtk_standin_offline_v1`, inspired by [RTK](https://github.com/rtk-ai/rtk)).
- `plain_selector`: evidence span selection over raw stdout.
- `filter_selector`: output filtering followed by evidence span selection.

Each row tracks `raw_stdout`, `selector_input`, and `downstream_context` characters separately, verifies exact Unicode code-point slices (`text[start:end] == quote`), and surfaces failure modes like lossy over-filtering (`c06_pytest_warning_overfiltered`, where stripping pytest warnings leaves a valid slice of the wrong line).

## Quickstart

Requires Python 3.11+ (zero runtime dependencies).

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"

# Run the offline 2x2 synthetic fixture replay
python -m demo filter-ablation --mode fixture

# Run tests
python -m pytest -q
```

Export the full 24-row JSON trace with `--json-out trace.json`.

### Interactive Web UI

```bash
# Serve the prebuilt static bundle
python3 -m http.server 8000 --directory web/dist

# Or develop / rebuild (Node.js 22+)
cd web && npm ci && npm run build
```

### Optional Live Mode (Lanius API)

To run the two selector arms (`plain_selector`, `filter_selector`) live against the [Lanius API](https://api.lanius.ai/docs) (`POST /v1/extract`):

```bash
export LANIUS_API_KEY="your-key-here"
python -m demo filter-ablation --mode live --max-calls 15
```

Missing `LANIUS_API_KEY` exits non-zero rather than falling back to fixture mode.

## Measured `osp-gen1` performance (2026-12-09)

Measured directly from [`examples/live_osp_gen1_report.json`](examples/live_osp_gen1_report.json) and [`examples/live_osp_gen1_output.txt`](examples/live_osp_gen1_output.txt) (main coding-agent LLM was not run; character counts are kept separate from unmeasured downstream LLM tokens and no downstream token-savings headline is claimed).

| Metric | Measured Result (`2026-12-09`) |
| --- | --- |
| Endpoint & calls | `POST /v1/extract` (`model=osp-gen1`, `effort=auto`, `return_evidence=true`) · `12` sequential calls (`6` plain + `6` filtered) |
| Live scores | `plain_selector`: **`5/5` right evidence + `1/1` abstention** · `filter_selector`: **`4/5` right evidence + `1/1` abstention** |
| Honest miss | `filter_selector` honestly abstained (`false_abstention`) on `c06_pytest_warning_overfiltered` after the lossy stand-in filter stripped the pytest warning block |
| Valid-span rate | **`9/9` (100%)** verified exact Unicode code-point slices (`5/5` plain, `4/4` filtered) |
| Selector input tokens | **`3,889` tokens** total (`2,596` plain_selector · `1,293` filter_selector) |
| Measured USD cost | **`$0.000117`** total (`$0.000078` plain_selector · `$0.000039` filter_selector) |
| Latency (provider vs e2e) | Avg **`65.2 ms`** provider compute (`48.4–80.6 ms`) vs avg **`1.05 s`** (`1,046.0 ms`) end-to-end client latency |
| Context-char reduction | `plain_selector`: `8,320 → 218` chars (`97.4%` fewer chars) · `filter_selector`: `3,535 → 173` chars (`95.1%` fewer filtered chars; chars ≠ unmeasured downstream LLM tokens) |

### Per-Arm Breakdown (Live Run)

| Arm | Filter | Selector | Right Evidence | Abstain | Valid Spans | Raw Chars | Sel-In Chars | Downstream Chars | Selector Tokens | Measured Cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `plain_none` | plain | no | 5/5 | n/a | n/a | 8,320 | 0 | 8,320 | null | null |
| `filter_none` | stand-in | no | 4/5 | n/a | n/a | 8,320 | 0 | 3,535 | null | null |
| `plain_selector` | plain | yes | 5/5 | 1/1 | 5/5 | 8,320 | 8,320 | 218 | 2,596 | $0.000078 |
| `filter_selector` | stand-in | yes | 4/5 | 1/1 | 4/4 | 8,320 | 3,535 | 173 | 1,293 | $0.000039 |

**Takeaways:**
- `plain_selector` achieved `5/5` right evidence + `1/1` abstention while cutting downstream text from `8,320` to `218` characters (`2,596` selector tokens, `$0.000078`).
- `filter_selector` cut `osp-gen1` input tokens in half (`1,293` vs `2,596`, `$0.000039`), but missed `c06_pytest_warning_overfiltered` because the upstream filter removed the deprecation warning before `osp-gen1` ever saw it.

## Sample Output (Offline Synthetic Fixture Replay)

Captured from `python -m demo filter-ablation --mode fixture` (offline synthetic fixture replay; live API not run; provider tokens/cost are `null` and no live token-savings claim is made). Full output: [`examples/fixture_replay_output.txt`](examples/fixture_replay_output.txt).

```text
Arm              Filter     Sel?  RightEv  Abstain  ValidSp    RawCh  SelInCh  DownCh  SelTok    Cost
plain_none       plain      no    5/5      n/a      n/a         8320        0    8320    null    null
filter_none      stand-in   no    4/5      n/a      n/a         8320        0    3535    null    null
plain_selector   plain      yes   5/5      1/1      5/5         8320     8320     480    null    null
filter_selector  stand-in   yes   4/5      1/1      5/5         8320     3535     334    null    null
```

## License

- Code: [MIT](LICENSE)
- Sample fixtures & captured outputs: [CC0 1.0](DATA_LICENSE.md)
