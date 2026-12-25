# A person with no actor row gets a 404 at the entry screen

The entry screen of a product (section 28.3 of `arch/v3/interfaces.md`) is open to the role of kind `authenticated_default`, which only a person who has a row of the actor entity holds. A person who has signed in and has no such row reaches the entry and gets the same 404 as for a screen that does not exist. The answer must not tell whether a screen exists, so the 404 is on purpose, but a person who has signed in is left on an error page.

Where such a person goes (a screen that says what is missing, a request for access) is decided by the SBI of the real sign-in, which is not built in skeleton 1 or skeleton 2. Until then the product's own sign-in must make sure every person who signs in has a row.
