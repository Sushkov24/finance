const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  CURRENCIES,
  check,
  parseId,
  id,
  text,
  number,
  integer,
  oneOf,
  email,
  password,
  date,
  color,
  optional,
} = require('../../src/validation/validators');
const { HttpError } = require('../../src/errors/http-error');

// Unit-тести: окремі правила валідації без БД і HTTP.

test('text: обрізає пробіли і перевіряє довжину', () => {
  assert.equal(text({ max: 10 }).parse('  Іван  '), 'Іван');
  assert.throws(() => text().parse('   '));
  assert.throws(() => text({ max: 3 }).parse('abcd'));
  assert.throws(() => text().parse(42));
});

test('number: значення має бути більшим за gt і мати не більше двох знаків після коми', () => {
  assert.equal(number({ gt: 0 }).parse(0.01), 0.01);
  assert.throws(() => number({ gt: 0 }).parse(0), /має бути більше 0/);
  assert.equal(number({}).parse(10.25), 10.25);
  assert.throws(() => number({}).parse(10.005), /не більше 2 знаків/);
  assert.throws(() => number({}).parse('100'), /має бути числом/);
});

test('integer: приймає лише цілі числа в заданих межах', () => {
  assert.equal(integer({ min: 1, max: 12 }).parse(5), 5);
  assert.throws(() => integer({ min: 1, max: 12 }).parse(1.5), /має бути цілим числом/);
  assert.throws(() => integer({ min: 1, max: 12 }).parse(13), /не більше 12/);
});

test('email: нормалізує адресу до нижнього регістру і відхиляє некоректні', () => {
  assert.equal(email().parse(' Student@Gmail.com '), 'student@gmail.com');
  assert.throws(() => email().parse('student.gmail.com'));
  assert.throws(() => email().parse('a b@c.d'));
});

test('password: мінімум 8 символів, щонайменше одна літера і одна цифра', () => {
  assert.equal(password().parse('Student123'), 'Student123');
  assert.throws(() => password().parse('Stud1'));
  assert.throws(() => password().parse('Password'));
  assert.throws(() => password().parse('12345678'));
});

test('date: приймає лише існуючі дати у форматі YYYY-MM-DD; з notFuture відхиляє майбутні', () => {
  assert.equal(date().parse('2025-02-28'), '2025-02-28');
  assert.throws(() => date().parse('2025-02-30'));
  assert.throws(() => date().parse('30.02.2025'));
  assert.equal(date({ notFuture: true }).parse('2025-01-01'), '2025-01-01');
  assert.throws(() => date({ notFuture: true }).parse('2099-01-01'), /майбутньому/);
});

test('color та oneOf: формат #RRGGBB і перелік допустимих значень', () => {
  assert.equal(color().parse('#abcdef'), '#ABCDEF');
  assert.throws(() => color().parse('#abc'));
  assert.equal(oneOf(CURRENCIES).parse('USD'), 'USD');
  assert.throws(() => oneOf(CURRENCIES).parse('GBP'), /має бути одним із/);
});

test('id і parseId: лише додатні цілі ідентифікатори', () => {
  assert.equal(id().parse('12'), 12);
  assert.throws(() => id().parse('0'));
  assert.throws(() => id().parse('abc'));
  assert.equal(parseId('7'), 7);
  assert.throws(() => parseId('-1'), (err) => err instanceof HttpError && err.status === 400);
});

test('check: збирає помилки по всіх полях і повертає 400', () => {
  const schema = { email: email(), password: password() };
  assert.throws(
    () => check({ email: 'bad' }, schema),
    (err) => {
      assert.ok(err instanceof HttpError);
      assert.equal(err.status, 400);
      assert.deepEqual(err.details.map((d) => d.field), ['email', 'password']);
      return true;
    },
  );
});

test('check: необов’язкові поля без значення отримують значення за замовчуванням', () => {
  const data = check(
    { name: 'Картка' },
    {
      name: text({ max: 100 }),
      currency: optional(oneOf(CURRENCIES), 'UAH'),
      note: optional(text({ max: 500 }), null),
    },
  );
  assert.deepEqual(data, { name: 'Картка', currency: 'UAH', note: null });
});
