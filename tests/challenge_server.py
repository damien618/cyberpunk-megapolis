#!/usr/bin/env python3
"""tests/challenge_server.py

Empirical Adversarial Stress Test Suite for serve.py.
Challenges:
  1. HTTP Methods (GET, HEAD, OPTIONS, POST, PUT, DELETE, PATCH, TRACE, INVALID_METHOD)
  2. CORS headers across origins (evil.com, null, arbitrary, preflights)
  3. MIME types for .wasm, .ktx2, .glb, .gltf, .bin, .js, .mjs, .json, .woff2, .webp
  4. 404 handling & server resilience on missing files and path traversal attempts
  5. High concurrency burst stress test (100 parallel connections)
"""

import sys
import os
import http.client
import urllib.request
import urllib.error
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

PORT = 8000
if len(sys.argv) > 1:
    PORT = int(sys.argv[1])

BASE_URL = f"http://127.0.0.1:{PORT}"
HOST = "127.0.0.1"

# Setup scratch test files for MIME verification if needed
SCRATCH_DIR = Path("scratch/mime_test")
SCRATCH_DIR.mkdir(parents=True, exist_ok=True)
dummy_files = {
    "test.ktx2": b"\xABKTX 20\xBB\r\n\x1A\n",
    "test.gltf": b'{"asset":{"version":"2.0"}}',
    "test.bin": b"\x00\x01\x02\x03",
    "test.json": b'{"status":"ok"}',
    "test.woff2": b"wOF2\x00\x01\x00\x00",
}
for name, content in dummy_files.items():
    (SCRATCH_DIR / name).write_bytes(content)

results = []

def record(name, passed, detail=""):
    results.append((name, passed, detail))
    status_str = "✓ PASS" if passed else "✗ FAIL"
    print(f"[{status_str}] {name}: {detail}")

def request_raw(method, path, headers=None, body=None):
    conn = http.client.HTTPConnection(HOST, PORT, timeout=5)
    headers = headers or {}
    conn.request(method, path, body=body, headers=headers)
    resp = conn.getresponse()
    body_data = resp.read()
    # Normalize headers to case-insensitive lower keys
    hdrs = {k.lower(): v for k, v in resp.getheaders()}
    conn.close()
    return resp.status, resp.reason, hdrs, body_data

print(f"\n=======================================================")
print(f"  RUNNING ADVERSARIAL STRESS TESTS AGAINST {BASE_URL}")
print(f"=======================================================")

# --- 1. HTTP METHODS & PREFLIGHT OPTIONS ---
print("\n--- [1] HTTP Methods & OPTIONS Preflights ---")

# 1.1 Standard GET
status, reason, hdrs, body = request_raw("GET", "/index.html")
record(
    "HTTP GET /index.html",
    status == 200 and b"<!DOCTYPE html>" in body[:100],
    f"Status: {status}, Body len: {len(body)}"
)

# 1.2 HEAD request
status, reason, hdrs, body = request_raw("HEAD", "/index.html")
record(
    "HTTP HEAD /index.html",
    status == 200 and len(body) == 0,
    f"Status: {status}, Body len: {len(body)} (must be 0)"
)

# 1.3 OPTIONS preflight
status, reason, hdrs, body = request_raw("OPTIONS", "/index.html")
opt_cors = hdrs.get("access-control-allow-origin") == "*"
opt_methods = "OPTIONS" in hdrs.get("access-control-allow-methods", "")
record(
    "HTTP OPTIONS preflight",
    status == 204 and len(body) == 0 and opt_cors and opt_methods,
    f"Status: {status}, Methods: {hdrs.get('access-control-allow-methods')}, Origin: {hdrs.get('access-control-allow-origin')}"
)

# 1.4 Unsupported Methods (POST, PUT, DELETE, PATCH, TRACE, BOGUS)
for method in ["POST", "PUT", "DELETE", "PATCH", "TRACE", "BOGUS"]:
    try:
        status, reason, hdrs, body = request_raw(method, "/index.html", body=b"test_payload" if method in ["POST", "PUT", "PATCH"] else None)
        cors_hdr = hdrs.get("access-control-allow-origin")
        # BaseHTTPRequestHandler returns 501 Unsupported method ('...')
        record(
            f"HTTP {method} handling",
            status == 501 and cors_hdr == "*",
            f"Status: {status} (Expected 501 Unsupported), CORS header: {cors_hdr}"
        )
    except Exception as e:
        record(f"HTTP {method} handling", False, f"Exception: {e}")

# Verify server is still alive after bad methods
status, _, _, _ = request_raw("GET", "/index.html")
record("Server liveness after unsupported methods", status == 200, f"Status: {status}")

# --- 2. CORS AND ORIGIN TESTING ---
print("\n--- [2] CORS & Origin Header Variations ---")

origins_to_test = [
    "http://evil.com",
    "http://attacker.local:8080",
    "null",
    "https://megapolis.cyberpunk:9443",
    "chrome-extension://someextensionid",
    "",
]

for origin in origins_to_test:
    h = {"Origin": origin} if origin else {}
    status, _, hdrs, _ = request_raw("GET", "/index.html", headers=h)
    origin_header = hdrs.get("access-control-allow-origin")
    record(
        f"CORS Origin '{origin}'",
        status == 200 and origin_header == "*",
        f"Access-Control-Allow-Origin: {origin_header}"
    )

