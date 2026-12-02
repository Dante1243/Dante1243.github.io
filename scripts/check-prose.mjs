// Flags filler, staged and promotional phrasing in blog posts. Run: npm run check-prose
// A hit is a prompt to re-read the sentence, not proof it is wrong. Code blocks and front matter are skipped.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'content', 'blog');
const RULES = [
  ['dash', /[—–]| -- /],
  ['contrast staging', /\bnot (just|only|merely|simply)\b|\bisn'?t (just|only|about)\b|\brather than\b|\bit'?s not\b.*\bit'?s\b|\binstead of you\b/i],
  ['staged run-up', /\bhere'?s (the thing|what|why|how)\b|\bthe (hard|worst|best|tricky|real|fun|interesting) (part|question|problem|answer|fix|win)\b|\bthe honest\b|\bto be (clear|fair|honest)\b|\bi'?d rather\b|\bup front\b|\bon paper\b|\bin practice\b|\bturns out\b|\bthe thing is\b|\blet's\b|\bthis is where\b|\bthat'?s where\b|\bgets interesting\b/i],
  ['quip or closer', /\bthat'?s (it|the trap|the point|the catch|all)\b|\bone problem\b|\bsave you\b|\breach(es|ed)? for\b|\bnobody (warns|tells|looks)\b|\bright up until\b|\bsooner or later\b|\bsend (them|this)\b|\bif you know someone\b|\bworth (it|remembering|a|reading|running|learning)\b|\bthe kind of\b|\bthan (you'?d think|it sounds|people expect)\b|\bmiserable\b|\bpain(ful)?\b|\bnightmare\b|\bchore\b|\bsurpris/i],
  ['intensifier', /\b(actually|really|simply|just|exactly|truly|quite|very|basically|essentially|literally|honestly|of course|obviously|clearly|perfectly|completely|totally|incredibly|extremely)\b/i],
  ['drama adverb', /\b(quietly|silently|suddenly|instantly|magically|happily|sadly)\b/i],
  ['stock vocabulary', /\b(delve|tapestry|testament|pivotal|crucial|robust|seamless\w*|leverag\w+|showcas\w+|underscor\w+|landscape|realm|journey|game[- ]changer|deep dive|unlock (the|your)|supercharg\w+|effortless\w*|streamlin\w+|empower\w+|elevat\w+|vibrant|intricate|meticulous\w*|comprehensive|moreover|furthermore|additionally|ultimately|overall)\b/i],
  ['avoiding is/has', /\b(serves as|stands as|functions as|boasts|plays a (key|vital|major) role)\b/i],
  ['question heading', /^#{2,4} .*\?\s*$/],
  ['title-case or clickbait heading', /^#{2,4} (The .* (Trap|Nobody|Secret)|Closing|Conclusion|Final thoughts|Wrapping up)\b/i],
  ['sentence starts with And/But/So', /(^|[.!?] )(And|But|So),? [a-z]/],
  ['performed candour', /\b(i'?ll be honest|full disclosure|i have to admit|believe me|trust me|you guessed it|spoiler)\b/i],
];

let total = 0;
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort()) {
  const lines = fs.readFileSync(path.join(dir, f), 'utf8').split(/\r?\n/);
  let inCode = false, front = 0;
  const hits = [];
  lines.forEach((line, i) => {
    if (line.trim() === '---' && front < 2) { front++; return; }
    if (front < 2) return;
    if (line.startsWith('```')) { inCode = !inCode; return; }
    if (inCode) return;
    const text = line.replace(/`[^`]*`/g, '``').replace(/\]\([^)]*\)/g, ']()');
    for (const [name, re] of RULES) {
      const m = text.match(re);
      if (m) hits.push(`  ${i + 1}: [${name}] "${m[0].trim()}"  ${text.trim().slice(0, 110)}`);
    }
  });
  if (hits.length) { console.log(`${f}  (${hits.length})`); hits.forEach((h) => console.log(h)); total += hits.length; }
}
console.log(total ? `\n${total} lines to re-read.` : 'No flagged phrasing.');
process.exit(total ? 1 : 0);
