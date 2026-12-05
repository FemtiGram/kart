#!/bin/zsh
# Monthly analytics report for datakart.no, run on this Mac.
#
#   scripts/monthly-report.sh              report for last month (skips if it exists)
#   scripts/monthly-report.sh 2026-09      report for a given month
#   scripts/monthly-report.sh --force      regenerate last month's report
#   scripts/monthly-report.sh --install    alternative scheduler: launchd at 09:00 on the 4th–10th of each month
#   scripts/monthly-report.sh --uninstall  remove the launchd job
#
# Normally started by the Claude desktop app's scheduled task «Datakart
# månedsrapport» (09:00 on the 4th; ~/.claude/scheduled-tasks/): it runs this
# script, opens the page and summarises it in a session that shows up in the
# app, and reads the log when a run fails. Tasks run while the app is open;
# a missed one runs on next launch. Use either that task or launchd, never
# both: they would build the same report at the same time.
#
# 1. scripts/analytics-report.mjs collects GA4 + Search Console numbers
#    (Markdown for the archive and for Claude, JSON for the visual page).
# 2. Headless Claude Code reads the Markdown on stdin and writes plain-
#    language findings in Norwegian as JSON. It runs with no tools at all
#    (--tools "", no MCP servers), so it can only read the numbers it is given.
# 3. scripts/search-demand.mjs reads what people search for on Google (Search
#    Console + autocomplete), Claude picks topics, the script looks them up
#    in SSB / Geonorge / data.norge.no, and Claude suggests one next idea.
#    Optional: if any of it fails, the report is made without the idea.
# 4. scripts/render-report-html.mjs builds a visual, offline HTML page.
# 5. Saves ~/Documents/Datakart-rapporter/YYYY-MM.html (+ .md, and the
#    .data/.findings/.demand/.idea.json inputs), opens the page and notifies.
#
# With launchd it runs daily on the 4th–10th: once the report exists the
# later runs do nothing, so a run that fails (Mac asleep, no network) is
# retried the next day.
#
# Claude: the job uses the `claude` CLI's login, which can expire. For a
# login that lasts, run `claude setup-token` and store the token with
#   security add-generic-password -s datakart-report-claude -a claude -w
#
# The report stays on this Mac: the repo is public, so it must never be
# committed or posted to GitHub.

set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:/usr/bin:/bin"

REPO="${0:A:h:h}"
# For test runs: DATAKART_REPORT_DIR=/tmp/x DATAKART_REPORT_QUIET=1 (no page opened, no notifications).
OUT_DIR="${DATAKART_REPORT_DIR:-$HOME/Documents/Datakart-rapporter}"
QUIET="${DATAKART_REPORT_QUIET:-0}"
LABEL="no.datakart.monthly-report"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/datakart-monthly-report.log"

notify() { [[ $QUIET == 1 ]] || osascript -e "display notification \"$1\" with title \"Datakart\"" >/dev/null 2>&1 || true; }

if [[ "${1:-}" == "--install" ]]; then
  mkdir -p "${PLIST:h}"
  {
    cat <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>/bin/zsh</string><string>$REPO/scripts/monthly-report.sh</string></array>
  <!-- From the 4th: Search Console needs ~3 days to finalise the previous month.
       Daily to the 10th so a failed run is retried; finished months are skipped.
       If the Mac is asleep at 09:00, launchd runs the job when it wakes. -->
  <key>StartCalendarInterval</key>
  <array>
EOF
    for day in {4..10}; do
      echo "    <dict><key>Day</key><integer>$day</integer><key>Hour</key><integer>9</integer><key>Minute</key><integer>0</integer></dict>"
    done
    cat <<EOF
  </array>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
EOF
  } > "$PLIST"
  launchctl bootout "gui/$(id -u)" "$PLIST" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$PLIST"
  echo "Installed: runs at 09:00 on the 4th–10th of each month (skips once done). Reports → $OUT_DIR, log → $LOG"
  exit 0
fi

if [[ "${1:-}" == "--uninstall" ]]; then
  launchctl bootout "gui/$(id -u)" "$PLIST" 2>/dev/null || true
  rm -f "$PLIST"
  echo "Uninstalled."
  exit 0
