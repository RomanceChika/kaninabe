# The engine of the runtime does not compare decimals

A `compare` or `in` node with `as: 'decimal'` is always unknown to `evaluateGuard` of `@kaninabe/runtime/engine`, so `canFire` refuses every transition whose guard needs it (RT-035 in `packages/runtime/SPEC.md`).

- **Why.** The interface book gives the runtime an own `compareDecimal`, which the entry `./input` brings. Comparing decimals as JavaScript numbers in the meantime would permit what the database refuses.
- **What it costs.** A guard on a decimal column permits nobody. That is the safe side, and no specification of skeleton 1 has such a guard.
- **Where it closes.** In unit D-11, which brings `compareDecimal` and connects it to the engine.
