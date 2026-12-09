# token-budget-lab

A replayable 2×2 experiment harness that measures whether CLI output filtering and evidence span selection remove different kinds of noise — or pay twice to remove the same boilerplate — with stage-by-stage character accounting and verified code-point receipts.

**Live Demo:** [benbromhead.github.io/token-budget-lab/](https://benbromhead.github.io/token-budget-lab/) — interactive static web UI displaying the archived live `osp-gen1` run (`2026-12-09`) by default, with a one-click toggle to the offline synthetic fixture replay.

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

## Live `osp-gen1` Run (2026-12-09)

Executed live against the Lanius API (`POST /v1/extract`, `model=osp-gen1`, `effort=auto`, `return_evidence=true`, 12 sequential selector calls across `plain_selector` and `filter_selector`; avg `65.2 ms` provider compute / `1.05 s` end-to-end; `3,889` total selector input tokens; `$0.000117` total billed cost; main coding-agent LLM not run). Full captured artifacts: [`examples/live_osp_gen1_output.txt`](examples/live_osp_gen1_output.txt) and [`examples/live_osp_gen1_report.json`](examples/live_osp_gen1_report.json).

| Arm | Filter | Selector | Right Evidence | Abstain | Valid Spans | Raw Chars | Sel-In Chars | Downstream Chars | Selector Tokens | Measured Cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `plain_none` | plain | no | 5/5 | n/a | n/a | 8,320 | 0 | 8,320 | null | null |
| `filter_none` | stand-in | no | 4/5 | n/a | n/a | 8,320 | 0 | 3,535 | null | null |
| `plain_selector` | plain | yes | 5/5 | 1/1 | 5/5 | 8,320 | 8,320 | 218 | 2,596 | $0.000078 |
| `filter_selector` | stand-in | yes | 4/5 | 1/1 | 4/4 | 8,320 | 3,535 | 173 | 1,293 | $0.000039 |

**Honest misses & findings:**
- `plain_selector` achieved `5/5` right evidence + `1/1` abstention with `218` downstream characters (`2,596` selector tokens, `$0.000078`).
- `filter_selector` cut selector input tokens in half (`1,293` vs `2,596`, `$0.000039`), but honestly abstained (`false_abstention`) on `c06_pytest_warning_overfiltered` because the lossy upstream stand-in filter stripped the deprecation warning block before the selector ever saw it.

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