fi

FORCE=0
MONTH=""
for a in "$@"; do
  case "$a" in
    --force) FORCE=1 ;;
    [0-9][0-9][0-9][0-9]-[0-9][0-9]) MONTH="$a" ;;
    *) echo "Unknown argument: $a" >&2; exit 2 ;;
  esac
done
[[ -z "$MONTH" ]] && MONTH="$(date -v-1m +%Y-%m)"

OUT="$OUT_DIR/$MONTH.md"
HTML="$OUT_DIR/$MONTH.html"
mkdir -p "$OUT_DIR"
cd "$REPO"

fail() {
  echo "$(date '+%F %T') $1"
  notify "Månedsrapporten for $MONTH feilet — se $LOG"
  exit 1
}

if [[ -f "$HTML" && $FORCE == 0 ]]; then
  echo "$(date '+%F %T') $HTML already exists — skipping (use --force)."
  exit 0
fi

echo "$(date '+%F %T') Building report for $MONTH"

# A long-lived token from `claude setup-token`, if stored, so the job does
# not depend on the interactive login staying fresh.
# Anything else stored there (empty, a stray paste) is ignored, so the
# normal login still applies.
if CLAUDE_TOKEN="$(security find-generic-password -s datakart-report-claude -w 2>/dev/null)"; then
  if [[ "$CLAUDE_TOKEN" == sk-ant-oat* ]]; then
    export CLAUDE_CODE_OAUTH_TOKEN="$CLAUDE_TOKEN"
  else
    echo "$(date '+%F %T') Keychain item datakart-report-claude is not a claude setup-token token (${#CLAUDE_TOKEN} characters) — using the normal claude login" >&2
  fi
fi
unset CLAUDE_TOKEN
# claude prints some errors (e.g. "OAuth session expired") on stdout, so a
# failed call's output is echoed to stderr (= the log under launchd).
ask_claude() {
  local out rc=0
  out="$(claude -p --tools "" --strict-mcp-config --no-session-persistence "$1" 2>>"$LOG")" || rc=$?
  if (( rc != 0 )); then
    echo "$(date '+%F %T') claude -p failed (exit $rc): ${out:0:300}" >&2
    return $rc
  fi
  print -r -- "$out"
}

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
DATA="$TMP/data.md" JSON="$TMP/data.json" FIND="$TMP/findings.json"
SIG="$TMP/signals.json" TOPICS="$TMP/topics.txt" DEMAND="$TMP/demand.json" IDEA_RAW="$TMP/idea.txt" IDEA="$TMP/idea.json"

if ! node scripts/analytics-report.mjs --month "$MONTH" > "$DATA" || ! node scripts/analytics-report.mjs --month "$MONTH" --json > "$JSON"; then
  fail "analytics-report failed for $MONTH"
fi

PROMPT="You are reviewing the monthly analytics report for datakart.no, a Norwegian site with free interactive maps of open public data (elevation /map, elections /valg, property boundaries /eiendom, energy /energikart, reservoirs /magasin, and 357 kommune profile pages /kommune/<slug>). Its owner is one developer who wants more search traffic and a better experience for visitors.

The report follows on stdin. Write a section in English with 5–8 short bullet points:
- what changed this month and the most likely reason,
- how the tracked changes are doing (say plainly if it is too early to tell),
- the 2–3 most valuable things to do next, each tied to a specific number in the report,
- any data-quality problem you notice (e.g. duplicate apex/www URLs, URLs with query strings in Google).
Use only numbers that appear in the report; never invent figures or causes you cannot support. Be direct and concrete. Output only the bullet points, no heading."

FINDINGS=""
if ! FINDINGS="$(ask_claude "$PROMPT" < "$DATA")" || [[ -z "$FINDINGS" ]]; then
  FINDINGS="_Claude's findings could not be generated this month (see $LOG). The numbers below are complete._"
fi

