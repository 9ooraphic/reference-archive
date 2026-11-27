#!/bin/zsh
# 더블클릭하면 지금 상태(링크·이미지)를 GitHub에 올려서 휴대폰용 사이트에도 반영합니다.
cd "$(dirname "$0")"
node scripts/export-js.mjs
git add -A
if git diff --cached --quiet; then echo "올릴 변경이 없어요."; else
  git commit -m "update links $(date '+%Y-%m-%d %H:%M')" && git push && echo "\n완료! 1~2분 뒤 사이트에 반영돼요."
fi
echo "\n(아무 키나 누르면 창이 닫혀요)"; read -k 1
