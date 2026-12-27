import { describe, expect, it } from 'vitest';
import { inviteLink, isLocalOnly, stillHushed, usernameFrom } from '../src/lib/guide';

describe('first-start guide', () => {
  it('proposes a valid username', () => {
    expect(usernameFrom('Léa B.')).toBe('lea.b');
    expect(usernameFrom('  Jean-Zoé  ')).toBe('jean.zoe');
    expect(usernameFrom('***')).toBe('');
    expect(usernameFrom('a'.repeat(31) + ' b')).toBe('a'.repeat(31));
  });
  it('keeps the token out of the request, and spots links limited to this computer', () => {
    const url = new URL(inviteLink('http://192.168.1.10:3080', 'abc'));
    expect([url.pathname, url.hash]).toEqual(['/invite', '#abc']);
    expect(isLocalOnly('http://localhost:3080/x')).toBe(true);
    expect(isLocalOnly('http://192.168.1.10:3080')).toBe(false);
  });
  it('a solved problem is announced again if it comes back', () => {
    expect(stillHushed(['a', 'b'], ['b', 'c'])).toEqual(['b']);
    expect(stillHushed(['b'], [])).toEqual([]);
  });
});
