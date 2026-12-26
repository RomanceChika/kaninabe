# Rules shared by scan-public.sh and scan-pr-text.sh (sourced, not run). Every check here fails closed: a pattern
# grep cannot read, or a file it cannot open, stops the scan instead of reading as "no match".
# Nothing here prints a matched line or a word from the list (the logs of a public repository are public).

# Names of AI tools and bots that must never appear as an author, a committer or a co-author.
scan_ai='claude|anthropic|copilot|codex|openai|chatgpt|gemini|cursor|devin|\[bot\]'
# Lines that attribute work to an AI. Any `<word>-by:` trailer naming an AI counts, whatever the word.
scan_attrib="co-?authored|claude-session|generated[[:space:]]+(with|by)|claude\\.ai/code/session_|noreply@anthropic|^[[:space:]]*[a-z-]+-by:.*($scan_ai)"
# The one co-author trailer allowed: the one a squash merge adds for the repository owner's own noreply address
# (owner from $SCAN_OWNER, else the Actions variable GITHUB_REPOSITORY_OWNER; with neither, none is allowed).
scan_owner=${SCAN_OWNER:-${GITHUB_REPOSITORY_OWNER:-}}
# An address is matched WHOLE: a local part, an at sign and a host with at least one dot, as one string (grep -o), and the allowed ones are
# a closed set tested against that whole string (anchored at both ends; nothing is allowed because it STARTS or ENDS like something else):
#   - a host whose last label is `example`, and example.com / example.org / example.net exactly (not their subdomains);
#   - GitHub noreply addresses: [<number>+]<login>@users.noreply.github.com, and git@github.com (the SSH remote);
#   - a host whose last label is only digits (a package version such as pkg@1.2.3, or an IP address).
# The full-width at sign (U+FF20) and the small one (U+FE6B) count as at signs when an address is FOUND, and are never in the allowed set.
# GitHub web-flow committer address is allowed only as the committer identity of a commit (scan_ident_ok), never as text.
scan_at=$(printf '(@|\357\274\240|\357\271\253)')
scan_email="[A-Za-z0-9._%+-]+$scan_at[A-Za-z0-9-]+(\\.[A-Za-z0-9-]+)+"
scan_email_ok='^([A-Za-z0-9._%+-]+@([A-Za-z0-9-]+\.)+example|[A-Za-z0-9._%+-]+@example\.(com|org|net)|([0-9]+\+)?[A-Za-z0-9_-]+@users\.noreply\.github\.com|git@github\.com|[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+\.)+[0-9]+)$'
# Author and committer addresses allowed in history: GitHub noreply addresses, and GitHub's own web-flow committer.
# Both ends are anchored, and the pattern is applied to one address per line (an address from %ae / %ce holds no line break): a login is
# letters, digits, '-' and '_' (GitHub's own rule, plus the underscore of managed accounts), after an optional numeric id and '+'.
scan_ident_ok='^(([0-9]+\+)?[A-Za-z0-9_-]+@users\.noreply\.github\.com|noreply@github\.com)$'

# scan_grep ARGS...: grep, but an error (exit 2: bad pattern, unreadable file) is recorded in $scan_err and fails the
# scan at scan_finish. A pipeline runs it in a subshell, where `exit` alone would only end that subshell.
scan_err=$(mktemp)
scan_dir=$(mktemp -d)
# scan_io_failed: a stage file could not be written or read; recorded and stopped like a failed grep.
scan_io_failed() { echo "scan: could not read a result"; echo x >> "$scan_err"; echo "${scan_name:-scan}: ERROR"; exit 2; }
. "$(dirname "$0")/neutral-git.sh"
# scan_cleanup: the cleanup of the ONE EXIT trap of a scan script, `trap 'rc=$?; scan_cleanup; guard_exit "$rc"' EXIT` (a second trap
# on EXIT replaces the first, so it would drop guard_exit or part of the cleanup). Names a script has not set yet are empty.
scan_cleanup() {
  for sc_f in "${scan_dir:-}" "${pat:-}" "${scoped:-}" "${commits:-}" "${gg_out:-}" "${ng_work:-}" "${scan_err:-}"; do
    [ -z "$sc_f" ] || rm -rf "$sc_f" "$sc_f".*
  done
}
# (descriptor 8 is the output of the scan itself: scan_filter sends the output of its grep to a file, and the reason must not go there)
exec 8>&1
grep_failed() { echo "scan: grep failed (exit $1): an invalid pattern or an unreadable input" >&8; echo x >> "$scan_err"; echo "${scan_name:-scan}: ERROR" >&8; exit 2; }
scan_grep() { grep_q "$@"; }
# scan_filter <in> <out> <grep arguments...>: the lines of <in> that grep selects, into <out>; "no line" (status 1) is a result, a failed
# grep stops the scan (see scan_grep). Used instead of a pipe, so that no stage can fail unseen.
# The output is created first (a redirect that fails would give status 1 in one shell and 2 in another, and 1 is "no line"): once it
# exists the redirect cannot fail, and the input is read by grep itself, whose failure is status 2 (scan_grep stops the scan).
scan_filter() {
  sf_in=$1; sf_out=$2; shift 2
  : > "$sf_out" || scan_io_failed
  scan_grep "$@" "$sf_in" > "$sf_out" || [ $? = 1 ]
}
# scan_input_ok <file>: the input of a scan function is a path, not a redirect on the call (a redirect that fails before the function
# runs would read as "no finding" in an `if`): it must be a readable file, or the scan stops.
scan_input_ok() { [ -f "$1" ] && [ -r "$1" ] || scan_io_failed; }

