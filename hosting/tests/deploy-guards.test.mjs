// hosting/deploy's www guards, run on their own against a fake `node`: only the guard function is
// taken from the script, so nothing here can reach AWS or a deploy.
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const deploy = readFileSync(new URL('../deploy', import.meta.url), 'utf8');
const fn = (name) => deploy.match(new RegExp(`^${name}\\(\\) \\{[\\s\\S]*?^\\}`, 'm'))[0];
// The lines of a command's case branch, up to its `;;`.
const branch = (name) => deploy.match(new RegExp(`^  ${name}\\)\\n[\\s\\S]*?^    ;;`, 'm'))[0];

const dir = mkdtempSync(join(tmpdir(), 'marble3-guards-'));
// migrate-www.mjs --state as the fake answers it: a state, or a failure.
writeFileSync(join(dir, 'node'), '#!/bin/bash\n[ "$2" = --state ] || exit 99\n[ "$MODE" = fail ] && { echo "migrate-www: boom" >&2; exit 1; }\necho "$MODE"\n');
chmodSync(join(dir, 'node'), 0o755);

/** Runs a command's guard lines (no deploy: `cdk_` and the rest are not defined) with www at `mode`. */
function guard(command, mode) {
  const lines = branch(command).split('\n').filter((l) => /www_state|\$state|^\s*(if|fi)\b|^\s*\[ "\$stage"/.test(l) || /die "www is at/.test(l));
  const script = `set -euo pipefail\nhosting=/x\nstage=website\n${fn('die')}\n${fn('www_state')}\n${lines.join('\n')}\necho PASS\n`;
  try {
    return execFileSync('bash', ['-c', script], { env: { PATH: `${dir}:/usr/bin:/bin`, MODE: mode }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return 'REFUSED';
  }
}

describe('hosting/deploy www guards', () => {
  it.each([
    ['done', 'PASS', 'PASS'],
    ['no-stack', 'PASS', 'REFUSED'],
    ['retain', 'REFUSED', 'REFUSED'],
    ['swap', 'REFUSED', 'REFUSED'],
    ['adopt', 'REFUSED', 'REFUSED'],
    // Between adopt and cleanup the stack holds its records, but the migration's set still answers.
    ['cleanup', 'REFUSED', 'REFUSED'],
    // Fail closed: a state migrate-www does not know, or an AWS error, is a refusal.
    ['fail', 'REFUSED', 'REFUSED'],
  ])('www at %s: dns %s, infra website %s', (mode, dns, infra) => {
    expect(guard('dns', mode)).toBe(dns);
    expect(guard('infra', mode)).toBe(infra);
  });
});
