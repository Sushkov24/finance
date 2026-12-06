const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openDatabase } = require('../../src/db/database');
const { createRepositories } = require('../../src/repositories/repositories');
const { createFinanceService } = require('../../src/services/finance-service');

// Інтеграційні тести: сервісний шар + репозиторії + SQLite (БД у пам'яті).
function setup() {
  const db = openDatabase(':memory:');
  const repos = createRepositories(db);
  const service = createFinanceService({ db, repos });
  const userId = repos.users.insert.run('ivan@example.com', 'hash', 'USER').lastInsertRowid;
  const account = service.createAccount(userId, { name: 'Картка', currency: 'UAH', balance: 1000 });
  return { db, repos, service, userId, account };
}

test('IT-001 Додавання витрати зберігається в БД і читається за ідентифікатором', () => {
  const { db, service, userId, account } = setup();
  const txId = service.createTransaction(userId, {
    accountId: account.id,
    categoryId: 1,
    amount: 300,
    currency: 'UAH',
    accountAmount: 300,
    date: '2025-05-10',
    note: 'Продукти',
  }).id;

  const tx = service.getTransaction(userId, txId);
  assert.deepEqual(
    { accountId: tx.accountId, categoryId: tx.categoryId, amount: tx.amount, note: tx.note },
    { accountId: account.id, categoryId: 1, amount: 300, note: 'Продукти' },
  );
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM transactions WHERE id = ?').get(txId).n, 1);
  db.close();
});

test('IT-002 Видалення транзакції повертає баланс рахунку у БД', () => {
  const { db, service, userId, account } = setup();
  const txId = service.createTransaction(userId, {
    accountId: account.id,
    categoryId: 1,
    amount: 300,
    currency: 'UAH',
    accountAmount: 300,
    date: '2025-05-10',
  }).id;

  const balanceOf = () =>
    db.prepare('SELECT balance FROM accounts WHERE id = ?').get(account.id).balance;
  assert.equal(balanceOf(), 700);

  service.deleteTransaction(userId, txId);
  assert.equal(balanceOf(), 1000);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM transactions').get().n, 0);
  db.close();
});

test('IT-003 Обмеження БД: тип категорії, унікальність бюджету, зовнішній ключ', () => {
  const { db, repos, service, userId } = setup();

  assert.throws(
    () => db.prepare("INSERT INTO categories (name, type) VALUES ('X', 'OTHER')").run(),
    /CHECK constraint failed/,
  );

  service.createBudget(userId, { categoryId: 1, limitAmount: 500, month: 5, year: 2025 });
  assert.throws(
    () => repos.budgets.insert.run(userId, 1, 700, 5, 2025),
    { code: 'SQLITE_CONSTRAINT_UNIQUE' },
  );

  assert.throws(
    () =>
      db
        .prepare(
          'INSERT INTO transactions (account_id, category_id, amount, account_amount, date) VALUES (9999, 1, 10, 10, ?)',
        )
        .run('2025-05-10'),
    /FOREIGN KEY constraint failed/,
  );
  db.close();
});
