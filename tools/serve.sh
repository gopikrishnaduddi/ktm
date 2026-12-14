#!/bin/sh
# (re)build and serve the production site on :3000
cd "$(dirname "$0")/.."
mkdir -p tools/out
fuser -k 3000/tcp >/dev/null 2>&1
pkill -f next-server >/dev/null 2>&1
sleep 0.5
npx next build > tools/out/build.log 2>&1 || { tail -40 tools/out/build.log; exit 1; }
grep -E "Compiled|rror" tools/out/build.log | head -5
nohup npx next start -p 3000 > tools/out/server.log 2>&1 &
for i in 1 2 3 4 5 6 7 8 9 10; do
  sleep 0.6
  curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:3000/ 2>/dev/null | grep -q 200 && { echo " server up"; exit 0; }
done
echo "server did not start"; tail -20 tools/out/server.log; exit 1
