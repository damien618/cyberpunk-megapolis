# Handoff Report: Test Harness CLI Arguments & Console Error Filtering Analysis

**File**: `.agents/teamwork/explorer_m1_it2_harness/handoff.md`  
**Agent**: Explorer 1 (Iteration 2 — Harness CLI & Filter Explorer)  
**Roles**: explorer, analyst  
**Date**: 2026-11-10T21:12:00Z  
**Target Milestone**: Milestone 1 (Shared Loader Infrastructure & Runtime Verification Harness)  
**Target File**: `tests/test_loader_playwright.py`

---

## 1. Observation

### 1.1 CLI Positional Port Argument Crash (Exit Code 2)
- Command executed:
  ```bash
  .venv/bin/python3 tests/test_loader_playwright.py 8000
  ```
- Verbatim terminal output:
  ```
  usage: test_loader_playwright.py [-h] [--port PORT] [--timeout TIMEOUT]
                                   [--json-out JSON_OUT] [--url URL] [--headed]
  test_loader_playwright.py: error: unrecognized arguments: 8000
  ```
- Exit code: `2`.
- Direct inspection of `tests/test_loader_playwright.py:248-265`:
  ```python
  def main():
      parser = argparse.ArgumentParser(description='Automated Playwright runner for test_loader.html')
      parser.add_argument('--port', type=int, default=8000, help='Port for HTTP server (default 8000)')
      parser.add_argument('--timeout', type=int, default=35, help='Timeout in seconds (default 35)')
      parser.add_argument('--json-out', type=str, default=None, help='Output path for JSON results')
      parser.add_argument('--url', type=str, default=None, help='Direct URL override')
      parser.add_argument('--headed', action='store_true', help='Run headed browser')
      args = parser.parse_args()

      success = run_loader_verification(
          port=args.port,
          timeout_sec=args.timeout,
          headless=not args.headed,
          json_out=args.json_out,
          url=args.url,
      )
      sys.exit(0 if success else 1)
  ```
  Only option flag `--port` is registered in `argparse`. No positional argument is recognized, causing `argparse` to immediately reject positional port parameters with exit code 2.

### 1.2 Python `argparse` Destination Collision Trap
- Direct empirical testing revealed a critical trap when combining positional and flag arguments targeting the same attribute name in Python's standard `argparse` library:
  ```python
  p = argparse.ArgumentParser()
  p.add_argument('port', nargs='?', type=int, default=8000)
  p.add_argument('--port', type=int, default=None)
  args = p.parse_args(['--port', '9000'])
  print(args.port)  # OUTPUTS: 8000 (BUG: 9000 is silently overwritten by positional default!)
  ```
- If a positional argument is declared as `port` with `default=8000` (or `default=None` while sharing `dest='port'`), `argparse` processes unsupplied positional arguments after flags, unconditionally clobbering the flag value in `Namespace`.
- To avoid destination collision, the positional argument must use a distinct destination (e.g. `pos_port`) with `metavar='port'`, or resolve via explicit precedence.

### 1.3 Console Error Behavior During Fallback Testing
- In `test_loader.html:474`, Test 5 calls `AssetManager.loadCompressedTexture(renderer, './textures/CP_Floor_Tiles_A.webp', ...)`.
- In `src/loaders/AssetManager.js:184-185`, the loader probes `./textures/CP_Floor_Tiles_A.ktx2` via `ktx2Loader.loadAsync()`.
- Because `.ktx2` files are generated in Milestone 2, this HTTP request receives a 404 Not Found response.
- In Chromium (Playwright headless shell), an HTTP 404 response to a network fetch triggers a browser console message:
  ```
  type: 'error'
  text: 'Failed to load resource: the server responded with a status of 404 (Not Found)'
  location: {'url': 'http://127.0.0.1:8000/textures/CP_Floor_Tiles_A.ktx2', 'line': 0, 'column': 0, ...}
  ```
- In `tests/test_loader_playwright.py:144-149`:
  ```python
  page.on(
      'console',
      lambda m: console_errors.append(m.text)
      if m.type == 'error' and not any(b in m.text for b in BENIGN_CONSOLE)
      else console_logs.append(f'[{m.type}] {m.text}'),
  )
  ```