# Preflight with custom headers
preflight_headers = {
    "Origin": "http://evil.com",
    "Access-Control-Request-Method": "GET",
    "Access-Control-Request-Headers": "X-Requested-With, Authorization, Content-Type",
}
status, _, hdrs, _ = request_raw("OPTIONS", "/vendor/draco/draco_decoder.wasm", headers=preflight_headers)
record(
    "Preflight with custom requested headers",
    status == 204 and hdrs.get("access-control-allow-headers") == "*" and hdrs.get("access-control-allow-origin") == "*",
    f"Status: {status}, Allow-Headers: {hdrs.get('access-control-allow-headers')}"
)

# --- 3. MIME TYPE VERIFICATION ---
print("\n--- [3] MIME Type Conformance Verification ---")

mime_test_targets = [
    ("/vendor/basis/basis_transcoder.wasm", "application/wasm"),
    ("/vendor/draco/draco_decoder.wasm", "application/wasm"),
    ("/glb/Car.glb", "model/gltf-binary"),
    ("/vendor/three/three.module.js", "text/javascript"),
    ("/vendor/addons/libs/meshopt_decoder.module.js", "text/javascript"),
    ("/textures/CP_Slums_Pack_02_E.webp", "image/webp"),
    ("/scratch/mime_test/test.ktx2", "image/ktx2"),
    ("/scratch/mime_test/test.gltf", "model/gltf+json"),
    ("/scratch/mime_test/test.bin", "application/octet-stream"),
    ("/scratch/mime_test/test.json", "application/json"),
    ("/scratch/mime_test/test.woff2", "font/woff2"),
]

for path, expected_mime in mime_test_targets:
    status, _, hdrs, _ = request_raw("HEAD", path)
    content_type = hdrs.get("content-type", "").split(";")[0].strip()
    record(
        f"MIME {Path(path).suffix} ({path})",
        status == 200 and content_type == expected_mime,
        f"Status: {status}, Content-Type: '{content_type}' (expected '{expected_mime}')"
    )

# --- 4. 404 RESILIENCE & PATH TRAVERSAL RESISTANCE ---
print("\n--- [4] 404 Non-existent Files & Adversarial Paths ---")

missing_files = [
    "/nonexistent_file_xyz.ktx2",
    "/vendor/missing_transcoder.wasm",
    "/textures/deep/path/that/does/not/exist.webp",
    "/glb/ghost_model.glb",
]

for missing_path in missing_files:
    status, _, hdrs, _ = request_raw("GET", missing_path)
    cors_hdr = hdrs.get("access-control-allow-origin")
    record(
        f"Missing file 404: {missing_path}",
        status == 404 and cors_hdr == "*",
        f"Status: {status}, CORS on 404: {cors_hdr}"
    )

# Adversarial path traversal attempts
traversal_attempts = [
    "/../../../../etc/passwd",
    "/vendor/../../../../etc/shadow",
    "/..%2F..%2F..%2Fetc%2Fpasswd",
    "/%2e%2e%2f%2e%2e%2fetc/passwd",
    "/./././././index.html",
    "/index.html?v=173.0&param=test#hash",
    "///index.html",
]

for trav_path in traversal_attempts:
    try:
        status, _, hdrs, body = request_raw("GET", trav_path)
        # Should NOT return /etc/passwd contents (root:x:)
        safe = (status in [200, 301, 400, 404]) and (b"root:x:" not in body)
        record(
            f"Adversarial Path: {trav_path}",
            safe,
            f"Status: {status}, Safe response (no system file leak)"
        )
    except Exception as e:
        record(f"Adversarial Path: {trav_path}", False, f"Exception: {e}")

# Test null-byte injection resilience
# In standard Python http.server, null byte raises ValueError in the worker thread.
# Verify that the server gracefully drops/closes connection without killing the daemon process.
null_byte_safe = False
try:
    status, _, _, _ = request_raw("GET", "/index.html%00.jpg")
    null_byte_safe = True
except (http.client.RemoteDisconnected, ConnectionResetError, BrokenPipeError):
    # Expected worker socket closure on ValueError in python stdlib http.server
    null_byte_safe = True

# Verify server process is still alive and serving normally
status, _, _, _ = request_raw("GET", "/index.html")
record(
    "Null-byte path attack isolation & server survival",
    null_byte_safe and status == 200,
    f"Connection safely closed without crashing server process. Post-attack status: {status}"
)

# --- 5. HIGH CONCURRENCY BURST STRESS TEST ---
print("\n--- [5] Concurrency Burst Stress Test (100 parallel requests) ---")

def worker_req(req_id):
    path = "/index.html" if req_id % 3 == 0 else ("/vendor/basis/basis_transcoder.wasm" if req_id % 3 == 1 else "/nonexistent_burst.ktx2")
    try:
        status, _, _, _ = request_raw("GET", path)
        expected = 404 if "nonexistent" in path else 200
        return (status == expected)
    except Exception:
        return False

total_requests = 100
with ThreadPoolExecutor(max_workers=20) as executor:
    futures = [executor.submit(worker_req, i) for i in range(total_requests)]
    concurrent_results = [f.result() for f in as_completed(futures)]

success_count = sum(concurrent_results)
record(
    f"Burst 100 parallel connections across pool",
    success_count == total_requests,
    f"{success_count}/{total_requests} connections completed cleanly"
)

# Clean up scratch files
import shutil
shutil.rmtree(SCRATCH_DIR, ignore_errors=True)

# --- SUMMARY ---
passed_total = sum(1 for _, p, _ in results if p)
failed_total = sum(1 for _, p, _ in results if not p)
print(f"\n=======================================================")
print(f"  SERVER CHALLENGE SUMMARY: {passed_total} PASSED, {failed_total} FAILED (TOTAL {len(results)})")
print(f"=======================================================\n")

if failed_total > 0:
    sys.exit(1)
sys.exit(0)
