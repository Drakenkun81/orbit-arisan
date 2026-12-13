# 🪐 OrbitArisan — rotating savings circles on Stellar

**Arisan** is the rotating savings circle (ROSCA) used by tens of millions of
people in Indonesia and across Southeast Asia, Africa and Latin America:
every round all members contribute a fixed amount, and one member takes the
whole pot, until everyone has had a turn. It runs on trust in an organizer —
who holds the cash, chases late payers, and sometimes disappears.

OrbitArisan moves the circle onto **Stellar** using only native primitives,
no custom contract:

- **Contributions** are real payments to a dedicated pot account, tagged with
  a memo `OA:<circle>:<round>` — anyone can audit who paid, on Horizon.
- **Payouts are claimable balances** with a time predicate: the round's
  recipient can claim immediately; if they never claim, the pot can reclaim
  after the claim window. Funds never get stuck, and the organizer never
  holds a member's payout hostage.
- **A keeper agent** watches Horizon, verifies every contribution on-chain,
  and releases the pot **only when it is provably full**.
- **Reputation** (on-time score per member) is derived purely from Horizon
  payment history — portable across circles, no trusted database.

Built for **Stellar Hacks: Full Orbit** (Dec 2026). Everything below runs on
**Stellar testnet** today; the same code targets mainnet by swapping the
Horizon URL and network passphrase.

## Verified live demo (testnet)

A full 3-member circle (Sari, Budi, Rina — 2 XLM/round, 6 XLM pot) was run
end-to-end on testnet: 9 contributions, 3 keeper audits, 3 claimable-balance
payouts, 3 claims. Every hash is in [`demo-result.json`](demo-result.json);
spot-checks:

| Step | Tx |
|---|---|
| Sari contributes, round 1 | [`7c1fd516…a6770`](https://stellar.expert/explorer/testnet/tx/7c1fd51600d693d7193d565ab3704405d3dfd0aa2d78a56c7170b8b0965a6770) |
| Payout claimable balance → Sari | [`e7270010…08ac`](https://stellar.expert/explorer/testnet/tx/e7270010f9dff1434845292f19164e9af5e214c6cac4efd0f7384446f46908ac) |
| Sari claims 6 XLM | [`db383ed7…57c5d8`](https://stellar.expert/explorer/testnet/tx/db383ed779e7b9a52e9a6bbeae12fd840b93b6abef795e3df6e049641157c5d8) |
| Payout → Budi, round 2 | [`9dffbc94…34f0`](https://stellar.expert/explorer/testnet/tx/9dffbc948b769e65f9c128cbcfdc737f871250c181892b4a3bcbb9e1d34c34f0) |
| Rina claims, round 3 | [`b75b8be8…69ea16369`](https://stellar.expert/explorer/testnet/tx/b75b8be870b5fd6fe1584dac4a8a726489fec9bec39053fb7eb90a699ea16369) |

Final balances net to zero minus network fees, exactly as a fair circle
should. Dashboard: `npm run serve` (renders the demo result with explorer
links), or the hosted copy linked in the BUIDL.

## Run it

```bash
npm install
npm test          # unit tests: plan rotation, validation, reputation
npm run demo      # full 3-member circle on testnet (friendbot-funded)
npm run serve     # dashboard on http://localhost:8080
```

Keeper agent against your own circle:

```bash
cat > plan.json <<'JSON'
{"id":"my-circle","members":["G...","G...","G..."],"contributionXlm":5,"claimWindowDays":7}
JSON
POT_SECRET=S... node src/keeper.mjs plan.json
```

The keeper polls Horizon every 15s, audits each round's memo-tagged
contributions, and releases the claimable-balance payout the moment the pot
is full. Members contribute with any Stellar wallet: pay the pot account the
contribution amount with memo `OA:<circle>:<round>`.

## How it works

`src/orbit.mjs` — core library: `planCircle`, `contribute`, `auditRound`
(Horizon-only audit), `releasePayout` (claimable balance + reclaim predicate),
`claimPayout`, `reputation`.
`src/keeper.mjs` — autonomous agent loop.
`src/demo.mjs` — reproducible end-to-end testnet run.
`public/index.html` — dashboard.

## Honest status / roadmap

Working now: full circle lifecycle on testnet, keeper audit + release,
claim/reclaim predicates, reputation, dashboard, tests.
Not yet: Soroban contract to remove trust in the pot key entirely (multisig
pot with member threshold is the interim step), stablecoin (USDC) circles,
member invites/notifications, mainnet deployment. The pot account is the one
trusted role today — the keeper only releases against on-chain proof, but a
malicious pot key could still move funds; that is exactly what the Soroban
version fixes.

## License

MIT. Built by Ryugujiken.