- If `Failed to load resource: the server responded with a status of 404` is absent from `BENIGN_CONSOLE`, the message is appended to `console_errors`, and line 235 terminates execution with exit code 1.
- Current status in `tests/test_loader_playwright.py:45-52`:
  Line 51 currently contains `'Failed to load resource: the server responded with a status of 404'`.
  When run with `.venv/bin/python3 tests/test_loader_playwright.py --port 8000`, the test suite completes and exits with code 0 (6/6 tests passed).

### 1.4 Chromium Console Message URL Scope
- Direct empirical inspection of Playwright's `ConsoleMessage` object revealed that `msg.text` contains **only** the string `'Failed to load resource: the server responded with a status of 404 (Not Found)'`.
- The requested URL is **not** present in `msg.text`. It is present only in `msg.location['url']`.
- Therefore, a naive substring check like `if '.ktx2' in msg.text` will evaluate to `False` and fail to catch the error. Any URL-based filtering must inspect `msg.location.get('url', '')`.

---

## 2. Logic Chain

```
[Observation 1.1: Positional arg 8000 fails with exit code 2]
     |
     v
[Logic Step 1: argparse only defines --port flag; CLI contract requires positional port support]
     |
     v
[Observation 1.2: argparse overwrites flag values when dest names collide]
     |
     v
[Logic Step 2: Must define pos_port with metavar='port' and default=None, resolving with flag precedence]
     |
     v
[Observation 1.3 & 1.4: Fallback test generates 404 console error; URL is in location['url']]
     |
     v
[Logic Step 3: Whitelist 404 in BENIGN_CONSOLE or inspect msg.location for .ktx2 probe]
     |
     v
[Conclusion: Deliver exact code replacements for argparse and console filtering in tests/test_loader_playwright.py]
```

1. **CLI Failure Root Cause**:
   - `tests/test_loader_playwright.py` line 250 defines `parser.add_argument('--port', type=int, default=8000)`.
   - The test script was called via `.venv/bin/python3 tests/test_loader_playwright.py 8000` per dispatch instructions and common CLI patterns (`serve.py 8000`, `challenge_server.py 8000`).
   - `argparse` halts immediately on unrecognized positional token `8000`, returning exit code 2 before running any verification tests.

2. **Argparse Resolution Architecture**:
   - To support both `python3 test_loader_playwright.py 8000` (positional) and `python3 test_loader_playwright.py --port 8000` (flag), `argparse` needs an optional positional argument with `nargs='?'`.
   - However, declaring `parser.add_argument('port', nargs='?', type=int, default=8000)` alongside `--port` causes Python `argparse` to overwrite `--port` values with the positional default (Observation 1.2).
   - The robust, collision-free solution is:
     ```python
     parser.add_argument('pos_port', nargs='?', type=int, default=None, metavar='port', help='Port for HTTP server (default 8000)')
     parser.add_argument('--port', type=int, default=None, help='Port for HTTP server (default 8000)')
     ...
     effective_port = args.port if args.port is not None else (args.pos_port if args.pos_port is not None else 8000)
     ```
   - This was validated against 10 distinct CLI argument permutations (see Verification Method).

3. **Console 404 Error Filtering**:
   - Test 5 in `test_loader.html` intentionally validates fallback behavior when `.ktx2` is missing.
   - Chromium's network engine automatically writes an HTTP 404 console error.
   - Filtering this error is required to avoid false-positive test suite failures on intentional fallback probing.
   - Two valid implementation strategies exist:
     - **Strategy 1 (Static Whitelist - Baseline)**: Maintain `'Failed to load resource: the server responded with a status of 404'` in `BENIGN_CONSOLE`.
     - **Strategy 2 (Contextual Probe Filter - Strict)**: Check `msg.location.get('url', '')` to whitelist 404s specifically on `.ktx2` fallback probes while retaining strict fatal error trapping on missing GLBs or core modules.

---

## 3. Caveats

