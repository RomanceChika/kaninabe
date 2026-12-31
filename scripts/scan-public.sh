#!/bin/sh
# Scans every commit (tree, message, author) for: product words, local paths, key shapes, email-like strings.
# The word list is read from the file named by $SCAN_WORDS_FILE (one extended regex per line; '#' and blank lines ignored)
# and is never printed. A line of the form `@<path-prefix> <regex>` applies only to files under that prefix
# (used to keep the rules under docs/rules free of any product's vocabulary). Output is limited to a commit short id, a file path, a line number and counts: never a matched
# line or snippet, because the logs of a public repository are public. Do not add `set -x` or echo any pattern.
# With SCAN_QUIET set, the places (the `at path:line` lines) are left out too: counts and short ids only.
# A failing `git rev-list` or `git grep` (exit above 1) stops the scan with exit 2; it never reads as "no match".
# How: every distinct file of the trees of the commits is read once (neutral_layers), and the texts of all the commits are read as one file, so
# the time follows what the commits add, not commits x files. A finding names the commit(s) that brought it in.
# Usage: scan-public.sh [<base>]   (scans <base>..HEAD, or every commit reachable from HEAD)
#        scan-public.sh --revs <rev-list arguments...>   (scans exactly the commits `git rev-list <arguments>` names;
#        used by push-gate.sh to hand over the same commit set as its other steps)
set -eu
# The scan runs with explicit inputs only, not with whatever the caller's environment and git configuration say: it
# starts itself again under `env -i`, keeping just the variables that are inputs of the scan (the word list, the owner,
# the quiet switch, PATH and the temporary directory) and the git directory of the repository, which is decided here once,
# in the caller's environment (repo-context.sh). The second start is told so by its first ARGUMENT, which only this
# re-exec passes: a marker in the environment could be set from outside and would skip the clean environment, so there is none.
if [ "${1:-}" = "--inside-clean-env" ]; then
  shift
  ng_repo=${GIT_DIR:-}
else
  . "$(dirname "$0")/repo-context.sh"
  repo_resolve || { echo "scan: $repo_error"; echo "scan-public: ERROR"; exit 2; }
  exec env -i PATH="$PATH" HOME=/nonexistent XDG_CONFIG_HOME=/nonexistent LC_ALL=C.UTF-8 \
    GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null GIT_ATTR_NOSYSTEM=1 GIT_NO_REPLACE_OBJECTS=1 GIT_DIR="$repo_gitdir" \
    ${TMPDIR:+"TMPDIR=$TMPDIR"} ${SCAN_WORDS_FILE:+"SCAN_WORDS_FILE=$SCAN_WORDS_FILE"} ${SCAN_OWNER:+"SCAN_OWNER=$SCAN_OWNER"} \
    ${GITHUB_REPOSITORY_OWNER:+"GITHUB_REPOSITORY_OWNER=$GITHUB_REPOSITORY_OWNER"} ${SCAN_QUIET:+"SCAN_QUIET=$SCAN_QUIET"} \
    sh "$0" --inside-clean-env "$@"
fi
. "$(dirname "$0")/scan-rules.sh"
. "$(dirname "$0")/neutral-git.sh"
# The range is given to git as commit ids. With --revs the caller (the gate) already did that; names (a base, HEAD) are
# resolved here, once, in the real repository with replace refs ignored; the history is then read from the neutral repository.
if [ "${1:-}" = "--revs" ]; then shift; range="$*"; resolve_names=0; else base_name=${1:-}; resolve_names=1; fi
scan_name=scan-public
pat=; scoped=; commits=; gg_out=; ng_work=
trap 'rc=$?; scan_cleanup; guard_exit "$rc"' EXIT
pat=$(mktemp); scoped=$(mktemp)
# A list that is named (SCAN_WORDS_FILE set and not empty) must be a readable, non-empty file that word_list_read accepts: a list
# that cannot be read, or that holds no word, is exit 2, never a scan without it. No name = a scan without a list (the generic checks only).
if [ -n "${SCAN_WORDS_FILE:-}" ]; then
  [ -s "$SCAN_WORDS_FILE" ] || { echo "scan: the word list is missing or empty"; echo "scan-public: ERROR"; exit 2; }
  word_list_read "$SCAN_WORDS_FILE" "$pat" "$scoped" || { echo "scan: the word list $wl_err"; echo "scan-public: ERROR"; exit 2; }
