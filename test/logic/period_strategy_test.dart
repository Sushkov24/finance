import 'package:flutter_test/flutter_test.dart';

import 'package:finance_tracker/logic/analytics_calculator.dart';
import 'package:finance_tracker/logic/period_strategy.dart';
import 'package:finance_tracker/models/models.dart';

FinanceTransaction _tx({
  required double amount,
  required DateTime date,
  int categoryId = 1,
  String type = 'EXPENSE',
  String categoryName = 'Продукти',
}) => FinanceTransaction(
  accountId: 1,
  categoryId: categoryId,
  amount: amount,
  accountAmount: amount,
  date: date,
  categoryName: categoryName,
  categoryType: type,
);

void main() {
  group('DayPeriodStrategy', () {
    const strategy = DayPeriodStrategy();

    test('range covers the whole day of the anchor', () {
      final range = strategy.rangeFor(DateTime(2025, 3, 5, 14, 30));

      expect(range.start, DateTime(2025, 3, 5));
      expect(range.end, DateTime(2025, 3, 6));
    });

    test('shift moves by whole days', () {
      expect(strategy.shift(DateTime(2025, 3, 5), 1), DateTime(2025, 3, 6));
      expect(strategy.shift(DateTime(2025, 3, 1), -1), DateTime(2025, 2, 28));
    });

    test('has 24 hourly labels and buckets by hour', () {
      final range = strategy.rangeFor(DateTime(2025, 3, 5));

      expect(strategy.labels(range), hasLength(24));
      expect(strategy.bucketIndex(DateTime(2025, 3, 5, 14)), 14);
    });
  });

  group('WeekPeriodStrategy', () {
    const strategy = WeekPeriodStrategy();

    test('week starts on Monday', () {
      // 2025-03-05 is a Wednesday, so the week starts on 2025-03-03.
      final range = strategy.rangeFor(DateTime(2025, 3, 5));

      expect(range.start, DateTime(2025, 3, 3));
      expect(range.end, DateTime(2025, 3, 10));
    });

    test('Sunday belongs to the week that started on the previous Monday', () {
      // 2025-03-09 is a Sunday.
      final range = strategy.rangeFor(DateTime(2025, 3, 9));

      expect(range.start, DateTime(2025, 3, 3));
    });

    test('shift moves by whole weeks', () {
      expect(strategy.shift(DateTime(2025, 3, 5), 1), DateTime(2025, 3, 12));
      expect(strategy.shift(DateTime(2025, 3, 5), -2), DateTime(2025, 2, 19));
    });

    test('has 7 labels starting with Monday and buckets by weekday', () {
      final range = strategy.rangeFor(DateTime(2025, 3, 5));

      expect(strategy.labels(range), hasLength(7));
      expect(strategy.labels(range).first, 'Пн');
      expect(strategy.bucketIndex(DateTime(2025, 3, 5)), 2); // Wednesday
    });
  });

  group('MonthPeriodStrategy', () {
    const strategy = MonthPeriodStrategy();

    test('range is the whole calendar month', () {
      final range = strategy.rangeFor(DateTime(2025, 2, 15));

      expect(range.start, DateTime(2025, 2, 1));
      expect(range.end, DateTime(2025, 3, 1));
    });

    test('number of labels matches the month length', () {
      expect(
        strategy.labels(strategy.rangeFor(DateTime(2025, 2, 15))),
        hasLength(28),
      );
      expect(
        strategy.labels(strategy.rangeFor(DateTime(2024, 2, 10))),
        hasLength(29),
      );
      expect(
        strategy.labels(strategy.rangeFor(DateTime(2025, 1, 10))),
        hasLength(31),
      );
    });

    test('shift moves to the first day of the previous month', () {
      // Same behaviour as before the refactoring: the anchor day is not kept.
      expect(strategy.shift(DateTime(2025, 2, 15), -1), DateTime(2025, 1, 1));
    });

    test('buckets by day of month', () {
      expect(strategy.bucketIndex(DateTime(2025, 2, 15)), 14);
    });
  });

  group('YearPeriodStrategy', () {
    const strategy = YearPeriodStrategy();

    test('range is the whole calendar year', () {
      final range = strategy.rangeFor(DateTime(2025, 7, 4));

      expect(range.start, DateTime(2025));
      expect(range.end, DateTime(2026));
    });

    test('shift moves by whole years', () {
      expect(strategy.shift(DateTime(2025, 7, 4), 1), DateTime(2026));
    });

    test('has 12 Ukrainian month labels and buckets by month', () {
      final range = strategy.rangeFor(DateTime(2025, 7, 4));

      expect(strategy.labels(range), hasLength(12));
      expect(strategy.labels(range).first, 'Січ');
      expect(strategy.bucketIndex(DateTime(2025, 7, 4)), 6);
    });
  });

  group('AnalyticsCalculator.compute', () {
    test('sums only transactions inside the period and buckets them', () {
      final result = AnalyticsCalculator.compute(
        transactions: [
          _tx(amount: 100, date: DateTime(2025, 2, 3)),
          _tx(
            amount: 500,
            date: DateTime(2025, 2, 20),
            type: 'INCOME',
            categoryId: 2,
            categoryName: 'Зарплата',
          ),
          _tx(amount: 50, date: DateTime(2025, 3, 1)), // outside February
        ],
        period: Period.month,
        anchor: DateTime(2025, 2, 15),
      );

      expect(result.expense, 100);
      expect(result.income, 500);
      expect(result.timeline, hasLength(28));
      expect(result.timeline[2].expense, 100);
      expect(result.timeline[19].income, 500);
      expect(result.categories.single.share, 1.0);
    });
  });
}
