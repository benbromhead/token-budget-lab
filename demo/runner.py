"""2x2 factorial experiment runner for `filter-ablation` (output filter x span selector)."""

from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any

from demo.accounting import ARMS, StageAccountingRow
from demo.evaluate import grade_non_selector_case, grade_selector_case, summarize_arm
from demo.live_client import (
    DEFAULT_MAX_CALLS,
    SelectorCaseOutput,
    extract_live_span,
    validate_live_preflight,
)
from demo.output_filter import STANDIN_FILTER_VERSION, apply_standin_filter
from demo.receipts import (
    EvidenceReceipt,
    TranscriptCase,
    default_repo_root,
    load_gold_labels,
    load_manifest,
    sha256_digest,
    verify_receipt,
)


def _load_fixture_selector_replay(
    repo_root: Path,
) -> dict[str, Any]:
    path = repo_root / "fixtures" / "synthetic_selector_replay.json"
    return json.loads(path.read_text(encoding="utf-8"))


def _replay_selector_case(
    case: TranscriptCase,
    arm: str,
    submitted_text: str,
    submitted_stage: str,
    replay_payload: dict[str, Any],
) -> SelectorCaseOutput:
    t0 = time.perf_counter()
    expected_digest = sha256_digest(submitted_text)
    raw_entry = replay_payload["arms"][arm][case.case_id]
    status = raw_entry["status"]

    verified: list[EvidenceReceipt] = []
    any_invalid = False
    for sp in raw_entry.get("spans", []):
        candidate = EvidenceReceipt(
            source_id=sp["source_id"],
            repo=case.repo,
            commit=case.commit,
            path=case.path,
            submitted_stage=sp["submitted_stage"],
            submitted_text_digest=sp["submitted_text_digest"],
            char_start=sp["char_start"],
            char_end=sp["char_end"],
            quoted_text=sp["quoted_text"],
            status="verified",
        )
        v = verify_receipt(submitted_text, expected_digest, candidate)
        if not v.is_valid_slice:
            any_invalid = True
        verified.append(v)

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)
    return SelectorCaseOutput(
        status="invalid_span" if any_invalid else status,
        receipts=tuple(verified),
        model=replay_payload.get("model"),
        request_id=None,
        lane=None,
        end_to_end_ms=elapsed_ms,
        provider_latency_ms=None,
        selector_tokens=None,
        selector_measured_cost=None,
        selector_calls=0,
        retries=0,
    )


