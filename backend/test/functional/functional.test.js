const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../../src/app');
const { openDatabase } = require('../../src/db/database');

// Функціональні тест-кейси (TC-XXX): перевірка через HTTP-API на окремій БД у пам'яті.
let server;
let db;
let base;
const state = {};

before(async () => {
  db = openDatabase(':memory:');
  const app = createApp({
    db,
    config: { sessionTtlDays: 7, corsOrigins: [] },
    log: () => {},
  });
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;
});

after(() => {
  server.close();
  db.close();
});

async function call(method, path, { body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(base + path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

// ----- Позитивні тест-кейси -----

test('TC-001 Реєстрація з коректними даними: 201 і створений користувач', async () => {
  const res = await call('POST', '/auth/register', {
    body: { email: 'student@gmail.com', password: 'Student123' },
  });
  assert.equal(res.status, 201);
  assert.equal(res.body.user.email, 'student@gmail.com');
});

test('TC-002 Авторизація з правильними даними: 200 і токен', async () => {
  const res = await call('POST', '/auth/login', {
    body: { email: 'student@gmail.com', password: 'Student123' },
  });
  assert.equal(res.status, 200);
  assert.ok(res.body.token);
  state.token = res.body.token;
});

test('TC-003 Додавання витрати зменшує баланс рахунку', async () => {
  const account = await call('POST', '/accounts', {
    token: state.token,
    body: { name: 'Картка', currency: 'UAH', balance: 2000 },
  });
  assert.equal(account.status, 201);
  state.accountId = account.body.id;

  const tx = await call('POST', '/transactions', {
    token: state.token,
    body: {
      accountId: state.accountId,
      categoryId: 1,
      amount: 200,
      accountAmount: 200,
      date: '2025-05-10',
      note: 'Сільпо',
    },
  });
  assert.equal(tx.status, 201);
  state.txFood = tx.body.id;

  const updated = await call('GET', `/accounts/${state.accountId}`, { token: state.token });
  assert.equal(updated.body.balance, 1800);
});

test('TC-004 Пошук транзакцій за категорією та періодом', async () => {
  const tx = await call('POST', '/transactions', {
    token: state.token,
    body: {
      accountId: state.accountId,
      categoryId: 2,
      amount: 50,
      accountAmount: 50,
      date: '2025-06-01',
      note: 'Метро',
    },
  });
  assert.equal(tx.status, 201);
  state.txTransport = tx.body.id;

  const byCategory = await call('GET', '/transactions?categoryId=1', { token: state.token });
  assert.equal(byCategory.status, 200);
  assert.deepEqual(byCategory.body.map((t) => t.id), [state.txFood]);

  const byPeriod = await call('GET', '/transactions?from=2025-06-01&to=2025-06-30', {
    token: state.token,
  });
  assert.deepEqual(byPeriod.body.map((t) => t.id), [state.txTransport]);
});

test('TC-005 Звіт бюджету: витрати враховано, рівень WARNING при 80–99%', async () => {
  const budget = await call('POST', '/budgets', {
    token: state.token,
    body: { categoryId: 1, limitAmount: 1200, month: 5, year: 2025 },
  });
  assert.equal(budget.status, 201);

  const tx = await call('POST', '/transactions', {
    token: state.token,
    body: {
      accountId: state.accountId,
      categoryId: 1,
      amount: 850,
      accountAmount: 850,
      date: '2025-05-12',
    },
  });
  assert.equal(tx.status, 201);

  const report = await call('GET', '/budgets/status?month=5&year=2025', { token: state.token });
  assert.equal(report.status, 200);
  const [row] = report.body;
  assert.equal(row.spent, 1050);
  assert.equal(row.remaining, 150);
  assert.equal(row.level, 'WARNING');
});

test('TC-006 Редагування примітки транзакції', async () => {
  const res = await call('PATCH', `/transactions/${state.txFood}`, {
    token: state.token,
    body: { note: 'Сільпо, молоко' },
  });
  assert.equal(res.status, 200);
  assert.equal(res.body.note, 'Сільпо, молоко');
});

test('TC-007 Видалення транзакції повертає баланс рахунку', async () => {
  const prev = await call('GET', `/accounts/${state.accountId}`, { token: state.token });

  const del = await call('DELETE', `/transactions/${state.txTransport}`, { token: state.token });
  assert.equal(del.status, 204);

  const updated = await call('GET', `/accounts/${state.accountId}`, { token: state.token });
  assert.equal(updated.body.balance, prev.body.balance + 50);

  const gone = await call('GET', `/transactions/${state.txTransport}`, { token: state.token });
  assert.equal(gone.status, 404);
});

test('TC-008 Видалення рахунку разом з його транзакціями', async () => {
  const extra = await call('POST', '/accounts', {
    token: state.token,
    body: { name: 'Тимчасовий', balance: 100 },
  });
  const tx = await call('POST', '/transactions', {
    token: state.token,
    body: {
      accountId: extra.body.id,
      categoryId: 3,
      amount: 10,
      accountAmount: 10,
      date: '2025-07-01',
    },
  });
  assert.equal(tx.status, 201);

  const del = await call('DELETE', `/accounts/${extra.body.id}`, { token: state.token });
  assert.equal(del.status, 204);

  const gone = await call('GET', `/transactions/${tx.body.id}`, { token: state.token });
  assert.equal(gone.status, 404);
});

// ----- Негативні тест-кейси -----

test('TC-009 Авторизація з неправильним паролем: 401', async () => {
  const res = await call('POST', '/auth/login', {
    body: { email: 'student@gmail.com', password: 'Wrong12345' },
  });
  assert.equal(res.status, 401);
});

test('TC-010 Реєстрація з порожніми полями: 400 із переліком полів', async () => {
  const res = await call('POST', '/auth/register', { body: { email: '', password: '' } });
  assert.equal(res.status, 400);
  assert.deepEqual(res.body.details.map((d) => d.field).sort(), ['email', 'password']);
});

test('TC-011 Повторна реєстрація тієї самої пошти: 409', async () => {
  const res = await call('POST', '/auth/register', {
    body: { email: 'student@gmail.com', password: 'Student123' },
  });
  assert.equal(res.status, 409);
});

test('TC-012 Доступ до чужого рахунку: 404, список порожній', async () => {
  await call('POST', '/auth/register', {
    body: { email: 'other@example.com', password: 'Other12345' },
  });
  const login = await call('POST', '/auth/login', {
    body: { email: 'other@example.com', password: 'Other12345' },
  });
  const token = login.body.token;

  const foreign = await call('GET', `/accounts/${state.accountId}`, { token });
  assert.equal(foreign.status, 404);

  const list = await call('GET', '/accounts', { token });
  assert.deepEqual(list.body, []);
});

test('TC-013 Транзакція з неіснуючим рахунком: 404', async () => {
  const res = await call('POST', '/transactions', {
    token: state.token,
    body: {
      accountId: 9999,
      categoryId: 1,
      amount: 10,
      accountAmount: 10,
      date: '2025-05-10',
    },
  });
  assert.equal(res.status, 404);
});

test('TC-014 Бюджет для категорії доходу: 400', async () => {
  const res = await call('POST', '/budgets', {
    token: state.token,
    body: { categoryId: 5, limitAmount: 1000, month: 6, year: 2025 },
  });
  assert.equal(res.status, 400);
});

test('TC-015 Транзакція з неіснуючою датою (2025-02-30): 400', async () => {
  const res = await call('POST', '/transactions', {
    token: state.token,
    body: {
      accountId: state.accountId,
      categoryId: 1,
      amount: 10,
      accountAmount: 10,
      date: '2025-02-30',
    },
  });
  assert.equal(res.status, 400);
  assert.equal(res.body.details[0].field, 'date');
});

test('TC-016 Запит до захищеного маршруту без токена: 401', async () => {
  const res = await call('GET', '/accounts');
  assert.equal(res.status, 401);
});

// ----- Тест-кейс, що фіксує дефект -----

test(
  'TC-017 Примітку транзакції можна очистити (note=null)',
  async () => {
    const res = await call('PATCH', `/transactions/${state.txFood}`, {
      token: state.token,
      body: { note: '' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.note, null);
  },
);

test('TC-019 Витрата більша за залишок рахунку: 400, баланс не змінюється', async () => {
  const account = await call('POST', '/accounts', {
    token: state.token,
    body: { name: 'Готівка', balance: 50 },
  });
  const res = await call('POST', '/transactions', {
    token: state.token,
    body: {
      accountId: account.body.id,
      categoryId: 1,
      amount: 100,
      accountAmount: 100,
      date: '2025-05-10',
    },
  });
  assert.equal(res.status, 400);
  assert.equal(res.body.details[0].field, 'accountAmount');

  const after = await call('GET', `/accounts/${account.body.id}`, { token: state.token });
  assert.equal(after.body.balance, 50);
});

test('TC-020 Період з from пізніше to: 400', async () => {
  const res = await call('GET', '/transactions?from=2025-12-01&to=2025-01-01', {
    token: state.token,
  });
  assert.equal(res.status, 400);
  assert.equal(res.body.details[0].field, 'to');
});

test('TC-021 Транзакція з майбутньою датою: 400', async () => {
  const res = await call('POST', '/transactions', {
    token: state.token,
    body: {
      accountId: state.accountId,
      categoryId: 1,
      amount: 10,
      accountAmount: 10,
      date: '2099-01-01',
    },
  });
  assert.equal(res.status, 400);
  assert.equal(res.body.details[0].field, 'date');
});

test('TC-018 Вихід із системи відкликає токен', async () => {
  const out = await call('POST', '/auth/logout', { token: state.token });
  assert.equal(out.status, 204);

  const res = await call('GET', '/accounts', { token: state.token });
  assert.equal(res.status, 401);
});
