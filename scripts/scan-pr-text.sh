#!/bin/sh
# Scans the text a squash merge will turn into the commit message on the base branch: the pull request's title and
# body, given as a file. A squash commit is made by GitHub at merge time, so scan-public.sh can only see it after the
# merge; this runs the same rules on the same words before it. For that to hold, a merge passes this title and body as
# the commit title and message explicitly (the repository's default squash message is not relied on).
# The trailer GitHub appends for co-authors is not in this text: scan-public.sh checks authors and committers instead.
# Output names only the rule that failed, never a matched line (the logs of a public repository are public).
# Usage: scan-pr-text.sh <file>   (word list: $SCAN_WORDS_FILE, as in scan-public.sh)
set -eu
. "$(dirname "$0")/scan-rules.sh"
scan_name=scan-pr-text
pat=; scoped=
trap 'rc=$?; scan_cleanup; guard_exit "$rc"' EXIT
# word_list_effective <patterns> [<scoped>]: 0 when a line of the patterns that word_list_read wrote holds a word, 1 when none does, 2 when
# it cannot be read. A line holds a word when, without the characters below, something is left that does not begin with '#' or '@' (an
# indented comment or an indented @ line is not a word). In <scoped> (the @ lines) the word is what follows the first space, whatever it
# begins with; this scan gives no <scoped>, because an @ line is about files and never applies to its text.
# Read byte by byte (LC_ALL=C), so that no locale decides what is blank:
#   ASCII controls and space; U+0080-00A0; U+00AD; U+034F; U+061C; U+115F-1160; U+1680; U+17B4-17B5; U+180B-180F; U+2000-200F;
#   U+2028-202F; U+205F-206F; U+2800; U+3000; U+3164; U+FE00-FE0F; U+FEFF; U+FFA0; U+FFF0-FFF8; U+1BCA0-1BCA3; U+1D173-1D17A;
#   U+E0000-E0FFF.
# A relative path is given to awk behind ./ : awk reads `name=value` as an assignment, not as a file.
# The lines are only counted here, never changed: a list that has a word is used exactly as it was written.
word_list_effective() {
  wle_p=$1; wle_s=${2:-/dev/null}
  case $wle_p in /*) ;; *) wle_p=./$wle_p ;; esac
  case $wle_s in /*) ;; *) wle_s=./$wle_s ;; esac
  wle_n=$(LC_ALL=C awk -v who=WORDLIST-EFFECTIVE '
    FILENAME == ARGV[2] { if (!(i = index($0, " "))) next; $0 = substr($0, i + 1) }
    { gsub(/[\001-\040\177]/, ""); gsub(/\302[\200-\240\255]/, ""); gsub(/\315\217/, ""); gsub(/\330\234/, "")
      gsub(/\341\205[\237\240]/, ""); gsub(/\341\232\200/, ""); gsub(/\341\236[\264\265]/, ""); gsub(/\341\240[\213-\217]/, "")
      gsub(/\342\200[\200-\217\250-\257]/, ""); gsub(/\342\201[\237-\257]/, ""); gsub(/\342\240\200/, ""); gsub(/\343\200\200/, ""); gsub(/\343\205\244/, "")
      gsub(/\357\270[\200-\217]/, ""); gsub(/\357\273\277/, ""); gsub(/\357\276\240/, ""); gsub(/\357\277[\260-\270]/, "")
      gsub(/\360\233\262[\240-\243]/, ""); gsub(/\360\235\205[\263-\272]/, ""); gsub(/\363\240[\200-\277][\200-\277]/, "") }
    $0 != "" && (FILENAME == ARGV[2] || !/^[#@]/) { n++ }
    END { print n + 0 }' "$wle_p" "$wle_s" 2>/dev/null) || return 2
  case $wle_n in '' | *[!0-9]*) return 2 ;; 0) return 1 ;; esac
}
f=${1:?usage: scan-pr-text.sh <file>}
[ -f "$f" ] && [ -r "$f" ] || { echo "scan-pr-text: cannot read the input"; exit 2; }
fail=0
if [ -n "${SCAN_WORDS_FILE:-}" ]; then
  # a list that is named must be readable and acceptable (word_list_read): exit 2 otherwise, never a scan without it
  [ -s "$SCAN_WORDS_FILE" ] || { echo "scan-pr-text: the word list is missing or empty"; echo "scan-pr-text: ERROR"; exit 2; }
  pat=$(mktemp); scoped=$(mktemp)
  word_list_read "$SCAN_WORDS_FILE" "$pat" "$scoped" || { echo "scan-pr-text: the word list $wl_err"; echo "scan-pr-text: ERROR"; exit 2; }
  # A list with no word that can apply to this text (word_list_effective) would scan nothing and read as clean: exit 2.
  wl_rc=0; word_list_effective "$pat" || wl_rc=$?
  case $wl_rc in
    0) ;;
    1) echo "scan-pr-text: the word list has no word for this text (only comments, blank lines or @ lines)"; echo "scan-pr-text: ERROR"; exit 2 ;;
    *) echo "scan-pr-text: the word list could not be read"; echo "scan-pr-text: ERROR"; exit 2 ;;
  esac
  scan_check_patterns "$pat"
  if [ -s "$pat" ] && scan_grep -qiE -f "$pat" "$f"; then echo "word list: pull request title or body"; fail=1; fi
fi
# A pull request never carries a trailer written by hand, so here no co-author line is allowed at all.
scan_owner=
if scan_attribution "$f"; then echo "attribution line: pull request title or body"; fail=1; fi
pr_hit=0
if scan_grep -qE '/Users/[A-Za-z]|C:\\Users|BEGIN [A-Z ]*PRIVATE KEY' "$f"; then pr_hit=1; fi
scan_filter "$f" "$scan_dir/home.1" -oE '/home/[A-Za-z0-9_.-]+/'
if scan_grep -qvE '^/home/(u|a|user|x|me|app|runner|node)/$' "$scan_dir/home.1"; then pr_hit=1; fi
if [ "$pr_hit" = 1 ]; then echo "local path or key shape: pull request title or body"; fail=1; fi
if scan_bad_email "$f"; then echo "email-like string: pull request title or body"; fail=1; fi
scan_finish scan-pr-text "$fail"
