#!/bin/zsh
# Starts a small local web server for the game (if one is not running) and opens it in your browser.
cd "$(dirname "$0")"
if ! lsof -iTCP:4063 -sTCP:LISTEN -n -P >/dev/null 2>&1; then
  python3 -m http.server 4063 --bind 127.0.0.1 >/dev/null 2>&1 &
  sleep 1
fi
open "http://127.0.0.1:4063/"
