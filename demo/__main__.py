"""CLI entry point: `python -m demo filter-ablation --mode fixture|live`."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from demo.live_client import DEFAULT_MAX_CALLS, LiveModeError
from demo.runner import execute_filter_ablation, format_terminal_report, write_json_report


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m demo",
        description="Replayable 2x2 experiment: CLI output filtering x evidence span selection.",
    )
    subparsers = parser.add_subparsers(dest="experiment", required=True)

    pr = subparsers.add_parser(
        "filter-ablation",
        help="Run the 2x2 filtering x selection experiment with stage-by-stage accounting.",
    )
    pr.add_argument(
        "--mode",
        choices=("fixture", "live"),
        default="fixture",
        help="Execution mode: 'fixture' (default, 100%% offline synthetic replay) or 'live' (opt-in Lanius API).",
    )
    pr.add_argument(
        "--max-calls",
        type=int,
        default=DEFAULT_MAX_CALLS,
        help=f"Maximum allowed live API calls when --mode live is used (default: {DEFAULT_MAX_CALLS}).",
    )
    pr.add_argument(
        "--json-out",
        type=Path,
        default=None,
        help="Optional path to write full JSON output with stage-by-stage accounting rows.",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    if args.experiment == "filter-ablation":
        try:
            result = execute_filter_ablation(mode=args.mode, max_calls=args.max_calls)
        except LiveModeError as exc:
            print(f"ERROR (--mode live): {exc}", file=sys.stderr)
            return 2

        print(format_terminal_report(result))
        if args.json_out is not None:
            write_json_report(result, args.json_out)
        return 0

    parser.error(f"Unknown experiment: {args.experiment}")
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
