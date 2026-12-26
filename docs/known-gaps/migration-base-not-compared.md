# Nobody compares the base revision of the migrations with the database

`check:migrations` compares the migration files of the working tree with a base revision that the caller names. The base is meant to be the last revision whose migrations are applied to a database that is kept. No check asks the database which migrations it has.

- **What it lets through.** When the caller names a revision that is not the applied one (an older one, one with no migration, or a newer one such as `HEAD`), a changed or deleted file that the database already has can be green. The next run of the migrations then stops at a taken name, or the database stays on the old spec while the product runs the new one.
- **Where it closes.** In the unit that upgrades an applied database: it keeps a record of the applied migrations in the database, compares the base with it, and deletes this file.