# scan_finish NAME FAIL: the one exit of a scan. A recorded grep error wins over a clean result.
scan_finish() {
  if [ -s "$scan_err" ]; then rm -f "$scan_err"; echo "$1: ERROR"; exit 2; fi
  rm -f "$scan_err"
  [ "$2" -eq 0 ] && echo "$1: clean" || { echo "$1: FAILED"; verdict_exit=1; exit 1; }
}

# scan_check_patterns FILE: every line must be a valid extended regex.
scan_check_patterns() {
  [ -s "$1" ] || return 0
  scan_grep -qE -f "$1" /dev/null || [ $? = 1 ]
}

# scan_attribution_lines <file> <out>: the numbers (one per line) of the lines of <file> that are an attribution line other than the owner's
# own co-author trailer. Every rule here is about one line, so a file may hold the texts of many commits (scan-public.sh).
scan_attribution_lines() {
  # (every stage is a file in $scan_dir with its status checked: no pipe)
  scan_input_ok "$1"
  scan_filter "$1" "$scan_dir/attr.1" -aniE "$scan_attrib"
  scan_split "$scan_dir/attr.1" "$scan_dir/attr.no" "$scan_dir/attr.tx"
  if [ -z "$scan_owner" ]; then cat "$scan_dir/attr.no" > "$2" || scan_io_failed; return 0; fi
  ok="^co-authored-by: [^<@]*<([0-9]+\\+)?$scan_owner@users\\.noreply\\.github\\.com>\$"
  scan_filter "$scan_dir/attr.tx" "$scan_dir/attr.2" -anviE "$ok"
  # (a co-author trailer naming an AI is found even when it has the owner's address)
  scan_filter "$scan_dir/attr.tx" "$scan_dir/attr.3" -aniE "^co-authored-by:.*($scan_ai)"
  cat "$scan_dir/attr.2" "$scan_dir/attr.3" > "$scan_dir/attr.4" || scan_io_failed
  scan_pick "$scan_dir/attr.4" "$scan_dir/attr.no" "$2"
}
# scan_attribution <file>: succeeds (and so means "found") when <file> has such a line.
scan_attribution() {
  scan_attribution_lines "$1" "$scan_dir/attr.found"
  [ -s "$scan_dir/attr.found" ]
}

# scan_bad_email_lines <file> <out>: the number of the line of <file> for every email-like string outside the allowed shapes.
scan_bad_email_lines() {
  scan_input_ok "$1"
  scan_filter "$1" "$scan_dir/mail.1" -anoE "$scan_email"
  scan_split "$scan_dir/mail.1" "$scan_dir/mail.no" "$scan_dir/mail.tx"
  scan_filter "$scan_dir/mail.tx" "$scan_dir/mail.2" -anvE "$scan_email_ok"
  scan_pick "$scan_dir/mail.2" "$scan_dir/mail.no" "$2"
}
# scan_bad_email <file>: succeeds when <file> has such a string.
scan_bad_email() {
  scan_bad_email_lines "$1" "$scan_dir/mail.found"
  [ -s "$scan_dir/mail.found" ]
}

