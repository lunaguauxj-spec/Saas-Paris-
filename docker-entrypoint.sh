#!/bin/sh
# Prépare le dossier de la base (volume monté par l'hébergeur, souvent possédé par root),
# puis lance l'application sous l'utilisateur non privilégié « node ».
set -e
DB_DIR="$(dirname "${SPORTIQ_DB:-/data/sportiq.db}")"
if [ "$(id -u)" = "0" ]; then
  mkdir -p "$DB_DIR"
  chown -R node:node "$DB_DIR"
  exec setpriv --reuid=node --regid=node --init-groups "$@"
fi
exec "$@"
