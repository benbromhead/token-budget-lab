# token-budget-lab

Cut noisy CLI output (`git status`, `rg`, `pytest`) before feeding it to an AI coding assistant — testing when log filtering and targeted `osp-gen1` extraction work together, when raw output is already tiny enough, and when aggressive log filtering accidentally deletes the warning you actually needed.

**Live Demo:** [benbromhead.github.io/token-budget-lab/](https://benbromhead.github.io/token-budget-lab/) — interactive static web UI displaying the archived live `osp-gen1` run (`2026-12-09`) by default, with a one-click toggle to the offline synthetic fixture replay.

## How `osp-gen1` is used

When an AI coding assistant runs terminal commands, verbose logs can flood its context window. In the two extraction arms (`plain_selector` and `filter_selector`), `osp-gen1` pulls only the relevant error, status, or config lines needed to answer your question — either directly from raw CLI output or after an offline log filter:

1. **Input (`POST /v1/extract`)**: Send the developer question and the CLI output (either raw `stdout` or logs pre-trimmed by the stand-in filter) to `POST /v1/extract` with `model="osp-gen1"`, `effort="auto"`, and `return_evidence=true`.
2. **Targeted extraction or abstention**: `osp-gen1` returns only the verbatim lines that answer the question — or says "not found" (abstains) when the answer isn't present, including when an overly aggressive upstream log filter accidentally deleted a warning.
3. **Clean context handoff**: The harness verifies every extracted quote matches the CLI output verbatim and tracks raw output, filtered output, and final context sizes separately so you can see how to keep downstream context small without losing warnings.

## What it compares

Across 6 CLI transcripts (`git status`, `rg`, `pytest`), the harness compares four strategies:
- `plain_none`: raw CLI output passed straight through (baseline — already tiny on short outputs like `rg_tiny_currency`).
- `filter_none`: deterministic offline stand-in log filter (`rtk_standin_offline_v1`, inspired by [RTK](https://github.com/rtk-ai/rtk)).
- `plain_selector`: targeted `osp-gen1` extraction directly over raw CLI output.
- `filter_selector`: log filtering followed by targeted `osp-gen1` extraction.

Each run tracks raw output, filtered input, and final context characters separately, confirms every extracted quote appears verbatim in the log, and surfaces failure modes like over-filtering (`c06_pytest_warning_overfiltered`, where stripping pytest's warnings block deletes the deprecation warning you asked about).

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

To run the two `osp-gen1` extraction arms (`plain_selector`, `filter_selector`) live against the [Lanius API](https://api.lanius.ai/docs) (`POST /v1/extract`):

```bash
export LANIUS_API_KEY="your-key-here"
python -m demo filter-ablation --mode live --max-calls 15
```

Missing `LANIUS_API_KEY` exits non-zero rather than falling back to fixture mode.

## Measured `osp-gen1` performance (2026-12-09)

Measured directly from [`examples/live_osp_gen1_report.json`](examples/live_osp_gen1_report.json) and [`examples/live_osp_gen1_output.txt`](examples/live_osp_gen1_output.txt) (main coding-agent LLM was not run; character counts are kept separate from unmeasured downstream LLM tokens and no downstream LLM token-savings headline is claimed).

| Metric | Measured Result (`2026-12-09`) |
| --- | --- |
| Endpoint & calls | `POST /v1/extract` (`model=osp-gen1`, `effort=auto`, `return_evidence=true`) · `12` sequential calls (`6` plain + `6` filtered) |
| Live scores | `plain_selector`: **`5/5` right evidence + `1/1` abstention** · `filter_selector`: **`4/5` right evidence + `1/1` abstention** |
| Honest miss | `filter_selector` honestly abstained (`false_abstention`) on `c06_pytest_warning_overfiltered` after the lossy stand-in log filter stripped the pytest warning block |
| Verbatim quote match | **`9/9` (100%)** exact matching lines (`5/5` plain, `4/4` filtered) |
| `osp-gen1` input tokens | **`3,889` tokens** total (`2,596` plain_selector · `1,293` filter_selector) |
| Measured USD cost | **`$0.000117`** total (`$0.000078` plain_selector · `$0.000039` filter_selector) |
| Latency (provider vs e2e) | Avg **`65.2 ms`** provider compute (`48.4–80.6 ms`) vs avg **`1.05 s`** (`1,046.0 ms`) end-to-end client latency |
| Context-char reduction | `plain_selector`: `8,320 → 218` chars (`97.4%` smaller) · `filter_selector`: `3,535 → 173` chars (`95.1%` smaller than filtered input; chars ≠ unmeasured downstream LLM tokens) |

### Per-Arm Breakdown (Live Run)

| Arm | Log Filter | `osp-gen1` | Right Evidence | Abstain | Verbatim Quotes | Raw Chars | Sent to `osp-gen1` | Final Context Chars | `osp-gen1` Tokens | Measured Cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `plain_none` | none | no | 5/5 | n/a | n/a | 8,320 | 0 | 8,320 | null | null |
| `filter_none` | stand-in | no | 4/5 | n/a | n/a | 8,320 | 0 | 3,535 | null | null |
| `plain_selector` | none | yes | 5/5 | 1/1 | 5/5 | 8,320 | 8,320 | 218 | 2,596 | $0.000078 |
| `filter_selector` | stand-in | yes | 4/5 | 1/1 | 4/4 | 8,320 | 3,535 | 173 | 1,293 | $0.000039 |

**Takeaways:**
- `plain_selector` found `5/5` right lines + `1/1` abstention while cutting final context from `8,320` to `218` characters (`2,596` `osp-gen1` tokens, `$0.000078`).
- `filter_selector` cut `osp-gen1` input tokens in half (`1,293` vs `2,596`, `$0.000039`), but missed `c06_pytest_warning_overfiltered` because the upstream log filter deleted the deprecation warning before `osp-gen1` ever saw it.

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