# scan_split <in> <keys> <texts>: cuts each line `key:text` at the first colon into two files with the same number of lines.
scan_split() {
  { LC_ALL=C sed 's/:.*//' "$1" > "$2" && LC_ALL=C sed 's/^[^:]*://' "$1" > "$3"; } || { echo "scan: could not read the hits"; echo "${scan_name:-scan}: ERROR"; exit 2; }
}
# scan_pick <numbered> <keys> <out>: the lines of <keys> whose line number stands before the colon of a line of <numbered> (grep -n), in order.
scan_pick() {
  LC_ALL=C awk 'FILENAME == ARGV[1] { sub(/:.*/, ""); if ($0 !~ /^[0-9]+$/) { bad = 1; exit 1 } if (!($0 in want)) n++; want[$0] = 1; next }
    (FNR "") in want { print; m++ } END { if (bad || m != n) exit 1 }' "$1" "$2" > "$3" || scan_io_failed
}

# mail_allowed <commit>: sets $ma_n to the number of address hits (after the allowed set) that `mail` entries of the list allow at their
# paths in <commit>: for each listed path that is a regular blob in the commit, the hits in that one file are counted by distinct string,
# and a string counts when the list has a `mail` line for that path with exactly its sha256. The list is $scan_dir/excl.mail (`path TAB
# sha256:<hex>` per line). The allowed strings are added to $scan_dir/ma.ok (`<commit>:path TAB string`). <commit> may be a tree.
# Returns 1 if a step cannot be done (the caller stops).
mail_allowed() {
  ma_n=0; ma_tab=$(printf '\t') || return 1
  LC_ALL=C awk -F'\t' '{ print $1 }' "$scan_dir/excl.mail" > "$scan_dir/ma.paths.a" || return 1
  LC_ALL=C sort -u "$scan_dir/ma.paths.a" > "$scan_dir/ma.paths" || return 1
  wc_lines "$scan_dir/ma.paths" || return 1; ma_expect=$wc_v; ma_seen=0
  while IFS= read -r ma_p; do
    ma_seen=$((ma_seen + 1))
    ma_id=$(neutral_git rev-parse --verify -q "$1:$ma_p" 2>/dev/null) || continue
    [ "$(neutral_git cat-file -t "$ma_id" 2>/dev/null)" = blob ] || continue
    ma_rc=0; neutral_git grep -IhoE "$scan_email" "$1" -- ":(literal)$ma_p" > "$scan_dir/ma.hits" 2>/dev/null || ma_rc=$?
    case $ma_rc in 0 | 1) ;; *) return 1 ;; esac
    sed 's/^[^:]*://' "$scan_dir/ma.hits" > "$scan_dir/ma.hits.s" || return 1
    scan_filter "$scan_dir/ma.hits.s" "$scan_dir/ma.red" -vE "$scan_email_ok"
    # the distinct hit strings with their counts (awk only counts), then one `sha256sum` of each string's exact bytes (no line break)
    LC_ALL=C awk '{ c[$0]++ } END { for (s in c) print c[s] "\t" s }' "$scan_dir/ma.red" > "$scan_dir/ma.counts" || return 1
    ma_k=0
    wc_lines "$scan_dir/ma.counts" || return 1; mc_expect=$wc_v; mc_seen=0
    while IFS=$ma_tab read -r ma_c ma_s; do
      mc_seen=$((mc_seen + 1))
      case $ma_c in '' | *[!0-9]*) return 1 ;; esac
      printf '%s' "$ma_s" > "$scan_dir/ma.str" || return 1
      sha256sum < "$scan_dir/ma.str" > "$scan_dir/ma.sum" || return 1
      read -r ma_h ma_rest < "$scan_dir/ma.sum" || return 1
      case $ma_h in '' | *[!0-9a-f]*) return 1 ;; esac
      [ "${#ma_h}" = 64 ] || return 1
      printf '%s\tsha256:%s\n' "$ma_p" "$ma_h" > "$scan_dir/ma.want" || return 1
      if grep_q -qxFf "$scan_dir/ma.want" "$scan_dir/excl.mail"; then
        ma_k=$((ma_k + ma_c)); printf '%s:%s\t%s\n' "$1" "$ma_p" "$ma_s" >> "$scan_dir/ma.ok" || return 1
      fi
    done < "$scan_dir/ma.counts"
    [ "$mc_seen" = "$mc_expect" ] || return 1
    ma_n=$((ma_n + ma_k))
  done < "$scan_dir/ma.paths"
  [ "$ma_seen" = "$ma_expect" ] || return 1
}
