#!/bin/bash
# @license
# Copyright 2026 Google LLC
# SPDX-License-Identifier: Apache-2.0

# Finds and displays the most recent MCP App tool call logs from
# VS Code's Copilot Chat session storage.
#
# Usage:
#   ./scripts/mcp-debug-logs.sh          # show latest
#   ./scripts/mcp-debug-logs.sh -n 5     # show 5 most recent
#   ./scripts/mcp-debug-logs.sh -r       # show raw JSON
#   ./scripts/mcp-debug-logs.sh -l       # list files only

set -euo pipefail

COUNT=1
RAW=false
LIST_ONLY=false

while [[ $# -gt 0 ]]; do
	case "$1" in
	-n)
		COUNT="$2"
		shift 2
		;;
	-r)
		RAW=true
		shift
		;;
	-l)
		LIST_ONLY=true
		shift
		;;
	-h | --help)
		echo "Usage: $0 [-n COUNT] [-r] [-l]"
		echo "  -n COUNT  Show COUNT most recent logs (default: 1)"
		echo "  -r        Show raw JSON"
		echo "  -l        List file paths only"
		exit 0
		;;
	*)
		echo "Unknown option: $1"
		exit 1
		;;
	esac
done

WORKSPACE_DIR="$HOME/.vscode-server/data/User/workspaceStorage"

if [[ ! -d "$WORKSPACE_DIR" ]]; then
	echo "No VS Code workspace storage found at $WORKSPACE_DIR"
	exit 1
fi

# Find all content.json files from Copilot Chat sessions, sorted newest first
mapfile -t FILES < <(
	find "$WORKSPACE_DIR" \
		-name "content.json" \
		-path "*/chat-session-resources/*" \
		2>/dev/null |
		xargs ls -t 2>/dev/null |
		head -"$COUNT"
)

if [[ ${#FILES[@]} -eq 0 ]]; then
	echo "No MCP App tool call logs found."
	exit 0
fi

for file in "${FILES[@]}"; do
	if $LIST_ONLY; then
		echo "$file"
		continue
	fi

	echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
	echo "File: $file"
	echo "Modified: $(stat -c '%y' "$file" 2>/dev/null || stat -f '%Sm' "$file" 2>/dev/null)"
	echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

	if $RAW; then
		cat "$file"
	else
		python3 -c "
import json, sys
try:
    with open('$file') as f:
        data = json.load(f)
    # Extract structured content
    outputs = data.get('cellOutput', {}).get('outputs', [])
    code = data.get('code', '')
    cell_id = data.get('cellId', '?')
    status = data.get('cellOutput', {}).get('status', '?')
    exec_count = data.get('cellOutput', {}).get('executionCount', '?')
    duration = data.get('cellOutput', {}).get('durationMs', '?')

    if code:
        print(f'Cell ID:  {cell_id}')
        print(f'Status:   {status}')
        print(f'Exec #:   {exec_count}')
        print(f'Duration: {duration}ms')
        print(f'Code:     {code[:100]}...' if len(code) > 100 else f'Code:     {code}')
        print(f'Outputs:  {len(outputs)}')
        for i, o in enumerate(outputs):
            otype = o.get('output_type', '?')
            mimes = list(o.get('data', {}).keys()) if o.get('data') else []
            text = o.get('text', '')
            if otype == 'stream':
                preview = text[:80].replace(chr(10), '\\\\n')
                print(f'  [{i}] {otype} ({o.get(\"name\",\"?\")}): {preview}')
            elif otype == 'error':
                print(f'  [{i}] {otype}: {o.get(\"ename\",\"?\")}: {o.get(\"evalue\",\"?\")}')
            elif mimes:
                print(f'  [{i}] {otype}: {mimes}')
                for m in mimes:
                    v = o['data'][m]
                    if isinstance(v, str):
                        if v.startswith('__mcp_resource__:'):
                            print(f'       {m}: [stashed: {v}]')
                        else:
                            print(f'       {m}: {len(v)} chars')
                    elif isinstance(v, (dict, list)):
                        print(f'       {m}: {type(v).__name__} ({len(json.dumps(v))} chars)')
    else:
        print(json.dumps(data, indent=2)[:500])
except Exception as e:
    print(f'Parse error: {e}')
    with open('$file') as f:
        print(f.read()[:500])
" 2>&1
	fi
	echo ""
done