1. **Sandboxed Environment Fallback**: In sandboxed environments where socket connections are blocked by sandbox rules (`ERR_ACCESS_DENIED`), `test_loader_playwright.py` activates `attach_local_route_handler`. The local route handler serves files directly and returns HTTP 404 for missing `.ktx2` assets. Both live socket and route-handler modes generate the identical Chromium console message; the proposed filtering works identically under both modes.
2. **Phase 2 Transcoder Validation**: Once Milestone 2 generates genuine `.ktx2` compressed textures, `AssetManager.loadCompressedTexture` will find the `.ktx2` file, eliminating the 404 network request during standard happy-path loads. However, fallback tests will continue to probe non-existent assets to verify resilience.
3. **Argparse Help Metavar**: `pos_port` must specify `metavar='port'` so that `python3 tests/test_loader_playwright.py --help` cleanly displays `[port]` rather than `[pos_port]`.

---

## 4. Conclusion & Recommended Code Replacements

### Recommended Strategy

Implement **Dual Positional + Flag Argparse Resolution** and **Canonical Console Error Whitelisting** in `tests/test_loader_playwright.py`.

### Exact Code Replacement 1: CLI Argument Parsing in `main()`

**Target File**: `tests/test_loader_playwright.py`  
**Target Lines**: ~248-265

#### Before:
```python
def main():
    parser = argparse.ArgumentParser(description='Automated Playwright runner for test_loader.html')
    parser.add_argument('--port', type=int, default=8000, help='Port for HTTP server (default 8000)')
    parser.add_argument('--timeout', type=int, default=35, help='Timeout in seconds (default 35)')
    parser.add_argument('--json-out', type=str, default=None, help='Output path for JSON results')
    parser.add_argument('--url', type=str, default=None, help='Direct URL override')
    parser.add_argument('--headed', action='store_true', help='Run headed browser')
    args = parser.parse_args()

    success = run_loader_verification(
        port=args.port,
        timeout_sec=args.timeout,
        headless=not args.headed,
        json_out=args.json_out,
        url=args.url,
    )
    sys.exit(0 if success else 1)
```

#### After:
```python
def main():
    parser = argparse.ArgumentParser(description='Automated Playwright runner for test_loader.html')
    parser.add_argument('pos_port', nargs='?', type=int, default=None, metavar='port', help='Port for HTTP server (default 8000)')
    parser.add_argument('--port', type=int, default=None, help='Port for HTTP server (default 8000)')
    parser.add_argument('--timeout', type=int, default=35, help='Timeout in seconds (default 35)')
    parser.add_argument('--json-out', type=str, default=None, help='Output path for JSON results')
    parser.add_argument('--url', type=str, default=None, help='Direct URL override')
    parser.add_argument('--headed', action='store_true', help='Run headed browser')
    args = parser.parse_args()

    # Support both optional positional port and --port flag with clean fallback to 8000
    effective_port = args.port if args.port is not None else (args.pos_port if args.pos_port is not None else 8000)

    success = run_loader_verification(
        port=effective_port,
        timeout_sec=args.timeout,
        headless=not args.headed,
        json_out=args.json_out,
        url=args.url,
    )
    sys.exit(0 if success else 1)
```

---

### Exact Code Replacement 2: Console Error Whitelist & Evaluation

**Target File**: `tests/test_loader_playwright.py`  
**Target Lines**: ~45-53 and ~144-150

#### Option A (Recommended — Direct Whitelist, Baseline):
Ensure `BENIGN_CONSOLE` includes both standard variations of 404 status errors:

```python
BENIGN_CONSOLE = [
    'AudioContext was not allowed to start',
    'audio start refused',
    'GL Driver Message',
    'KHR_parallel_shader_compile extension not supported',
    'WebGL: INVALID_OPERATION: readPixels',
    'Failed to load resource: the server responded with a status of 404',
    'the server responded with a status of 404',
]
```

And in `run_loader_verification`:
```python
        page.on('pageerror', lambda e: page_errors.append(str(e)))
        page.on(
            'console',
            lambda m: console_errors.append(m.text)
            if m.type == 'error' and not any(b in m.text for b in BENIGN_CONSOLE)
            else console_logs.append(f'[{m.type}] {m.text}'),
        )
```

