# Balance bot

> **Agents: run the bot only when the user explicitly asks for balance to be checked** (for
> example "check the balance", "run the balance bot", "simulate play-throughs"). Do not run it to
> verify an ordinary change, as part of `pnpm verify`, or on your own initiative: it is slow (a
> full run takes minutes) and its numbers mean nothing without a balance question to answer. When
> balance has not been asked about, reason from the formulas and `src/app/balance.test.ts`
> instead.

The bot plays new games through the real game controller (`src/app/gameController.ts`) with a
simple strategy and reports how credits, gear and income grow per jump. It answers questions such
as "does any strategy earn far more than trading?" and "how many jumps until tier-2 gas?". It plays
badly on purpose (greedy, no foresight): compare strategies against each other and against the
`trade` baseline, and do not read its figures as what a good player earns.

It is not a test. `pnpm test:unit` and CI only run `src/**/*.test.ts`; the bot lives in
`balance/*.sim.ts` and runs only through its own config.

## Running it

```bash
source ~/.nvm/nvm.sh && nvm use 26
pnpm balance                                   # every strategy, seeds 1, 2, 5, 200 jumps
BALANCE_STRATEGIES=trade,stakes BALANCE_SEEDS=1,3 BALANCE_JUMPS=300 pnpm balance
```

| Variable             | Default                            | Meaning                        |
| -------------------- | ---------------------------------- | ------------------------------ |
| `BALANCE_STRATEGIES` | all of `STRATEGIES` in `bot.ts`    | Comma-separated strategy names |
| `BALANCE_SEEDS`      | `1,2,5`                            | Comma-separated galaxy seeds   |
| `BALANCE_JUMPS`      | `200`                              | Jumps each game plays          |
| `BALANCE_OUT`        | `$TMPDIR/space-trader-balance.txt` | Where the report is written    |

Vitest hides console output from a passing run, so the report goes to the file only. It is
rewritten after every game, so a long run can be read while it goes on. On the 1 GB dev VM a
200-jump game takes from a few seconds to a minute; keep runs to a few strategies and seeds.

## Strategies

| Name            | What it does on top of greedy trading                                             |
| --------------- | --------------------------------------------------------------------------------- |
| `trade`         | Nothing: the baseline every other strategy is judged against                      |
| `contracts`     | Takes every contract it can carry and flies them first                            |
| `shop`          | Seeks shipyards selling a better tank, hold or drive it can afford                |
| `shopContracts` | `shop` and `contracts`                                                            |
| `fight`         | `shop`, buys guns, fights what the radar calls even or favourable, hunts bounties |
| `stakes`        | `shop` and `contracts`, sells one unit at a time, buys stakes wherever Allied     |
| `outposts`      | `shop` and `contracts`, builds, upgrades and collects outposts                    |
| `scavenge0`–`2` | Never trades: sweeps salvage caches in empty systems of range tier 0, 1 or 2      |

Add a strategy by adding flags to `Strategy` and an entry to `STRATEGIES` in `bot.ts`.

## Reading the report

```
== shop seed 1  battles {"won":3}  forced {}
  j50 cr=3307 gas=T2 engine=1 armour=1 cargo=35 space=T1 allied=0 | trade=6856 contracts=0 …
```

Each game has a header (battle outcomes, encounters it could not settle its usual way, and
`STOPPED` if it ended early) and a line per checkpoint (jumps 10, 25, 50, 100, …, and the last):
credits, the highest gas tier carried, core module grades, the range tier of the space it is in,
factions at Allied, and running totals of where credits came from and went.

What to look for:

- A strategy whose credits grow much faster than `trade` on the same seeds is a loophole, unless
  it carries a matching risk or effort.
- Passive income (`dividends`, outposts) should stay a small share of the total.
- `stakes` reaching `allied` quickly means standing is too cheap to farm.
- A game that `STOPPED`, or whose credits sit unspent while gear stays the same, usually means the
  bot is stuck (no route, no shipyard in reach), not that the economy is wrong. Check before
  changing a formula.
- Results vary a lot by seed: always compare several seeds.

Lasting balance rules belong in `src/app/balance.test.ts`, which does run in CI.
