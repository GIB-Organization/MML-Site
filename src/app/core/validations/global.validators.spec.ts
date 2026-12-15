import { FormControl } from '@angular/forms';
import { VALIDATORS } from './global.validators';

// VULN-033: the password minimum is 8 (the backend minimum is raised from 6 to 8)
describe('VALIDATORS.password', () => {
  const ok = (v: string) => VALIDATORS['password'](new FormControl(v)) === null;

  it('rejects 6 and 7 character passwords', () => {
    expect(ok('Ab1!xy')).toBeFalse();
    expect(ok('Ab1!xyz')).toBeFalse();
  });

  it('accepts 8 characters with upper, lower, digit and symbol', () => {
    expect(ok('Ab1!xyzw')).toBeTrue();
  });
});
