// End-to-end demo on Stellar TESTNET: 3-member circle, 2 XLM per round.
// Creates fresh testnet wallets (friendbot), runs every round for real:
// contribute -> keeper audits on Horizon -> claimable-balance payout -> claim.
// Writes demo-result.json with every tx hash for judges to verify.
import { Keypair } from '@stellar/stellar-sdk';
import { writeFileSync, mkdirSync } from 'node:fs';
import { planCircle, fundTestnet, balanceXlm, contribute, auditRound, releasePayout, claimPayout, reputation } from './orbit.mjs';

const NAMES = ['Sari', 'Budi', 'Rina'];
const kps = NAMES.map(() => Keypair.random());
const pot = Keypair.random();
console.log('Funding testnet wallets via friendbot…');
for (const kp of [...kps, pot]) { await fundTestnet(kp); console.log(' ', kp.publicKey()); }

const plan = planCircle({ id: 'orbit1', members: kps.map(k => k.publicKey()), contributionXlm: 2 });
const result = { network: 'testnet', plan, pot: pot.publicKey(), members: NAMES.map((n, i) => ({ name: n, pub: kps[i].publicKey() })), rounds: [] };
const audits = [];

for (const r of plan.rounds) {
  console.log(`\nRound ${r.round}: pot ${r.potXlm} XLM -> ${NAMES[r.round - 1]}`);
  const contributions = [];
  for (let i = 0; i < kps.length; i++) {
    const hash = await contribute(kps[i], pot.publicKey(), plan, r.round);
    contributions.push({ member: NAMES[i], hash });
    console.log(`  ${NAMES[i]} contributed 2 XLM  tx ${hash}`);
  }
  const audit = await auditRound(plan, r.round, pot.publicKey());
  audits.push(audit);
  console.log(`  keeper audit: collected ${audit.collectedXlm} XLM, full=${audit.full}`);
  if (!audit.full) throw new Error('pot not full — keeper refuses payout');
  const payout = await releasePayout(pot, plan, r.round);
  console.log(`  payout claimable balance ${payout.balanceId}  tx ${payout.hash}`);
  const claimHash = await claimPayout(kps[r.round - 1], payout.balanceId);
  console.log(`  ${NAMES[r.round - 1]} claimed  tx ${claimHash}`);
  result.rounds.push({ round: r.round, recipient: NAMES[r.round - 1], contributions, audit, payout, claimHash });
}

result.reputation = reputation(audits).map((r, i) => ({ name: NAMES[i], ...r }));
result.finalBalances = {};
for (let i = 0; i < kps.length; i++) result.finalBalances[NAMES[i]] = await balanceXlm(kps[i].publicKey());
result.finalBalances.pot = await balanceXlm(pot.publicKey());
mkdirSync(new URL('../public', import.meta.url), { recursive: true });
writeFileSync(new URL('../demo-result.json', import.meta.url), JSON.stringify(result, null, 2));
writeFileSync(new URL('../public/demo-result.json', import.meta.url), JSON.stringify(result, null, 2));
// Wallet secrets stay OUT of the repo: written to a gitignored local file.
writeFileSync(new URL('../wallet-new.json', import.meta.url), JSON.stringify({
  network: 'stellar-testnet',
  members: NAMES.map((n, i) => ({ name: n, publicKey: kps[i].publicKey(), secret: kps[i].secret() })),
  pot: { publicKey: pot.publicKey(), secret: pot.secret() },
}, null, 2), { mode: 0o600 });
console.log('\nDone. demo-result.json written; final balances:', result.finalBalances);
