#!/usr/bin/env bash
# members.rb를 실행하고, 바뀐 것이 있으면 저장합니다.
# 그 사이에 다른 사람이 저장했으면 최신 상태에서 처음부터 다시 합니다.
set -euo pipefail
export MESSAGE_FILE="$RUNNER_TEMP/message"
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
for try in 1 2 3 4 5 6; do
  ruby .github/scripts/members.rb "$1"
  git add -A _members _data
  if git diff --cached --quiet; then echo "바뀐 내용이 없습니다."; exit 0; fi
  git commit -q -F "$MESSAGE_FILE"
  if git push -q origin "HEAD:$GITHUB_REF_NAME"; then
    echo "changed=true" >> "$GITHUB_OUTPUT"
    exit 0
  fi
  sleep $((try * 2))
  git fetch -q origin "$GITHUB_REF_NAME"
  git reset -q --hard FETCH_HEAD
done
echo "저장하지 못했습니다. 잠시 뒤 다시 눌러 주세요." >&2
exit 1
