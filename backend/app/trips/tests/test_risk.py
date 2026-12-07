from django.test import SimpleTestCase

from trips.services import risk
from trips.services.risk import HIGH, LOW, MODERATE, NO_TRAVEL, SEVERE, Weather


class ThresholdTests(SimpleTestCase):
    def test_wind_bands(self):
        cases = [(24, LOW), (25, MODERATE), (34, MODERATE), (35, HIGH), (44, HIGH), (45, SEVERE), (54, SEVERE), (55, NO_TRAVEL)]
        for mph, level in cases:
            with self.subTest(mph=mph):
                self.assertEqual(risk.classify_wind(mph), level)

    def test_rain_bands_edges_go_to_higher_level(self):
        cases = [(0.09, LOW), (0.10, MODERATE), (0.25, HIGH), (0.50, SEVERE), (1.00, SEVERE), (1.01, NO_TRAVEL)]
        for value, level in cases:
            with self.subTest(rain=value):
                self.assertEqual(risk.classify_rain(value), level)

    def test_snow_bands(self):
        cases = [(0.4, LOW), (0.5, MODERATE), (1.0, HIGH), (2.0, SEVERE), (3.0, SEVERE), (3.1, NO_TRAVEL)]
        for value, level in cases:
            with self.subTest(snow=value):
                self.assertEqual(risk.classify_snow(value), level)


class LoadRuleTests(SimpleTestCase):
    def test_55_mph_is_no_travel_for_any_load(self):
        self.assertEqual(risk.classify_wind_for_load(55, 0), NO_TRAVEL)

    def test_45_to_54_mph_over_30k_is_no_travel(self):
        self.assertEqual(risk.classify_wind_for_load(45, 30_001), NO_TRAVEL)
        self.assertEqual(risk.classify_wind_for_load(45, 30_000), SEVERE)

    def test_35_to_44_mph_over_40k_is_severe(self):
        self.assertEqual(risk.classify_wind_for_load(40, 40_001), SEVERE)
        self.assertEqual(risk.classify_wind_for_load(40, 40_000), HIGH)

    def test_checkpoint_takes_worst_condition(self):
        weather = Weather(wind_mph=10, rain_in_hr=0.3, snow_in_hr=0)
        self.assertEqual(risk.classify(weather, 10_000), HIGH)


class RankingTests(SimpleTestCase):
    @staticmethod
    def route(name, duration, **miles):
        summary = {'noTravelMiles': 0, 'severeMiles': 0, 'highMiles': 0, 'avgRisk': 0.0, **miles}
        return {'name': name, 'durationMinutes': duration, 'summary': summary}

    def test_priority_order(self):
        routes = [
            self.route('fast-but-severe', 100, severeMiles=10),
            self.route('more-high', 300, highMiles=50),
            self.route('riskier-average', 200, highMiles=20, avgRisk=1.5),
            self.route('best', 400, highMiles=20, avgRisk=0.5),
        ]
        ranked = [r['name'] for r in sorted(routes, key=risk.ranking_key)]
        self.assertEqual(ranked, ['best', 'riskier-average', 'more-high', 'fast-but-severe'])

    def test_no_travel_ranks_below_severe(self):
        routes = [self.route('no-travel', 100, noTravelMiles=5), self.route('severe', 100, severeMiles=100)]
        self.assertEqual(min(routes, key=risk.ranking_key)['name'], 'severe')

    def test_travel_time_breaks_ties(self):
        routes = [self.route('slow', 300), self.route('fast', 200)]
        best, runner_up = sorted(routes, key=risk.ranking_key)
        self.assertEqual(best['name'], 'fast')
        self.assertIn('100 min faster', risk.explain(best, runner_up))

    def test_summary_is_mile_weighted(self):
        checkpoints = [{'risk': LOW, 'segmentMiles': 30}, {'risk': SEVERE, 'segmentMiles': 10}]
        summary = risk.summarize(checkpoints)
        self.assertEqual(summary['severeMiles'], 10)
        self.assertEqual(summary['avgRisk'], 0.75)
        self.assertEqual(summary['maxRisk'], SEVERE)