#### Option B (Advanced — Contextual Fallback Probe Filtering):
If strict validation against non-probe 404s (e.g., missing GLB or WASM) is desired, extract a dedicated helper function:

```python
def is_benign_console(msg) -> bool:
    """Evaluate whether a console message is benign engine noise or an expected fallback probe."""
    text = msg.text
    if any(b in text for b in BENIGN_CONSOLE):
        return True
    # Allow expected 404s when probing for progressive / compressed texture fallbacks (.ktx2)
    url = ''
    if hasattr(msg, 'location') and isinstance(msg.location, dict):
        url = msg.location.get('url', '')
    if ('404' in text or 'Failed to load resource' in text) and ('.ktx2' in url or '.ktx2' in text):
        return True
    return False
```

And in `run_loader_verification`:
```python
        page.on('pageerror', lambda e: page_errors.append(str(e)))
        page.on(
            'console',
            lambda m: console_errors.append(m.text)
            if m.type == 'error' and not is_benign_console(m)
            else console_logs.append(f'[{m.type}] {m.text}'),
        )
```

---

## 5. Verification Method

To independently verify the recommended fix strategy:

### 1. Test CLI Argument Permutations
Execute the following verification script in `.venv/bin/python3`:
```bash
.venv/bin/python3 -c "
import argparse

def get_parser():
    parser = argparse.ArgumentParser(description='Automated Playwright runner for test_loader.html')
    parser.add_argument('pos_port', nargs='?', type=int, default=None, metavar='port', help='Port for HTTP server (default 8000)')
    parser.add_argument('--port', type=int, default=None, help='Port for HTTP server (default 8000)')
    parser.add_argument('--timeout', type=int, default=35, help='Timeout in seconds (default 35)')
    parser.add_argument('--json-out', type=str, default=None, help='Output path for JSON results')
    parser.add_argument('--url', type=str, default=None, help='Direct URL override')
    parser.add_argument('--headed', action='store_true', help='Run headed browser')
    return parser

def resolve_port(args):
    return args.port if args.port is not None else (args.pos_port if args.pos_port is not None else 8000)

cases = [
    ([], 8000),
    (['8000'], 8000),
    (['8080'], 8080),
    (['--port', '8000'], 8000),
    (['--port', '8080'], 8080),
    (['8000', '--port', '8080'], 8080),
    (['--port', '8080', '8000'], 8080),
    (['--timeout', '40', '8080'], 8080),
    (['8080', '--timeout', '40'], 8080),
    (['--url', 'http://example.com'], 8000),
]

for argv, expected in cases:
    p = get_parser()
    args = p.parse_args(argv)
    res = resolve_port(args)
    assert res == expected, f'Failed on {argv}: expected {expected}, got {res}'

print('All 10 CLI argument test cases passed cleanly.')
"
```
**Expected Output**: `All 10 CLI argument test cases passed cleanly.`

### 2. Verify End-to-End Execution After Implementation
After Worker applies the recommended replacement to `tests/test_loader_playwright.py`:
```bash
# 1. Positional port invocation (previously crashed with code 2)
.venv/bin/python3 tests/test_loader_playwright.py 8000
echo "Exit code: $?"  # Expected: 0

# 2. Flag port invocation
.venv/bin/python3 tests/test_loader_playwright.py --port 8000
echo "Exit code: $?"  # Expected: 0

# 3. Default invocation
.venv/bin/python3 tests/test_loader_playwright.py
echo "Exit code: $?"  # Expected: 0

# 4. Help text inspection
.venv/bin/python3 tests/test_loader_playwright.py --help
# Expected: usage displays [port] and optional --port PORT
```

### 3. Invalidation Conditions
- If running `.venv/bin/python3 tests/test_loader_playwright.py 8000` exits with non-zero exit code.
- If `--port 8080` is passed alongside positional `8000` and does not resolve to `8080`.
- If intentional fallback probes on `.ktx2` generate fatal console errors that cause exit code 1.