def execute_filter_ablation(
    *,
    mode: str = "fixture",
    max_calls: int = DEFAULT_MAX_CALLS,
    repo_root: Path | None = None,
) -> dict[str, Any]:
    """Run all 4 arms of the 2x2 filtering x selection experiment with stage accounting."""
    if mode not in ("fixture", "live"):
        raise ValueError(f"Unsupported mode: {mode!r}. Expected 'fixture' or 'live'.")

    root = repo_root or default_repo_root()
    manifest, cases = load_manifest(root)
    gold_labels = load_gold_labels(root)

    api_key = ""
    replay_payload: dict[str, Any] | None = None
    if mode == "live":
        # 2 selector arms (`plain_selector`, `filter_selector`) x N cases
        api_key = validate_live_preflight(required_calls=len(cases) * 2, max_calls=max_calls)
        run_label = f"LIVE LANIUS SELECTOR RUN ({len(cases) * 2} selector calls; main model not run)"
        arm_mode = "live_selector"
        arm_version = "live-extract-v1"
    else:
        replay_payload = _load_fixture_selector_replay(root)
        run_label = "SYNTHETIC FIXTURE REPLAY (offline; live not run)"
        arm_mode = "synthetic_fixture_replay"
        arm_version = str(replay_payload.get("version", "fixture-replay-v1"))

    # Pre-compute deterministic RTK stand-in filter output per case.
    filtered_by_case = {
        c.case_id: apply_standin_filter(c.raw_text, c.tool_kind) for c in cases
    }

    rows_by_arm: dict[str, list[StageAccountingRow]] = {arm: [] for arm in ARMS}
    receipts_log: list[dict[str, Any]] = []
    evidence_log: list[dict[str, Any]] = []

    for case in cases:
        gold = gold_labels[case.case_id]
        fres = filtered_by_case[case.case_id]
        raw_chars = len(case.raw_text)
        raw_bytes = len(case.raw_text.encode("utf-8"))

        # Arm 1: plain_none (unfiltered stdout, no selector)
        outcome, v_span, r_ev, abst, c_abst = grade_non_selector_case(
            case.raw_text, gold, is_filtered=False
        )
        rows_by_arm["plain_none"].append(
            StageAccountingRow(
                case_id=case.case_id,
                arm="plain_none",
                mode="offline_baseline",
                model=None,
                version="plain-v1",
                outcome=outcome,
                valid_span=v_span,
                right_evidence=r_ev,
                abstained=abst,
                correct_abstention=c_abst,
                end_to_end_ms=0.0,
                tool_calls=1,
                input_uncached_tokens=None,
                input_cached_tokens=None,
                output_tokens=None,
                selector_tokens=None,
                measured_cost=None,
                tool_kind=case.tool_kind,
                filter_impl="none",
                filter_is_standin=False,
                raw_stdout_chars=raw_chars,
                raw_stdout_bytes=raw_bytes,
                filtered_stdout_chars=None,
                filtered_stdout_bytes=None,
                filter_local_ms=None,
                selector_input_chars=None,
                selector_input_bytes=None,
                selector_output_chars=None,
                selector_output_bytes=None,
                selector_calls=0,
                selector_measured_cost=None,
                provider_latency_ms=None,
                downstream_context_chars=raw_chars,
                downstream_context_bytes=raw_bytes,
                retries=0,
                submitted_text_digest=case.sha256_digest,
                receipt_count=0,
                notes=gold.get("stacking_regime"),
            )
        )

        # Arm 2: filter_none (RTK stand-in filter, no selector)
        outcome, v_span, r_ev, abst, c_abst = grade_non_selector_case(
            fres.filtered_text, gold, is_filtered=True
        )
        rows_by_arm["filter_none"].append(
            StageAccountingRow(
                case_id=case.case_id,
                arm="filter_none",
                mode="offline_standin_filter",
                model=None,
                version=STANDIN_FILTER_VERSION,
                outcome=outcome,
                valid_span=v_span,
                right_evidence=r_ev,
                abstained=abst,
                correct_abstention=c_abst,
                end_to_end_ms=fres.local_ms,
                tool_calls=1,
                input_uncached_tokens=None,
                input_cached_tokens=None,
                output_tokens=None,
                selector_tokens=None,
                measured_cost=None,
                tool_kind=case.tool_kind,
                filter_impl=fres.filter_impl,
                filter_is_standin=fres.is_standin,
                raw_stdout_chars=raw_chars,
                raw_stdout_bytes=raw_bytes,
                filtered_stdout_chars=fres.filtered_chars,
                filtered_stdout_bytes=fres.filtered_bytes,
                filter_local_ms=fres.local_ms,
                selector_input_chars=None,
                selector_input_bytes=None,
                selector_output_chars=None,
                selector_output_bytes=None,
                selector_calls=0,
                selector_measured_cost=None,
                provider_latency_ms=None,
                downstream_context_chars=fres.filtered_chars,
                downstream_context_bytes=fres.filtered_bytes,
                retries=0,
                submitted_text_digest=fres.filtered_digest,
                receipt_count=0,
                notes=fres.transform_notes,
            )
        )

        # Arm 3 & 4: plain_selector and filter_selector
        for arm, submitted_stage, submitted_text, submitted_digest, used_filter in (
            ("plain_selector", "raw_stdout", case.raw_text, case.sha256_digest, False),
            ("filter_selector", "filtered_stdout", fres.filtered_text, fres.filtered_digest, True),
        ):
            if mode == "fixture":
                assert replay_payload is not None
                sel = _replay_selector_case(case, arm, submitted_text, submitted_stage, replay_payload)
            else:
                sel = extract_live_span(
                    case, submitted_text, submitted_stage, api_key=api_key
                )

            outcome, v_span, r_ev, abst, c_abst = grade_selector_case(
                sel.status,
                sel.receipts,
                gold,
                evidence_receipts=sel.evidence_receipts,
                submitted_text=submitted_text,
            )
            sel_in_chars = len(submitted_text)
            sel_in_bytes = len(submitted_text.encode("utf-8"))
            downstream_text = "\n".join(r.quoted_text for r in sel.receipts if r.is_valid_slice)
            down_chars = len(downstream_text)
            down_bytes = len(downstream_text.encode("utf-8"))
            total_ms = round((fres.local_ms if used_filter else 0.0) + sel.end_to_end_ms, 3)

            row_notes = (
                sel.error_detail
                or (
                    sel.diagnostics_note
                    if sel.diagnostics_note and "ignored " in sel.diagnostics_note
                    else None
                )
                or gold.get("stacking_regime")
            )
            rows_by_arm[arm].append(
                StageAccountingRow(
                    case_id=case.case_id,
                    arm=arm,
                    mode=arm_mode,
                    model=sel.model,
                    version=arm_version,
                    outcome=outcome,
                    valid_span=v_span,
                    right_evidence=r_ev,
                    abstained=abst,
                    correct_abstention=c_abst,
                    end_to_end_ms=total_ms,
                    tool_calls=1 + sel.selector_calls,
                    input_uncached_tokens=None,  # Main coding-agent LLM not invoked
                    input_cached_tokens=None,
                    output_tokens=None,
                    selector_tokens=sel.selector_tokens,
                    measured_cost=sel.selector_measured_cost,
                    tool_kind=case.tool_kind,
                    filter_impl=fres.filter_impl if used_filter else "none",
                    filter_is_standin=fres.is_standin if used_filter else False,
                    raw_stdout_chars=raw_chars,
                    raw_stdout_bytes=raw_bytes,
                    filtered_stdout_chars=fres.filtered_chars if used_filter else None,
                    filtered_stdout_bytes=fres.filtered_bytes if used_filter else None,
                    filter_local_ms=fres.local_ms if used_filter else None,
                    selector_input_chars=sel_in_chars,
                    selector_input_bytes=sel_in_bytes,
                    selector_output_chars=down_chars,
                    selector_output_bytes=down_bytes,
                    selector_calls=sel.selector_calls,
                    selector_measured_cost=sel.selector_measured_cost,
                    provider_latency_ms=sel.provider_latency_ms,
                    downstream_context_chars=down_chars,
                    downstream_context_bytes=down_bytes,
                    retries=sel.retries,
                    submitted_text_digest=submitted_digest,
                    receipt_count=len(sel.receipts),
                    notes=row_notes,
                )
            )

            for r in sel.receipts:
                receipts_log.append(
                    {
                        "case_id": case.case_id,
                        "arm": arm,
                        "source_id": r.source_id,
                        "repo": r.repo,
                        "commit": r.commit,
                        "path": r.path,
                        "submitted_stage": r.submitted_stage,
                        "submitted_text_digest": r.submitted_text_digest,
                        "char_start": r.char_start,
                        "char_end": r.char_end,
                        "line_start": r.line_start,
                        "line_end": r.line_end,
                        "is_valid_slice": r.is_valid_slice,
                        "quoted_text": r.quoted_text,
                        "outcome": outcome,
                    }
                )

            for ev in sel.evidence_receipts:
                evidence_log.append(
                    {
                        "case_id": case.case_id,
                        "arm": arm,
                        "source_id": ev.source_id,
                        "repo": ev.repo,
                        "commit": ev.commit,
                        "path": ev.path,
                        "submitted_stage": ev.submitted_stage,
                        "submitted_text_digest": ev.submitted_text_digest,
                        "char_start": ev.char_start,
                        "char_end": ev.char_end,
                        "line_start": ev.line_start,
                        "line_end": ev.line_end,
                        "is_valid_slice": ev.is_valid_slice,
                        "quoted_text": ev.quoted_text,
                        "outcome": outcome,
                    }
                )

    summaries = [summarize_arm(rows_by_arm[arm], gold_labels).to_dict() for arm in ARMS]
    all_rows = [row.to_dict() for arm in ARMS for row in rows_by_arm[arm]]

    return {
        "fixture_id": manifest["fixture_id"],
        "repo": manifest["repo"],
        "commit": manifest["commit"],
        "mode": mode,
        "run_label": run_label,
        "live_run_executed": mode == "live",
        "filter_standin_notice": (
            f"Offline filter uses deterministic stand-in `{STANDIN_FILTER_VERSION}` "
            "(real `rtk` binary not installed)."
        ),
        "token_claim_disclaimer": (
            "No token-savings headline is claimed from this fixture replay. "
            "Chars/bytes are reported separately from provider tokens and billing; "
            "unmeasured provider/main-model tokens and costs remain null."
        ),
        "normalization": manifest["normalization"],
        "arm_summaries": summaries,
        "case_rows": all_rows,
        "receipts": receipts_log,
        "evidence_spans": evidence_log,
    }