fi
scan_check_patterns "$pat"
wc_lines "$scoped" || scan_io_failed
scoped_n=$wc_v; sc_seen=0
while IFS= read -r line; do sc_seen=$((sc_seen + 1)); printf '%s\n' "${line#* }" > "$pat.one"; scan_check_patterns "$pat.one"; done < "$scoped"
[ "$sc_seen" = "$scoped_n" ] || scan_io_failed
rm -f "$pat.one"
fail=0
generic='/Users/[A-Za-z0-9_.-]+|/home/[a-z0-9_.-]+/|C:\\Users|BEGIN [A-Z ]*PRIVATE KEY'
generic_ok='^/home/(u|a|user|x|me|app|runner|node)/$'
commits=$(mktemp); gg_out=$(mktemp); ng_work=$(mktemp -d)
# The exclusion list is read from the scripts directory of this script (never from the scanned tree, never from the environment); this scan
# uses its `mail` entries. A list that is missing or does not fit is exit 2.
excl_read "$(dirname "$0")/scan-exclusions.tsv" "$scan_dir/excl" || { echo "scan: $ex_err"; echo "scan-public: ERROR"; exit 2; }
excl_kind "$scan_dir/excl" mail "$scan_dir/excl.mail" || { echo "scan: scan-exclusions.tsv could not be read"; echo "scan-public: ERROR"; exit 2; }
# git grep runs in a neutral repository (no attributes from the tree or the clone, no user config): see neutral-git.sh.
neutral_git_setup "$ng_work" || { echo "scan: $ng_error"; echo "scan-public: ERROR"; exit 2; }
# A rev-list that fails is not an empty range: it stops the scan (exit 2), it does not read as "clean".
if [ "$resolve_names" = 1 ]; then
  head_id=$(ng_real git rev-parse --verify -q 'HEAD^{commit}' 2>/dev/null) || { echo "scan: git rev-list failed (HEAD is not a commit)"; echo "scan-public: ERROR"; exit 2; }
  range=$head_id
  if [ -n "$base_name" ]; then
    base_id=$(ng_real git rev-parse --verify -q "$base_name^{commit}" 2>/dev/null) || { echo "scan: git rev-list failed (the base is not a commit)"; echo "scan-public: ERROR"; exit 2; }
    range="$base_id..$head_id"
  fi
fi
rc=0; neutral_git rev-list $range > "$commits" 2>/dev/null || rc=$?
if [ "$rc" -ne 0 ]; then echo "scan: git rev-list failed (exit $rc)"; echo "scan-public: ERROR"; exit 2; fi
scan_stop() { echo "scan: $1"; echo "scan-public: ERROR"; exit 2; }
wc_lines "$commits" || scan_io_failed
commits_n=$wc_v
[ "$commits_n" != 0 ] || { scan_finish scan-public 0; exit 0; }

