#!/bin/sh
# Run in the worker directory on the home Mac after the first seed.
set -eu
cd "$HOME/.local/share/tanvi-tags"
node=$(command -v node)
test -s review.key && test -s qwen.gguf && test -s state.json || exit 1
test -f worker.mjs
label=in.tanvibhakta.tag-review
file="$HOME/Library/LaunchAgents/$label.plist"
domain="gui/$(id -u)"
mkdir -p "$HOME/Library/LaunchAgents"
cat > "$file" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$label</string>
  <key>WorkingDirectory</key><string>$PWD</string>
  <key>ProgramArguments</key><array>
    <string>$node</string><string>worker.mjs</string><string>watch</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>StartInterval</key><integer>120</integer>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>$PWD/watch.log</string>
  <key>StandardErrorPath</key><string>$PWD/watch-error.log</string>
</dict></plist>
PLIST
plutil -lint "$file"
if launchctl print "$domain/$label" >/dev/null 2>&1; then
  launchctl bootout "$domain/$label"
fi
launchctl bootstrap "$domain" "$file"
