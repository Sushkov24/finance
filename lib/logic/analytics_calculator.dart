import 'package:finance_tracker/logic/period_strategy.dart';
import 'package:finance_tracker/models/models.dart';

export 'package:finance_tracker/logic/period_strategy.dart' show PeriodRange;

enum Period { day, week, month, year }

class CategoryShare {
  const CategoryShare({
    required this.name,
    required this.color,
    required this.amount,
    required this.share,
  });

  final String name;
  final String color;
  final double amount;

  /// Fraction of total expenses, 0..1.
  final double share;
}

class TimelinePoint {
  const TimelinePoint(this.label, this.income, this.expense);

  final String label;
  final double income;
  final double expense;
}

class AnalyticsResult {
  const AnalyticsResult({
    required this.income,
    required this.expense,
    required this.categories,
    required this.timeline,
  });

  final double income;
  final double expense;
  final List<CategoryShare> categories;
  final List<TimelinePoint> timeline;
}

/// Pure calculations for analytics charts (no I/O, easy to test).
/// Period-specific rules are delegated to [PeriodStrategy] implementations.
abstract final class AnalyticsCalculator {
  static PeriodStrategy _strategyFor(Period period) => switch (period) {
    Period.day => const DayPeriodStrategy(),
    Period.week => const WeekPeriodStrategy(),
    Period.month => const MonthPeriodStrategy(),
    Period.year => const YearPeriodStrategy(),
  };

  static PeriodRange rangeFor(Period period, DateTime anchor) =>
      _strategyFor(period).rangeFor(anchor);

  static DateTime shift(Period period, DateTime anchor, int steps) =>
      _strategyFor(period).shift(anchor, steps);

  static List<String> labels(Period period, PeriodRange range) =>
      _strategyFor(period).labels(range);

  static AnalyticsResult compute({
    required List<FinanceTransaction> transactions,
    required Period period,
    required DateTime anchor,
  }) {
    final strategy = _strategyFor(period);
    final range = strategy.rangeFor(anchor);
    final labelList = strategy.labels(range);
    final count = labelList.length;
    final incomeBuckets = List<double>.filled(count, 0);
    final expenseBuckets = List<double>.filled(count, 0);
    final categoryTotals = <int, double>{};
    final categoryRef = <int, FinanceTransaction>{};
    var income = 0.0;
    var expense = 0.0;

    for (final t in transactions) {
      if (!range.contains(t.date)) continue;
      final index = strategy.bucketIndex(t.date);
      if (t.isIncome) {
        income += t.amount;
        incomeBuckets[index] += t.amount;
      } else {
        expense += t.amount;
        expenseBuckets[index] += t.amount;
        categoryTotals[t.categoryId] =
            (categoryTotals[t.categoryId] ?? 0) + t.amount;
        categoryRef.putIfAbsent(t.categoryId, () => t);
      }
    }

    final categories = [
      for (final entry in categoryTotals.entries)
        CategoryShare(
          name: categoryRef[entry.key]!.categoryName,
          color: categoryRef[entry.key]!.categoryColor,
          amount: entry.value,
          share: expense == 0 ? 0 : entry.value / expense,
        ),
    ]..sort((a, b) => b.amount.compareTo(a.amount));

    return AnalyticsResult(
      income: income,
      expense: expense,
      categories: categories,
      timeline: [
        for (var i = 0; i < count; i++)
          TimelinePoint(labelList[i], incomeBuckets[i], expenseBuckets[i]),
      ],
    );
  }
}
