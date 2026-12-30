// hosting/deploy's www guards, run on their own against a fake `aws`: only the functions are
// taken from the script, so nothing here can reach a real deploy.
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const deploy = readFileSync(new URL('../deploy', import.meta.url), 'utf8');
const fn = (name) => deploy.match(new RegExp(`^${name}\\(\\) \\{[\\s\\S]*?^\\}`, 'm'))[0];
const dir = mkdtempSync(join(tmpdir(), 'marble3-guards-'));
writeFileSync(
  join(dir, 'aws'),
  `#!/bin/bash
case "$*" in
  *describe-stack-resources*) case "$MODE" in
    err) echo "An error occurred (Throttling)" >&2; exit 254 ;;
    none) echo "Stack with id marble3-prod-dns does not exist" >&2; exit 254 ;;
    old) printf 'ZoneA5DE4B68\\tWww4AF92A2E\\n' ;;
    *) printf 'ZoneA5DE4B68\\tWwwA1EFC0D36\\tWwwAAAA4BB8D3AB\\n' ;;
  esac ;;
  *describe-stack-resource\\ *) case "$MODE" in err|none) exit 254 ;; esac; echo Z067670719SQ7BHCHXGDJ ;;
  *list-resource-record-sets*) case "$MODE" in r53err) exit 254 ;; old) echo www.marble3.dev. ;; *) echo ;; esac ;;
  *) echo "unexpected: aws $*" >&2; exit 99 ;;
esac
`,
);
chmodSync(join(dir, 'aws'), 0o755);
// The way the dns and infra commands call them: a failure must read as neither yes nor no.
const harness = `set -euo pipefail
${fn('die')}
${fn('dns_resources')}
${fn('www_unmigrated')}
${fn('www_is_cname')}
echo "unmigrated=$(www_unmigrated && echo yes || echo no) cname=$(www_is_cname && echo yes || echo no)"
`;
const run = (MODE) => execFileSync('bash', ['-c', harness], { env: { PATH: `${dir}:/usr/bin:/bin`, MODE }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

describe('hosting/deploy www guards', () => {
  it.each([
    ['before migrate-www', 'old', 'unmigrated=yes cname=yes'],
    ['after it', 'new', 'unmigrated=no cname=no'],
    ['no zone stack yet (a first deploy)', 'none', 'unmigrated=no cname='],
    // Fail closed: an unreadable stack or zone is neither, and the commands then refuse.
    ['CloudFormation errors', 'err', 'unmigrated= cname='],
    ['Route 53 errors', 'r53err', 'unmigrated=no cname='],
  ])('%s', (_name, mode, want) => expect(run(mode)).toBe(want));

  it('the commands go on only on an explicit no', () => {
    expect(deploy).toContain('[ "$cname" = no ] || die');
    expect(deploy).toContain('[ "$unmigrated" = no ] || die');
  });
});
