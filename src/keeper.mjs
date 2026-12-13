// Autonomous keeper agent: watches a circle on Horizon and releases each
// round's payout ONLY when every member's contribution is verified on-chain.
// Usage: POT_SECRET=S... node src/keeper.mjs <plan.json>
// plan.json: { id, members:[pub...], contributionXlm, claimWindowDays }
import { Keypair } from '@stellar/stellar-sdk';
import { readFileSync } from 'node:fs';
import { planCircle, auditRound, releasePayout } from './orbit.mjs';

const plan = planCircle(JSON.parse(readFileSync(process.argv[2], 'utf8')));
const pot = Keypair.fromSecret(process.env.POT_SECRET);
const released = new Set();
console.log(`keeper watching circle ${plan.id}, pot ${pot.publicKey()}`);
for (;;) {
  for (const r of plan.rounds) {
    if (released.has(r.round)) continue;
    const audit = await auditRound(plan, r.round, pot.publicKey());
    console.log(new Date().toISOString(), `round ${r.round}: ${audit.collectedXlm}/${r.potXlm} XLM full=${audit.full}`);
    if (audit.full) {
      const p = await releasePayout(pot, plan, r.round);
      released.add(r.round);
      console.log(`  released claimable balance ${p.balanceId} to ${p.recipient} tx ${p.hash}`);
    }
  }
  if (released.size === plan.totalRounds) { console.log('all rounds released'); break; }
  await new Promise(res => setTimeout(res, 15000));
}