def format_terminal_report(result: dict[str, Any]) -> str:
    """Render a deterministic, readable 2x2 report suitable for README transcripts & examples/."""
    lines: list[str] = []
    lines.append("=" * 96)
    lines.append(f"token-budget-lab | filter-ablation | {result['run_label']}")
    lines.append(f"Fixture: {result['fixture_id']} (repo={result['repo']} @ {result['commit']})")
    lines.append(f"Filter : {result['filter_standin_notice']}")
    if not result["live_run_executed"]:
        lines.append("Status : SYNTHETIC FIXTURE REPLAY — live not run. No token-savings claim made.")
    lines.append("=" * 96)
    lines.append("")

    # 1. 2x2 Arm Summary Matrix
    lines.append("1. 2x2 MATRIX SUMMARY (FILTERING x SPAN SELECTION) — STAGE CHARS & CORRECTNESS")
    lines.append("-" * 96)
    lines.append(
        f"{'Arm':<16} {'Filter':<10} {'Sel?':<5} {'RightEv':<8} {'Abstain':<8} "
        f"{'ValidSp':<8} {'RawCh':>7} {'SelInCh':>8} {'DownCh':>7} {'SelTok':>7} {'Cost':>7}"
    )
    lines.append("-" * 96)
    for s in result["arm_summaries"]:
        filt_short = "stand-in" if s["filter_impl"] != "none" else "plain"
        sel_short = "yes" if s["uses_selector"] else "no"
        right_ev = f"{s['right_evidence_count']}/{s['expected_answerable']}"
        abstain_str = (
            f"{s['correct_abstention_count']}/{s['expected_abstain']}"
            if s["uses_selector"]
            else "n/a"
        )
        valid_str = (
            f"{s['valid_span_count']}/{s['cited_case_count']}"
            if s["uses_selector"]
            else "n/a"
        )
        sel_tok = str(s["sum_selector_tokens"]) if s["sum_selector_tokens"] is not None else "null"
        cost_str = (
            f"${s['sum_measured_cost_usd']:.6f}"
            if s["sum_measured_cost_usd"] is not None
            else "null"
        )
        lines.append(
            f"{s['arm']:<16} {filt_short:<10} {sel_short:<5} {right_ev:<8} {abstain_str:<8} "
            f"{valid_str:<8} {s['sum_raw_stdout_chars']:>7} {s['sum_selector_input_chars']:>8} "
            f"{s['sum_downstream_context_chars']:>7} {sel_tok:>7} {cost_str:>7}"
        )
    lines.append("")
    lines.append(
        "Accounting note: RawCh = raw CLI stdout chars; SelInCh = chars fed into selector stage "
        "(kept separate, never hidden); DownCh = chars reaching main agent. "
        "Main-model uncached/cached/output tokens = null (not run)."
    )
    lines.append("")

    # 2. Per-case 2x2 breakdown (showing overlapping noise vs distinct work vs baseline wins vs failure)
    lines.append("2. PER-CASE STAGE BREAKDOWN (DOWNSTREAM CHARS & OUTCOME ACROSS ALL 4 ARMS)")
    lines.append("-" * 96)
    by_case: dict[str, dict[str, dict[str, Any]]] = {}
    case_order: list[str] = []
    for row in result["case_rows"]:
        cid = row["case_id"]
        if cid not in by_case:
            by_case[cid] = {}
            case_order.append(cid)
        by_case[cid][row["arm"]] = row

    for cid in case_order:
        arms = by_case[cid]
        kind = arms["plain_none"]["tool_kind"]
        regime = arms["plain_none"]["notes"]
        lines.append(f"Case: {cid} ({kind}) — regime: {regime}")
        for arm in ARMS:
            r = arms[arm]
            sel_in = str(r["selector_input_chars"]) if r["selector_input_chars"] is not None else "-"
            v_str = str(r["valid_span"]) if r["valid_span"] is not None else "null"
            re_str = str(r["right_evidence"]) if r["right_evidence"] is not None else "null"
            lines.append(
                f"  {arm:<16} raw={r['raw_stdout_chars']:>4}ch  sel_in={sel_in:>4}  "
                f"down={r['downstream_context_chars']:>4}ch  valid_span={v_str:<5} "
                f"right_ev={re_str:<5} outcome={r['outcome']}"
            )
    lines.append("")

    # 3. Failure condition spotlight (c06 over-filtering + valid_span=True != right_evidence)
    lines.append("3. FAILURE CONDITION SPOTLIGHT: OVER-FILTERING & VALID SLICE != RIGHT EVIDENCE")
    lines.append("-" * 96)
    for rec in result["receipts"]:
        if rec["case_id"] == "c06_pytest_warning_overfiltered":
            lines.append(
                f"  Arm={rec['arm']:<16} stage={rec['submitted_stage']:<15} "
                f"L{rec['line_start']}-L{rec['line_end']} [{rec['char_start']}:{rec['char_end']}] "
                f"valid_slice={rec['is_valid_slice']} outcome={rec['outcome']}"
            )
            lines.append(f"    quote: \"{rec['quoted_text']}\"")
    lines.append("")

    # 4. Sample verified evidence receipt on complementary search case (c03)
    lines.append("4. VERIFIED RECEIPT SPOTLIGHT: COMPLEMENTARY WORK ON SEARCH DECOYS (c03)")
    lines.append("-" * 96)
    for rec in result["receipts"]:
        if rec["case_id"] == "c03_search_auth_timeout_needle":
            lines.append(
                f"  Arm={rec['arm']:<16} stage={rec['submitted_stage']:<15} "
                f"L{rec['line_start']}-L{rec['line_end']} [{rec['char_start']}:{rec['char_end']}] "
                f"digest={rec['submitted_text_digest'][:23]}..."
            )
            lines.append(f"    quote: \"{rec['quoted_text']}\"")

    return "\n".join(lines).rstrip("\n")


def write_json_report(result: dict[str, Any], out_path: Path) -> None:
    """Write the complete structured 2x2 report and per-case accounting rows to JSON."""
    out_path.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
