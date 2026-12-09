# token-budget-lab

A replayable 2×2 experiment harness that measures whether CLI output filtering and evidence span selection remove different kinds of noise — or pay twice to remove the same boilerplate — with stage-by-stage character accounting and verified code-point receipts.

**Live Demo:** [benbromhead.github.io/token-budget-lab/](https://benbromhead.github.io/token-budget-lab/) — interactive static web UI running the offline synthetic fixture replay in your browser (no backend, no live API calls).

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
