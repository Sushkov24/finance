import 'package:flutter_test/flutter_test.dart';

import 'package:finance_tracker/logic/finance_view_model.dart';
import 'package:finance_tracker/models/models.dart';
import 'package:finance_tracker/services/exchange_rate_service.dart';
import 'package:finance_tracker/services/finance_repository.dart';

/// In-memory [FinanceRepository] for tests: no SQLite, no file system.
class FakeFinanceRepository implements FinanceRepository {
  final List<Account> accounts = [];
  final List<FinanceCategory> categories = [];
  final List<FinanceTransaction> transactions = [];
  final List<Budget> budgets = [];

  @override
  Future<List<Account>> getAccounts() async => List.of(accounts);

  @override
  Future<int> insertAccount(Account account) async {
    accounts.add(account);
    return accounts.length;
  }

  @override
  Future<List<FinanceCategory>> getCategories() async => List.of(categories);

  @override
  Future<int> insertCategory(FinanceCategory category) async {
    categories.add(category);
    return categories.length;
  }

  @override
  Future<void> updateCategory(FinanceCategory category) async {
    final index = categories.indexWhere((c) => c.id == category.id);
    if (index != -1) categories[index] = category;
  }

  @override
  Future<List<FinanceTransaction>> getTransactions() async =>
      List.of(transactions);

  @override
  Future<void> saveTransaction(FinanceTransaction transaction) async {
    transactions.add(transaction);
  }

  @override
  Future<void> deleteTransaction(int id) async {
    transactions.removeWhere((t) => t.id == id);
  }

  @override
  Future<List<Budget>> getBudgets() async => List.of(budgets);

  @override
  Future<void> upsertBudget(Budget budget) async {
    budgets.removeWhere((b) => b.id == budget.id);
    budgets.add(budget);
  }

  @override
  Future<void> deleteBudget(int id) async {
    budgets.removeWhere((b) => b.id == id);
  }
}

FinanceTransaction _expense({
  required int id,
  required double amount,
  required DateTime date,
}) => FinanceTransaction(
  id: id,
  accountId: 1,
  categoryId: 1,
  amount: amount,
  accountAmount: amount,
  date: date,
  categoryName: 'Продукти',
  categoryType: 'EXPENSE',
);

void main() {
  late FakeFinanceRepository repository;
  late FinanceViewModel viewModel;

  setUp(() {
    repository = FakeFinanceRepository()
      ..accounts.add(const Account(id: 1, name: 'Картка', balance: 1000))
      ..categories.add(
        const FinanceCategory(id: 1, name: 'Продукти', type: 'EXPENSE'),
      )
      ..budgets.add(
        const Budget(
          id: 1,
          categoryId: 1,
          limitAmount: 1000,
          month: 3,
          year: 2025,
          categoryName: 'Продукти',
        ),
      );
    viewModel = FinanceViewModel(repository);
  });

  test('load copies data from the repository', () async {
    await viewModel.load();

    expect(viewModel.accounts, hasLength(1));
    expect(viewModel.categories, hasLength(1));
    expect(viewModel.budgets, hasLength(1));
  });

  test('totalBalance converts account balances to the base currency', () async {
    repository.accounts.add(
      const Account(id: 2, name: 'Валютна', balance: 100, currency: 'USD'),
    );
    await viewModel.load();
    viewModel.setRates(const ExchangeRates(toUah: {'USD': 40}));

    // 1000 UAH + 100 USD * 40 = 5000 UAH
    expect(viewModel.totalBalance, 5000);
  });

  test(
    'saveTransaction returns a warning when the 80% threshold is crossed',
    () async {
      repository.transactions.add(
        _expense(id: 1, amount: 700, date: DateTime(2025, 3, 2)),
      );
      await viewModel.load();

      final message = await viewModel.saveTransaction(
        _expense(id: 2, amount: 150, date: DateTime(2025, 3, 10)),
      );

      expect(message, 'Ліміт «Продукти» досягнуто на 80%');
      expect(viewModel.transactions, hasLength(2));
    },
  );

  test('saveTransaction returns null when no threshold is crossed', () async {
    await viewModel.load();

    final message = await viewModel.saveTransaction(
      _expense(id: 1, amount: 100, date: DateTime(2025, 3, 10)),
    );

    expect(message, isNull);
  });

  test('deleteTransaction removes the transaction and reloads state', () async {
    repository.transactions.add(
      _expense(id: 1, amount: 100, date: DateTime(2025, 3, 2)),
    );
    await viewModel.load();

    await viewModel.deleteTransaction(1);

    expect(repository.transactions, isEmpty);
    expect(viewModel.transactions, isEmpty);
  });
}
