#!/usr/bin/env bash
# Denní záloha e-shopu: databáze (bezpečně i za běhu) + nahrané fotky.
# Spouštějte z cronu jako uživatel vinoteka, např.:
#   15 3 * * * /srv/vinoteka/app/eshop/deploy/zaloha.sh
# Zálohy pak kopírujte i mimo server (snapshot u poskytovatele, rclone, jiný disk).
set -euo pipefail

ESHOP_DIR="${ESHOP_DIR:-/srv/vinoteka/app/eshop}"
DATA_DIR="${DATA_DIR:-$ESHOP_DIR/data}"
BACKUP_DIR="${BACKUP_DIR:-/srv/vinoteka/zalohy}"
KEEP_DAYS="${KEEP_DAYS:-30}"

stamp="$(date +%Y-%m-%d_%H%M)"
target="$BACKUP_DIR/$stamp"
mkdir -p "$target"

sqlite3 "$DATA_DIR/eshop.sqlite" ".backup '$target/eshop.sqlite'"
tar -czf "$target/uploads.tar.gz" -C "$DATA_DIR" uploads

find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -mtime +"$KEEP_DAYS" -exec rm -rf {} +
echo "Záloha hotová: $target"
