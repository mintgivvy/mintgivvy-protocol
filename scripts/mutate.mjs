// Break a built copy on purpose; every break must be caught by a gate.
// Anchors are read from the register and the output at run time, never assumed.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, build, readRegister } from './build.mjs';
import { branchGates, branches } from './gates.mjs';

const current = readRegister();
const { absent, stated } = branches(current);
const flipped = current.ca.state === 'stated' ? absent : stated;

const edit = (dir, file, fn) => {
  const p = path.join(dir, file);
  const before = fs.readFileSync(p, 'utf8');
  const after = fn(before);
  if (after === before) throw new Error(`anchor missed in ${file}`);
  fs.writeFileSync(p, after);
};
const append = (file, text) => (dir) => fs.appendFileSync(path.join(dir, file), text);

const mutations = [
  ['delete logo', (d) => fs.rmSync(path.join(d, 'assets', 'givvy-logo.png'))],
  ['absolute logo path', (d) => edit(d, 'index.html', (s) => s.replaceAll('src="assets/', 'src="/assets/'))],
  ['unlink favicon', (d) => edit(d, 'index.html', (s) => s.replace('href="favicon.svg"', 'href="x.svg"'))],
  ['swap contract slot to the other branch', (d) => edit(d, 'index.html', (s) => s.replace(/data-ca="\w+"/, `data-ca="${current.ca.state === 'stated' ? 'absent' : 'stated'}"`))],
  ['register disagrees with page', null],
  ['break a social icon', (d) => edit(d, 'index.html', (s) => s.replace(/data-social="x"/, 'data-social="y"'))],
  ['stray address', append('app.js', `\n// ${'7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU'}\n`)],
  ['stray 0x address', append('app.js', `\n// 0x${'ab12'.repeat(10)}\n`)],
  ['loose colour literal', append('styles.css', '\n.z{color:#123456}\n')],
  ['ch unit', append('styles.css', '\n.z{width:12ch}\n')],
  ['visible date', (d) => edit(d, 'index.html', (s) => s.replace('</main>', '<p>as of 2031</p></main>'))],
  ['drop reduced-motion', (d) => edit(d, 'styles.css', (s) => s.replace('animation:none!important;', ''))],
  ['orphan keyframe', append('styles.css', '\n@keyframes zz{to{opacity:0}}\n')],
  ['drop own pulse', (d) => edit(d, 'styles.css', (s) => s.replace('animation:ownPulse', 'animation:none'))],
];

let caught = 0;
for (const [name, apply] of mutations) {
  const dir = await build({ register: current, out: '.tmp/mutant' });
  if (apply) apply(dir);
  const results = await branchGates(dir, apply ? current : flipped, 'mutant');
  const hit = results.some((r) => !r.ok);
  caught += hit;
  console.log(`${hit ? 'CAUGHT' : 'MISSED'}  ${name}`);
}
fs.rmSync(path.join(ROOT, '.tmp', 'mutant'), { recursive: true, force: true });
console.log(`\nmutations: ${caught}/${mutations.length} caught`);
process.exitCode = caught === mutations.length ? 0 : 1;
