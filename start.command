#!/bin/zsh
# 더블클릭하면 서버를 켜고 브라우저로 사이트를 엽니다. 끄려면 이 창을 닫으세요.
cd "$(dirname "$0")"
(sleep 1; open "http://localhost:3000") &
node server.mjs
