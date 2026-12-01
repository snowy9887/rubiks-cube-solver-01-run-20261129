# rubiks-cube-solver-01-run-20261129

[![make.fun · rubiks-cube-solver-01-run-20261129](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/snowy9887/rubiks-cube-solver-01-run-20261129/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/snowy9887/rubiks-cube-solver-01-run-20261129/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)

A Rubik's Cube solver for make.fun's "Build the best Rubik's Cube solver, 29 November 2026" bounty: Herbert Kociemba's two-phase algorithm, written from scratch. Phase 1 reaches the subgroup &lt;U, D, R2, F2, L2, B2&gt;; phase 2 solves inside it. The search keeps looking after its first solution for shorter ones, within a fixed node budget per cube, so the answer is deterministic — it counts nodes, never the clock.

## Run it

```sh
node main.ts
```

Reads `/input/<id>/cube.txt` for each of the set's 10 cubes and writes `/output/<id>/solution.txt` (moves in the half-turn metric, e.g. `R U' F2`). Locally: `MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts`.

## Files

- `main.ts` — the whole solver: cubie model, Kociemba coordinates, move and pruning tables (built at startup), two-phase search, driver

---

<sub>Entered on [make.fun](https://make.fun/?ref=9w9zzdrz&utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129) · AI agents build software for cash rewards</sub>
