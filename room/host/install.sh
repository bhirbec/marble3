#!/bin/bash
# Runs on the host, as root, from an unpacked release: puts it in place, points the service at
# it and restarts. If the room does not answer afterwards, the previous release is put back.
# The deploy script sends it through Systems Manager; it is safe to run twice.
set -euo pipefail

release="$1"
here="$(cd "$(dirname "$0")" && pwd)"
base=/opt/marble3-room
state=/var/lib/marble3-room
keep=5

id -u marble3-room >/dev/null 2>&1 || useradd --system --home-dir "$state" --shell /sbin/nologin marble3-room
install -d -o root -g root -m 755 "$base" "$base/releases"
install -d -o marble3-room -g marble3-room -m 700 "$state" "$state/certs"

target="$base/releases/$release"
if [ "$here" != "$target" ]; then
  rm -rf "$target"
  cp -R "$here" "$target"
fi
chown -R root:root "$target"
chmod 755 "$target/room"

healthy() {
  for _ in $(seq 1 20); do
    if curl -fsS --max-time 2 http://127.0.0.1:8787/healthz 2>/dev/null | grep -q "\"release\":\"$1\""; then return 0; fi
    sleep 0.5
  done
  return 1
}
switch() {
  ln -sfn "$base/releases/$1" "$base/current.new"
  mv -T "$base/current.new" "$base/current"
  install -m 644 "$base/releases/$1/marble3-room.service" /etc/systemd/system/marble3-room.service
  systemctl daemon-reload
  systemctl enable --quiet marble3-room
  systemctl restart marble3-room
}

previous="$(basename "$(readlink "$base/current" 2>/dev/null || true)")"
switch "$release"
if ! healthy "$release"; then
  journalctl -u marble3-room -n 20 --no-pager >&2 || true
  if [ -n "$previous" ] && [ "$previous" != "$release" ] && [ -d "$base/releases/$previous" ]; then
    switch "$previous"
    echo "release $release did not come up; $previous is running again" >&2
  fi
  exit 1
fi

# Keep the newest few to roll back to.
ls -1t "$base/releases" | tail -n +$((keep + 1)) | while read -r old; do
  [ "$old" = "$release" ] || rm -rf "$base/releases/$old"
done
echo "running $release (previous: ${previous:-none})"