# Plain-language findings for the visual page. The owner is not an SEO or
# analytics specialist: no jargon, everyday Norwegian.
PROMPT_NB="Du leser månedsrapporten for datakart.no (gratis kart med åpne data: Høydekart /map, Valgkart /valg, Tomtegrenser /eiendom, Energikart /energikart, Magasinkart /magasin og en side per kommune /kommune/...). Eieren er én utvikler som vil ha flere besøkende, men er IKKE ekspert på SEO eller analyse.

Rapporten kommer på stdin. Svar KUN med gyldig JSON, uten kodeblokk eller annen tekst, med denne formen:
{\"kortFortalt\": \"1–2 setninger om det viktigste som skjedde denne måneden\",
 \"godeNyheter\": [{\"tittel\": \"kort\", \"tekst\": \"1–2 setninger\"}],
 \"gjoreNa\": [{\"tittel\": \"konkret handling\", \"tekst\": \"hvorfor, i 1–2 setninger\"}]}
Regler: 2–3 gode nyheter og nøyaktig 3 ting å gjøre, viktigste først. Skriv enkel, hverdagslig norsk bokmål. Ingen fagord: si «ganger vist i Google» (ikke impressions), «andel som klikket» (ikke CTR), «plass i Google» (ikke posisjon/rank), «adressen uten www» (ikke apex). Bruk sidenavn (Høydekart, Valgkart, Tomtegrenser), ikke URL-er. Bruk bare tall som står i rapporten, avrundet, og aldri årsaker du ikke kan begrunne. Er en endring for ny til å vurdere, si det rett ut."

: > "$FIND"
if CLAUDE_JSON="$(ask_claude "$PROMPT_NB" < "$DATA")"; then
  # Keep only the JSON object, in case the model wrapped it in anything.
  print -r -- "$CLAUDE_JSON" | node -e 'let s="";process.stdin.on("data",c=>s+=c).on("end",()=>{const a=s.indexOf("{"),b=s.lastIndexOf("}");try{process.stdout.write(JSON.stringify(JSON.parse(s.slice(a,b+1))))}catch{process.exit(1)}})' > "$FIND" || : > "$FIND"
fi

# Search demand → open data → one idea. Each step needs the one before.
: > "$IDEA"
if node scripts/search-demand.mjs signals --month "$MONTH" --dir "$OUT_DIR" > "$SIG" \
  && ask_claude "$(node scripts/search-demand.mjs prompt topics)" < "$SIG" > "$TOPICS" \
  && node scripts/search-demand.mjs datasets "$TOPICS" "$SIG" > "$DEMAND" \
  && ask_claude "$(node scripts/search-demand.mjs prompt idea)" < "$DEMAND" > "$IDEA_RAW" \
  && node scripts/search-demand.mjs idea "$IDEA_RAW" "$DEMAND" > "$IDEA"; then
  :
else
  echo "$(date '+%F %T') Search demand / next idea skipped this month (see the lines above)"
  : > "$IDEA"
fi

{
  sed -n '1,2p' "$DATA"
  echo
  echo "## Findings"
  echo
  echo "$FINDINGS"
  echo
  sed -n '3,$p' "$DATA"
} > "$OUT"

# Keep the inputs so the page can be re-rendered without new API or Claude
# calls: node scripts/render-report-html.mjs YYYY-MM.data.json YYYY-MM.findings.json YYYY-MM.idea.json
# (.demand.json also feeds next month's «new in Google autocomplete».)
rm -f "$OUT_DIR/$MONTH".{findings,demand,idea}.json  # a --force run must not keep last run's text
cp "$JSON" "$OUT_DIR/$MONTH.data.json"
[[ -s "$FIND" ]] && cp "$FIND" "$OUT_DIR/$MONTH.findings.json"
[[ -s "$DEMAND" ]] && cp "$DEMAND" "$OUT_DIR/$MONTH.demand.json"
[[ -s "$IDEA" ]] && cp "$IDEA" "$OUT_DIR/$MONTH.idea.json"
node scripts/render-report-html.mjs "$JSON" "$FIND" "$IDEA" > "$HTML"

echo "$(date '+%F %T') Wrote $HTML and $OUT"
[[ $QUIET == 1 ]] || open "$HTML" || true
notify "Månedsrapporten for $MONTH er klar"
