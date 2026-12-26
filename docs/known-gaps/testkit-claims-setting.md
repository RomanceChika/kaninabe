# The testkit names the setting of the claims itself

`DisposableDb.as` of `@kaninabe/testkit/db` puts the claims into the setting `request.jwt.claims`. The profile of a platform names the same setting in `actorId.setting`. No check compares the two names, because the module that holds the profile is not in the tree yet.

- **What it lets through.** When the profile names another setting, the database tests run without an actor: a test that expects a refusal is green for the wrong reason.
- **Where it closes.** In the pull request that brings the profile: it adds a test that `actorId.setting` of every profile is the name that the testkit uses, and deletes this file.
