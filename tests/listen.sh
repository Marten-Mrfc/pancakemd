#!/bin/bash
# Prints what the screen reader Orca says on a page of a built site. Linux only:
#   apt-get install orca at-spi2-core dbus-x11 xdotool xvfb openbox
# When /usr/bin/python3 is not the one of the system, set ORCA="/usr/bin/python3.12 /usr/bin/orca".
# Orca falls silent when its voice waits for a sound card. On a machine without one, use the voice that says nothing:
#   printf 'AddModule "dummy" "sd_dummy" ""\nDefaultModule dummy\n' > ~/.config/speech-dispatcher/speechd.conf
# WIDTH=390 in front shows the page as on a phone. Orca stops every other Orca, so listen to one page at a time.
#   bash tests/listen.sh <build folder> <route> <selector to focus> <key> [key ...]
#   bash tests/listen.sh examples/kitchen-sink/dist /interactive/wizard/ ".pc-wizard button" Tab Return
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
[ $# -ge 4 ] || { sed -n '2,9p' "$0"; exit 1; }
if [ -z "${ORCA_LOG:-}" ]; then
	export ORCA_LOG="$(mktemp)"
	exec xvfb-run -a dbus-run-session -- bash "$0" "$@"
fi
/usr/libexec/at-spi-bus-launcher --launch-immediately --a11y=1 --screen-reader=1 >/dev/null 2>&1 &
sleep 1
openbox >/dev/null 2>&1 &
gsettings set org.gnome.desktop.interface toolkit-accessibility true
${ORCA:-orca} --replace --debug-file="$ORCA_LOG" >/dev/null &
sleep 4
bun "$here/listen.ts" "$@"
