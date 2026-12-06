/// Half-open date interval `[start, end)` used by analytics.
class PeriodRange {
  const PeriodRange(this.start, this.end);

  final DateTime start;

  /// Exclusive upper bound.
  final DateTime end;

  bool contains(DateTime value) =>
      !value.isBefore(start) && value.isBefore(end);
}

/// Strategy: period-specific rules for analytics (range, navigation, chart labels, buckets).
/// Each analytics period (day, week, month, year) provides its own implementation.
abstract interface class PeriodStrategy {
  PeriodRange rangeFor(DateTime anchor);

  /// Moves [anchor] by [steps] periods (negative values move back).
  DateTime shift(DateTime anchor, int steps);

  List<String> labels(PeriodRange range);

  /// Index of the chart bucket (position in [labels]) that [date] falls into.
  int bucketIndex(DateTime date);
}

class DayPeriodStrategy implements PeriodStrategy {
  const DayPeriodStrategy();

  @override
  PeriodRange rangeFor(DateTime anchor) => PeriodRange(
    DateTime(anchor.year, anchor.month, anchor.day),
    DateTime(anchor.year, anchor.month, anchor.day + 1),
  );

  @override
  DateTime shift(DateTime anchor, int steps) =>
      DateTime(anchor.year, anchor.month, anchor.day + steps);

  @override
  List<String> labels(PeriodRange range) => [for (var h = 0; h < 24; h++) '$h'];

  @override
  int bucketIndex(DateTime date) => date.hour;
}

class WeekPeriodStrategy implements PeriodStrategy {
  const WeekPeriodStrategy();

  @override
  PeriodRange rangeFor(DateTime anchor) {
    final start = DateTime(
      anchor.year,
      anchor.month,
      anchor.day - (anchor.weekday - 1),
    );
    return PeriodRange(start, DateTime(start.year, start.month, start.day + 7));
  }

  @override
  DateTime shift(DateTime anchor, int steps) =>
      DateTime(anchor.year, anchor.month, anchor.day + 7 * steps);

  @override
  List<String> labels(PeriodRange range) => const [
    'Пн',
    'Вт',
    'Ср',
    'Чт',
    'Пт',
    'Сб',
    'Нд',
  ];

  @override
  int bucketIndex(DateTime date) => date.weekday - 1;
}

class MonthPeriodStrategy implements PeriodStrategy {
  const MonthPeriodStrategy();

  @override
  PeriodRange rangeFor(DateTime anchor) => PeriodRange(
    DateTime(anchor.year, anchor.month),
    DateTime(anchor.year, anchor.month + 1),
  );

  @override
  DateTime shift(DateTime anchor, int steps) =>
      DateTime(anchor.year, anchor.month + steps);

  @override
  List<String> labels(PeriodRange range) => [
    for (var d = 1; d <= _daysIn(range.start); d++) '$d',
  ];

  @override
  int bucketIndex(DateTime date) => date.day - 1;

  static int _daysIn(DateTime month) =>
      DateTime(month.year, month.month + 1, 0).day;
}

class YearPeriodStrategy implements PeriodStrategy {
  const YearPeriodStrategy();

  static const _monthsUk = [
    'Січ',
    'Лют',
    'Бер',
    'Кві',
    'Тра',
    'Чер',
    'Лип',
    'Сер',
    'Вер',
    'Жов',
    'Лис',
    'Гру',
  ];

  @override
  PeriodRange rangeFor(DateTime anchor) =>
      PeriodRange(DateTime(anchor.year), DateTime(anchor.year + 1));

  @override
  DateTime shift(DateTime anchor, int steps) => DateTime(anchor.year + steps);

  @override
  List<String> labels(PeriodRange range) => _monthsUk;

  @override
  int bucketIndex(DateTime date) => date.month - 1;
}
