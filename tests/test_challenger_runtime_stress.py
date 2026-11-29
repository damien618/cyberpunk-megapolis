#!/usr/bin/env python3
"""
Adversarial Runtime Stress Test Harness
Challenger 2 — Milestone 2 Phase 2
Tests Phase 1 Playwright Loader Verification Harness under rapid sequential
and concurrent multi-process stress.
"""

import sys
import os
import subprocess
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PYTHON = str(ROOT / ".venv/bin/python3")

def run_single_playwright_test(run_id, port=8000):
    cmd = [PYTHON, str(ROOT / "tests/test_loader_playwright.py"), str(port)]
    start = time.time()
    proc = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
    dur = time.time() - start
    
    stdout = proc.stdout
    stderr = proc.stderr
    
    passed = (proc.returncode == 0) and ("6/6 passed (0 failed)" in stdout)
    
    # Check for unexpected console or page errors
    has_page_error = "Page Errors:" in stderr or "Page Errors:" in stdout
    has_fatal_error = "FATAL:" in stderr or "FATAL:" in stdout
    has_timeout = "TIMEOUT:" in stderr or "TIMEOUT:" in stdout
    
    return {
        "run_id": run_id,
        "returncode": proc.returncode,
        "duration": dur,
        "passed": passed,
        "has_page_error": has_page_error,
        "has_fatal_error": has_fatal_error,
        "has_timeout": has_timeout,
        "stdout": stdout,
        "stderr": stderr
    }

def main():
    print("=" * 70)
    print("CYBERPUNK MEGAPOLIS — RUNTIME PLAYWRIGHT ADVERSARIAL STRESS HARNESS")
    print("=" * 70)
    
    total_runs = 0
    passed_runs = 0
    failures = []
    
    # Phase 1: Rapid Sequential Invocations
    print("\n--- STAGE 1: Rapid Sequential Burst (3 runs) ---")
    for i in range(1, 4):
        res = run_single_playwright_test(f"Seq-{i}")
        total_runs += 1
        if res["passed"] and not (res["has_page_error"] or res["has_fatal_error"] or res["has_timeout"]):
            passed_runs += 1
            print(f"  ✓ Run {res['run_id']} PASSED in {res['duration']:.2f}s (6/6 tests ok)")
        else:
            failures.append(res)
            print(f"  ✗ Run {res['run_id']} FAILED in {res['duration']:.2f}s")
            print(f"    Return code: {res['returncode']}")
            print(f"    Stderr: {res['stderr'][:200]}")

    # Phase 2: Concurrent Multi-Process Invocations
    print("\n--- STAGE 2: Concurrent Invocations (3 simultaneous processes) ---")
    with ThreadPoolExecutor(max_workers=3) as executor:
        futures = {
            executor.submit(run_single_playwright_test, f"Conc-{i}", 8000 + i): i
            for i in range(1, 4)
        }
        for future in as_completed(futures):
            res = future.result()
            total_runs += 1
            if res["passed"] and not (res["has_page_error"] or res["has_fatal_error"] or res["has_timeout"]):
                passed_runs += 1
                print(f"  ✓ Run {res['run_id']} PASSED in {res['duration']:.2f}s (6/6 tests ok)")
            else:
                failures.append(res)
                print(f"  ✗ Run {res['run_id']} FAILED in {res['duration']:.2f}s")
                print(f"    Stderr: {res['stderr'][:200]}")

    print("\n" + "=" * 70)
    print(f"STRESS TEST SUMMARY: {passed_runs}/{total_runs} runs PASSED ({(passed_runs/total_runs)*100:.1f}%)")
    print("=" * 70)

    if failures:
        print(f"CRITICAL: {len(failures)} runs failed during stress test!")
        sys.exit(1)
    else:
        print("ALL CONCURRENT & SEQUENTIAL RUNS PASSED WITH 100% SUCCESS AND 0 ERRORS.")
        sys.exit(0)

if __name__ == '__main__':
    main()
