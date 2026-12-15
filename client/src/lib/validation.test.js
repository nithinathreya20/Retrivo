import { describe, expect, it } from 'vitest';
import { passwordProblem, safeNextPath, validateLogin, validateRegister } from './validation.js';

describe('client validation mirrors the server rules', () => {
  it.each([
    ['', 'Password is required'],
    ['short1', 'Password must be at least 8 characters'],
    ['onlyletters', 'Password must contain a number'],
    ['12345678', 'Password must contain a letter'],
    [`a1${'x'.repeat(71)}`, 'Password is too long'],
    ['correct-horse-1', null],
  ])('passwordProblem(%j) -> %j', (password, expected) => {
    expect(passwordProblem(password)).toBe(expected);
  });

  it('validateLogin requires both fields', () => {
    expect(validateLogin({ email: ' ', password: '' })).toEqual({
      email: 'Email is required',
      password: 'Password is required',
    });
  });

  it('validateRegister says an empty name is required', () => {
    expect(
      validateRegister({
        name: '  ',
        email: 'a@b.edu',
        password: 'abcdefg1',
        confirmPassword: 'abcdefg1',
      }),
    ).toEqual({ name: 'Full name is required' });
  });

  it('validateRegister checks name, email format and matching passwords', () => {
    expect(
      validateRegister({ name: 'A', email: 'nope', password: 'abcdefg1', confirmPassword: 'x' }),
    ).toEqual({
      name: 'Name must be at least 2 characters',
      email: 'Enter a valid email address',
      confirmPassword: 'Passwords do not match',
    });
  });
});

describe('safeNextPath', () => {
  it.each([
    ['/admin', '/admin'],
    ['/browse?q=keys', '/browse?q=keys'],
    [null, '/browse'],
    ['https://evil.example', '/browse'],
    ['//evil.example', '/browse'],
    ['/\\evil.example', '/browse'],
    ['javascript:alert(1)', '/browse'],
  ])('%j -> %j', (value, expected) => {
    expect(safeNextPath(value)).toBe(expected);
  });
});
