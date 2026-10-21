#!/bin/sh
# Evaluates every entry of a staged manifest with script/evaluate_pdf_pairs.rb,
# one Rails process per PDF under a hard time limit, JOBS at a time. A process
# that exits without writing its JSON is recorded as "timeout" (exit 124) or
# "crash". Run inside the Rails container from the worktree root:
#
#   tmp/wt-rails.sh WORKTREE "sh script/run_pdf_pairs.sh MANIFEST OUTDIR [JOBS] [SECONDS]"
#
# MANIFEST and OUTDIR are relative to the container's /app (they live in tmp/).

manifest=$1
out=$2
jobs=${3:-4}
limit=${4:-180}
if [ -z "$manifest" ] || [ -z "$out" ]; then
  echo "usage: sh script/run_pdf_pairs.sh MANIFEST OUTDIR [JOBS] [SECONDS]" >&2
  exit 2
fi
mkdir -p "$out"

ruby -rjson -e 'JSON.parse(File.read(ARGV[0])).each { |entry| puts entry["id"] }' "$manifest" |
  xargs -P "$jobs" -I{} sh -c '
    id=$1; limit=$2; out=$3; manifest=$4
    rm -f "$out/$id.json"
    timeout "$limit" bin/rails runner script/evaluate_pdf_pairs.rb \
      --manifest "$manifest" --ids "$id" --output-dir "$out" > "$out/$id.log" 2>&1
    rc=$?
    if [ ! -s "$out/$id.json" ]; then
      status=crash
      [ "$rc" -eq 124 ] && status=timeout
      printf "{\"id\": %s, \"status\": \"%s\", \"seconds\": %s}\n" "$id" "$status" "$limit" > "$out/$id.json"
    fi
    [ -s "$out/$id.json" ] && ! grep -q "\"status\": \"\(timeout\|crash\)\"" "$out/$id.json" && rm -f "$out/$id.log"
    echo "$id $rc"
  ' _ {} "$limit" "$out" "$manifest"
