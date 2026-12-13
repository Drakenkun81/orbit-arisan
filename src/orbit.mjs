// OrbitArisan core: rotating savings circles (arisan / ROSCA) on Stellar.
//
// Design (no custom contract needed — Stellar native primitives):
//  - A circle has N members, a fixed contribution per round, N rounds.
//    In round r every member contributes; member r receives the whole pot.
//  - Contributions are real payments to a dedicated pot account, tagged with
//    a text memo "OA:<circleId>:<round>" so anyone can audit them on Horizon.
//  - The payout is a CLAIMABLE BALANCE to the round's recipient with a
//    time predicate: the recipient can claim immediately, and if they never
//    claim, the pot can reclaim after the claim window (no funds stuck).
//  - A keeper agent watches Horizon, verifies every contribution on-chain,
//    and only releases the payout when the pot is provably full.
//  - Reputation: every on-time contribution / late / missed round is derived
//    purely from Horizon payment history — portable, no trusted database.
import { Horizon, Keypair, TransactionBuilder, Networks, Operation, Asset, Memo, Claimant } from '@stellar/stellar-sdk';

export const HORIZON = process.env.HORIZON_URL || 'https://horizon-testnet.stellar.org';
export const FRIENDBOT = process.env.FRIENDBOT_URL || 'https://friendbot.stellar.org';
export const server = new Horizon.Server(HORIZON);
export const PASSPHRASE = Networks.TESTNET;

export const memoFor = (circleId, round) => `OA:${circleId}:${round}`;

export function planCircle({ id, members, contributionXlm, claimWindowDays = 7 }) {
  if (!/^[a-z0-9-]{3,12}$/.test(id)) throw new Error('circle id: 3-12 chars [a-z0-9-]');
  if (!Array.isArray(members) || members.length < 2) throw new Error('need >= 2 members');
  if (!(contributionXlm > 0)) throw new Error('contribution must be > 0');
  const rounds = members.map((recipient, i) => ({
    round: i + 1,
    recipient,
    potXlm: +(contributionXlm * members.length).toFixed(7),
    memo: memoFor(id, i + 1),
  }));
  return { id, members, contributionXlm, claimWindowDays, rounds, totalRounds: members.length };
}

async function submit(kp, ops, memo) {
  const account = await server.loadAccount(kp.publicKey());
  let tx = new TransactionBuilder(account, { fee: '1000', networkPassphrase: PASSPHRASE });
  for (const op of ops) tx = tx.addOperation(op);
  if (memo) tx = tx.addMemo(Memo.text(memo));
  const built = tx.setTimeout(180).build();
  built.sign(kp);
  const res = await server.submitTransaction(built);
  return res.hash;
}

export async function fundTestnet(kp) {
  const r = await fetch(`${FRIENDBOT}?addr=${kp.publicKey()}`);
  if (!r.ok) throw new Error(`friendbot ${r.status}`);
  return r.json();
}

export async function balanceXlm(pub) {
  const a = await server.loadAccount(pub);
  return a.balances.find(b => b.asset_type === 'native')?.balance ?? '0';
}

/** Member contributes this round's share to the pot account. Returns tx hash. */
export function contribute(memberKp, potPub, plan, round) {
  return submit(memberKp, [Operation.payment({
    destination: potPub, asset: Asset.native(),
    amount: String(plan.contributionXlm),
  })], memoFor(plan.id, round));
}

/**
 * Keeper releases the pot as a claimable balance to the round recipient.
 * Recipient: claimable now. Pot: reclaimable after claimWindowDays.
 * Returns { hash, balanceId }.
 */
export async function releasePayout(potKp, plan, round, nowSec = Math.floor(Date.now() / 1000)) {
  const r = plan.rounds[round - 1];
  const reclaimAfter = nowSec + plan.claimWindowDays * 86400;
  const claimants = [
    new Claimant(r.recipient, Claimant.predicateUnconditional()),
    new Claimant(potKp.publicKey(), Claimant.predicateNot(Claimant.predicateBeforeAbsoluteTime(String(reclaimAfter)))),
  ];
  const hash = await submit(potKp, [Operation.createClaimableBalance({
    asset: Asset.native(), amount: String(r.potXlm), claimants,
  })], memoFor(plan.id, round) + ':pay');
  // Resolve the balance id from Horizon so the recipient can claim it.
  const cbs = await server.claimableBalances().sponsor(potKp.publicKey()).limit(50).order('desc').call();
  const cb = cbs.records.find(c => c.last_modified_ledger && parseFloat(c.amount) === r.potXlm &&
    c.claimants.some(cl => cl.destination === r.recipient));
  return { hash, balanceId: cb?.id ?? null, recipient: r.recipient, potXlm: r.potXlm, reclaimAfter };
}

/** Recipient claims their payout. Returns tx hash. */
export function claimPayout(recipientKp, balanceId) {
  return submit(recipientKp, [Operation.claimClaimableBalance({ balanceId })]);
}

/**
 * Audit a round purely from Horizon: which members actually paid the pot
 * with the round memo, and how much. This is what the keeper trusts.
 */
export async function auditRound(plan, round, potPub) {
  const memo = memoFor(plan.id, round);
  const page = await server.payments().forAccount(potPub).limit(200).order('desc').call();
  const paid = new Map();
  for (const p of page.records) {
    if (p.type !== 'payment' || p.to !== potPub || p.asset_type !== 'native') continue;
    const tx = await server.transactions().transaction(p.transaction_hash).call();
    if (tx.memo !== memo) continue;
    paid.set(p.from, (paid.get(p.from) || 0) + parseFloat(p.amount));
  }
  const members = plan.members.map(m => ({
    member: m, paidXlm: +(paid.get(m) || 0).toFixed(7),
    ok: (paid.get(m) || 0) >= plan.contributionXlm - 1e-9,
  }));
  return { round, memo, members, full: members.every(m => m.ok),
           collectedXlm: +members.reduce((s, m) => s + m.paidXlm, 0).toFixed(7) };
}

/** Reputation score 0-100 per member from audited rounds. Pure function. */
export function reputation(audits) {
  const score = new Map();
  for (const a of audits) for (const m of a.members) {
    const s = score.get(m.member) || { rounds: 0, onTime: 0 };
    s.rounds++; if (m.ok) s.onTime++;
    score.set(m.member, s);
  }
  return [...score.entries()].map(([member, s]) => ({
    member, ...s, score: s.rounds ? Math.round(100 * s.onTime / s.rounds) : 100,
  }));
}