# ---- the files ----
L=$ng_work/layers
rc=0; neutral_layers "$commits" "$L" || rc=$?
case $rc in 0) ;; 3) scan_stop "a file name has a control character" ;; *) scan_stop "could not read the files of the commits" ;; esac
trees=$(cat "$L.trees") || scan_stop "could not read the files of the commits"
# gg ARGS... [-- <path>]: git grep over the layers into $gg_out. Exit 1 (no match) is an empty result; anything above is an error that stops the scan.
gg_path=
gg() {
  : > "$gg_out" || scan_io_failed
  [ -n "$trees" ] || return 0
  rc=0
  # shellcheck disable=SC2086
  if [ -n "$gg_path" ]; then neutral_git grep "$@" $trees -- "$gg_path" > "$gg_out" 2>/dev/null || rc=$?
  else neutral_git grep "$@" $trees > "$gg_out" 2>/dev/null || rc=$?; fi
  [ "$rc" -le 1 ] || scan_stop "git grep failed (exit $rc)"
}
# show_at: the places (path:line) of the last gg -n; not printed when SCAN_QUIET is set (a public log: counts only).
show_at() {
  [ -z "${SCAN_QUIET:-}" ] || return 0
  cut -d: -f2,3 "$gg_out" > "$ng_work/at.1" || scan_io_failed
  sed -n '1,50s|^|  at |p' "$ng_work/at.1" || scan_io_failed
}
# report <hits> <label> <unit>: <hits> holds a line `tree:path` per finding; prints `<label>: N <unit> in <short id>` for every commit that brought
# a file with a finding in. A finding that no commit accounts for stops the scan.
report() {
  LC_ALL=C awk -F'\t' '
    FILENAME == ARGV[1] { c[$0]++; next }
    FILENAME == ARGV[2] { tree[FNR] = $0; next }
    FILENAME == ARGV[3] { k = tree[$1] ":" $3; if (k in c) { want[$2 "\t" $3] = c[k]; found++ } next }
    { k = $2 "\t" $3; if (k in want) { if (!($1 in sum)) id[++n] = $1; sum[$1] += want[k] } }
    END { for (k in c) all++; if (!n || all != found) exit 1; for (i = 1; i <= n; i++) print sum[id[i]] " " substr(id[i], 1, 8) }
  ' "$1" "$L.trees" "$L.entries" "$L.intro" > "$ng_work/report" || scan_stop "could not name the commit of a finding"
  wc_lines "$ng_work/report" || scan_io_failed; rp_expect=$wc_v; rp_seen=0
  while read -r rp_n rp_c; do rp_seen=$((rp_seen + 1)); echo "$2: $rp_n $3 in $rp_c"; done < "$ng_work/report"
  [ "$rp_seen" = "$rp_expect" ] || scan_io_failed
}
# files: the last `gg -lz` as lines `tree:path` in $ng_work/files; sets $n to their number
files() { tr '\000' '\n' < "$gg_out" > "$ng_work/files" || scan_io_failed; wc_num -l "$ng_work/files" || scan_stop "could not count lines"; n=$wc_v; }
# strings <allowed>: the last `gg -oz` (`tree:path NUL string`) without the strings that match <allowed>, as lines `tree:path TAB string` in $ng_work/hits
strings() {
  tr '\000' '\t' < "$gg_out" > "$ng_work/raw" || scan_stop "could not read the hits"
  cut -f2- "$ng_work/raw" > "$ng_work/str" || scan_stop "could not read the hits"
  wc_num -l "$ng_work/raw" || scan_stop "could not count lines"; st_n=$wc_v
  wc_num -l "$ng_work/str" || scan_stop "could not count lines"
  [ "$wc_v" = "$st_n" ] || scan_stop "could not read the hits"
  scan_filter "$ng_work/str" "$ng_work/bad" -anvE "$1"
  scan_pick "$ng_work/bad" "$ng_work/raw" "$ng_work/hits"
}
if [ -s "$pat" ]; then
  gg -IlzE -f "$pat"; files
  if [ "$n" != 0 ]; then report "$ng_work/files" "word list" "file(s)"; gg -InE -f "$pat"; show_at; fail=1; fi
