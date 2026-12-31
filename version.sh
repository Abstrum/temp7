#!/usr/bin/env bash
# Version = 1.0.0 plus one bump per commit since this file was added.
# Commit message starting "big:" -> X.0.0, "small:" -> x.Y.0, anything else (or "minor:") -> x.y.Z
set -e
base=$(git log --diff-filter=A --format=%H -- version.sh | tail -1)
a=1 b=0 c=0
while IFS= read -r msg; do
  case "${msg,,}" in
    big:*) a=$((a+1)) b=0 c=0 ;;
    small:*) b=$((b+1)) c=0 ;;
    *) c=$((c+1)) ;;
  esac
done < <(git log --reverse --first-parent --format=%s "$base~1..HEAD")
echo "$a.$b.$c"
