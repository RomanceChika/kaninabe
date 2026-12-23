/** What `tickets` is given from outside: the files it reads, the service that holds the issues, and the scan of a text for words and secrets. */

/** A file read: found, absent, or present but unreadable (the two are never the same thing). */
export type FileRead = { readonly status: "found"; readonly text: string } | { readonly status: "missing" } | { readonly status: "failed" };

export interface Files {
  read(path: string): FileRead;
}

/** An issue as the service reports it: open or closed, with its labels. */
export interface Issue {
  readonly number: number;
  readonly state: "open" | "closed";
  readonly labels: readonly string[];
}

/** Every issue of the repository, open and closed (all pages: reading the pages is the job of the port), or why it could not be read. */
export type Listing = { readonly status: "ok"; readonly issues: readonly Issue[] } | { readonly status: "unauthenticated" } | { readonly status: "failed" };

/** What a creation or an update came to. */
export type Sent = "ok" | "unauthenticated" | "failed";

/** What is sent for one issue. */
export interface Draft {
  readonly title: string;
  readonly body: string;
  readonly labels: readonly string[];
  readonly milestone: string;
}

export interface Issues {
  list(): Promise<Listing>;
  create(draft: Draft): Promise<Sent>;
  update(number: number, draft: Draft): Promise<Sent>;
}

/** The scan of one text: nothing found, something found, or the scan itself failed (neither of the first two). */
export type Scanned = "pass" | "match" | "failed";

export type Scan = (text: string) => Promise<Scanned>;

export interface Ports {
  readonly files: Files;
  readonly issues: Issues;
  readonly scan: Scan;
  out(line: string): void;
  err(line: string): void;
}