fi
sc_seen=0
while IFS= read -r line; do
  sc_seen=$((sc_seen + 1))
  prefix=${line%% *}; prefix=${prefix#@}; re=${line#* }
  gg_path=$prefix
  gg -IlzE -e "$re"; files
  if [ "$n" != 0 ]; then
    if [ -n "${SCAN_QUIET:-}" ]; then where="file(s)"; else where="file(s) under $prefix"; fi
    report "$ng_work/files" "scoped word list" "$where"; gg -InE -e "$re"; show_at; fail=1
  fi
done < "$scoped"
gg_path=
[ "$sc_seen" = "$scoped_n" ] || scan_io_failed

gg -IozE -e "$generic"; strings "$generic_ok"
if [ -s "$ng_work/hits" ]; then
  cut -f1 "$ng_work/hits" > "$ng_work/keys" || scan_io_failed
  report "$ng_work/keys" "local path or key shape" "hit(s)"; fail=1
fi

gg -IozE -e "$scan_email"; strings "$scan_email_ok"
# a `mail` entry allows one exact string at one path (mail_allowed names those hits, tree by tree)
if [ -s "$ng_work/hits" ] && [ -s "$scan_dir/excl.mail" ]; then
  : > "$scan_dir/ma.ok" || scan_io_failed
  LC_ALL=C awk '{ t = substr($0, 1, 40); if (!(t in s)) { s[t] = 1; print t } }' "$ng_work/hits" > "$ng_work/ma.trees" || scan_io_failed
  wc_lines "$ng_work/ma.trees" || scan_io_failed; mt_expect=$wc_v; mt_seen=0; mt_n=0
  while IFS= read -r t; do
    mt_seen=$((mt_seen + 1))
    mail_allowed "$t" || scan_stop "could not check the mail entries"
    mt_n=$((mt_n + ma_n))
  done < "$ng_work/ma.trees"
  [ "$mt_seen" = "$mt_expect" ] || scan_io_failed
  LC_ALL=C awk -v want="$mt_n" 'FILENAME == ARGV[1] { ok[$0] = 1; next } $0 in ok { n++; next } { print } END { if (n + 0 != want) exit 1 }' \
    "$scan_dir/ma.ok" "$ng_work/hits" > "$ng_work/hits.m" || scan_stop "could not check the mail entries"
  mv "$ng_work/hits.m" "$ng_work/hits" || scan_io_failed
fi
if [ -s "$ng_work/hits" ]; then
  cut -f1 "$ng_work/hits" > "$ng_work/keys" || scan_io_failed
  report "$ng_work/keys" "email-like string" "hit(s)"; fail=1
fi

# ---- the texts of the commits ----
# The text of a commit is the raw object (every header, the whole message) with NUL as a line break; see neutral_commit_text. The texts of all the
# commits are one file, cut by the byte counts that `cat-file --batch` gives, so nothing in a text can pass for the end of it; <starts>
# holds the first line of each. Every rule is about one line. A commit that cannot be read, or that did not come out, stops the scan.
# The mail rule reads the same text, except that from the first `author` and the first `committer` line only the one <...> that the
# identity rule checks is taken out (the first '<' to the first '>' after it: the address git itself reads as %ae / %ce, and
# GitHub's web-flow committer address is allowed there). The name and anything after the address stay in the text, and so does
# a second such line or one after the headers.
text=$ng_work/text; text_mail=$ng_work/text-mail; starts=$ng_work/starts
neutral_git cat-file --batch < "$commits" > "$text.raw" 2>/dev/null || scan_stop "could not read a commit"
tr '\000' '\n' < "$text.raw" > "$text.nl" || scan_stop "could not read a commit"
: > "$text" && : > "$text_mail" && : > "$starts" || scan_io_failed
LC_ALL=C awk -v text="$text" -v mail="$text_mail" -v starts="$starts" '
  function strip(l,  i, j) { i = index(l, "<"); if (!i) return l; j = index(substr(l, i + 1), ">"); if (!j) return l; return substr(l, 1, i - 1) substr(l, i + j + 1) }
  FILENAME == ARGV[1] { id[++n] = $0; next }
  !left { if (NF != 3 || $1 != id[++k] || $2 != "commit" || $3 !~ /^[0-9]+$/) { bad = 1; exit 1 }
    left = $3 + 1; h = 1; a = 0; m = 0; print (out + 1) "\t" $1 > starts; next }
  { left -= length($0) + 1; if (0 > left) { bad = 1; exit 1 }
    out++; print > text
    if (h && $0 == "") h = 0
    if (h && !a && /^author /) { a = 1; print strip($0) > mail }
    else if (h && !m && /^committer /) { m = 1; print strip($0) > mail }
    else print > mail }
  END { if (bad || left || k != n) exit 1 }
' "$commits" "$text.nl" || scan_stop "could not read a commit"
# say_commits <numbers> <what>: `<what> <short id>` for every commit that holds one of these lines of the text
say_commits() {
  LC_ALL=C awk -F'\t' '
    FILENAME == ARGV[1] { sub(/:.*/, ""); if ($0 !~ /^[0-9]+$/) { bad = 1; exit 1 } hit[$0 + 0] = 1; if ($0 + 0 > max) max = $0 + 0; next }
    { from[++n] = $1 + 0; id[n] = $2 }
    END { if (bad || !n) exit 1; k = 1
      for (l = 1; l <= max; l++) if (l in hit) { while (n > k && l >= from[k + 1]) k++; if (k != last) print substr(id[k], 1, 8); last = k } }
  ' "$1" "$starts" > "$ng_work/said" || scan_stop "could not name the commit of a finding"
  [ -s "$ng_work/said" ] || scan_stop "could not name the commit of a finding"
  sed "s/^/$2 /" "$ng_work/said" || scan_io_failed
  fail=1
}
if [ -s "$pat" ]; then
  # in the locale of the scan and byte for byte (a pattern's `.` matches a byte that is not valid UTF-8 only in the second run). A word in an
  # encoding that is not UTF-8 does not match.
  scan_filter "$text" "$ng_work/w.1" -aniE -f "$pat"
  (LC_ALL=C && export LC_ALL && scan_filter "$text" "$ng_work/w.2" -aniE -f "$pat") || exit 2
  cat "$ng_work/w.1" "$ng_work/w.2" > "$ng_work/w" || scan_io_failed
  if [ -s "$ng_work/w" ]; then say_commits "$ng_work/w" "word list: commit message or author of"; fi
fi
scan_attribution_lines "$text" "$ng_work/attr"
if [ -s "$ng_work/attr" ]; then say_commits "$ng_work/attr" "attribution line in"; fi
scan_bad_email_lines "$text_mail" "$ng_work/mail"
if [ -s "$ng_work/mail" ]; then say_commits "$ng_work/mail" "email-like string in the message of"; fi

# Author and committer: a GitHub noreply address naming no AI. A squash merge turns each into a co-author trailer.
# (These stay on the identity fields: the AI words are about who the author is, not about anything written in a message.)
# Two lines per commit in <names> and in <addrs>; an address that is empty (no <...>, or one that is not closed) is an empty line, and
# every line must match, so it is red.
neutral_git log --no-walk=unsorted --stdin --format='%H%n%an%n%cn%n%ae%n%ce' < "$commits" > "$ng_work/ident" 2>/dev/null || scan_stop "could not read a commit"
: > "$ng_work/names" && : > "$ng_work/addrs" || scan_io_failed
LC_ALL=C awk -v names="$ng_work/names" -v addrs="$ng_work/addrs" '
  FILENAME == ARGV[1] { id[++n] = $0; next }
  { r = (FNR - 1) % 5 }
  r == 0 { if ($0 != id[++k]) { bad = 1; exit 1 } next }
  r <= 2 { print > names; next }
  { print > addrs }
  END { if (bad || k != n || r != 4) exit 1 }
' "$commits" "$ng_work/ident" || scan_stop "could not read a commit"
scan_filter "$ng_work/names" "$ng_work/i.1" -aniE "$scan_ai"
scan_filter "$ng_work/addrs" "$ng_work/i.2" -anvE "$scan_ident_ok"
if [ -s "$ng_work/i.1" ] || [ -s "$ng_work/i.2" ]; then
  cat "$ng_work/i.1" "$ng_work/i.2" > "$ng_work/i" || scan_io_failed
  LC_ALL=C awk '{ print 2 * NR - 1 "\t" $0 }' "$commits" > "$starts" || scan_io_failed
  say_commits "$ng_work/i" "author or committer not allowed in"
fi
scan_finish scan-public "$fail"
