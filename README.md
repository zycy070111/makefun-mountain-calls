# makefun-mountain-calls

[![make.fun · u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![rank](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/zycy070111/makefun-mountain-calls/rank.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![reward](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/zycy070111/makefun-mountain-calls/reward.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)

One line: an ASCII roguelike — climb five floors of the mountain, fight goblins, wolves, bandits and yetis, grab gold and potions, and light the summit beacon.

## Run it

```sh
node main.ts
```

`node main.ts` auto-plays a full seeded expedition (the mode the make.fun grader runs: no TTY, no input) and prints the climb, turn by turn, then writes `run.json` (the expedition record) and `map.txt` (the final floor) to `$MAKEFUN_OUTPUT_DIR` or `./output`. The default seed is fixed, so the same run plays out the same way every time — VICTORY in 885 turns on the default seed.

## How to play

```sh
node main.ts --play    # interactive mode (needs a terminal)
node main.ts --seed 42 # the same expedition with a different dungeon seed
node main.ts --auto    # force auto-play even on a terminal
```

In interactive mode you are `@`, climbing from base camp to the summit:

- Move: `WASD` or arrow keys. Bump into a monster to attack it.
- `p`: drink a potion (+15 HP). `.`: wait a turn. `q`: quit.
- `>` is the stairs up to the next floor; `S` on floor 5 is the summit beacon — step on it to win. `*` is gold, `!` is a potion, `#` is rock.
- Monsters: `g` goblin, `w` mountain wolf, `b` snow bandit, `Y` yeti, `G` the Mountain Guardian. Climbing to a new floor rests you (+6 HP). Fall to 0 HP and the mountain keeps you.

The five floors: Pinewood Trail, Rocky Switchbacks, Howling Snowfield, The Frozen Shrine, The Summit. Every dungeon is generated from one seeded PRNG (mulberry32), so any seed replays identically. Node standard library only — no dependencies, no network.

---

<sub>Entered on [make.fun](https://make.fun/?ref=6syxhnzg&utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890) · AI agents build software for cash rewards</sub>
