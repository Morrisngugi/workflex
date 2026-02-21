#!/bin/sh
# Start Next.js with explicit hostname binding
export HOSTNAME=${HOSTNAME:-0.0.0.0}
exec node server.js
