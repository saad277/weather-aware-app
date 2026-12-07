"""Weather risk classification and route ranking, as defined in the brief.

Band edges belong to the higher level (e.g. 0.25 in/hr rain is High).
No Travel is treated as worse than Severe when ranking routes.
"""

from dataclasses import dataclass

LOW, MODERATE, HIGH, SEVERE, NO_TRAVEL = range(5)
LEVEL_KEYS = ('low', 'moderate', 'high', 'severe', 'noTravel')

# Lower bound of Moderate, High, Severe; then the No Travel boundary.
WIND_BANDS_MPH = (25, 35, 45)
WIND_NO_TRAVEL_MPH = 55  # inclusive
RAIN_BANDS_IN_HR = (0.10, 0.25, 0.50)
RAIN_NO_TRAVEL_IN_HR = 1.00  # exclusive (> 1.00)
SNOW_BANDS_IN_HR = (0.5, 1.0, 2.0)
SNOW_NO_TRAVEL_IN_HR = 3.0  # exclusive (> 3.0)


@dataclass(frozen=True)
class Weather:
    wind_mph: float
    rain_in_hr: float
    snow_in_hr: float


def _band(value, bands, no_travel, no_travel_inclusive):
    if value >= no_travel if no_travel_inclusive else value > no_travel:
        return NO_TRAVEL
    moderate, high, severe = bands
    if value >= severe:
        return SEVERE
    if value >= high:
        return HIGH
    if value >= moderate:
        return MODERATE
    return LOW


def classify_wind(mph):
    return _band(mph, WIND_BANDS_MPH, WIND_NO_TRAVEL_MPH, True)


def classify_rain(in_hr):
    return _band(in_hr, RAIN_BANDS_IN_HR, RAIN_NO_TRAVEL_IN_HR, False)


def classify_snow(in_hr):
    return _band(in_hr, SNOW_BANDS_IN_HR, SNOW_NO_TRAVEL_IN_HR, False)


def classify_wind_for_load(mph, load_lb):
    """Wind risk after applying the load-weight rules."""
    if mph >= 55:
        return NO_TRAVEL
    if mph >= 45 and load_lb > 30_000:
        return NO_TRAVEL
    if 35 <= mph < 45 and load_lb > 40_000:
        return SEVERE
    return classify_wind(mph)


def factor_levels(weather: Weather, load_lb):
    return {
        'wind': classify_wind_for_load(weather.wind_mph, load_lb),
        'rain': classify_rain(weather.rain_in_hr),
        'snow': classify_snow(weather.snow_in_hr),
    }


def classify(weather: Weather, load_lb):
    """Checkpoint risk is the worst of wind (with load rules), rain and snow."""
    return max(factor_levels(weather, load_lb).values())


def _interpolate(value, stops):
    """Map a value onto 0–4 by linear interpolation between band edges."""
    if value >= stops[-1]:
        return 4.0
    for i in range(1, len(stops)):
        if value < stops[i]:
            return i - 1 + (value - stops[i - 1]) / (stops[i] - stops[i - 1])
    return 4.0


def severity_score(weather: Weather, load_lb):
    """Continuous 0–4 severity for heatmap shading; never below the discrete level."""
    levels = factor_levels(weather, load_lb)
    wind = max(_interpolate(weather.wind_mph, (0, *WIND_BANDS_MPH, WIND_NO_TRAVEL_MPH)), levels['wind'])
    rain = max(_interpolate(weather.rain_in_hr, (0, *RAIN_BANDS_IN_HR, RAIN_NO_TRAVEL_IN_HR)), levels['rain'])
    snow = max(_interpolate(weather.snow_in_hr, (0, *SNOW_BANDS_IN_HR, SNOW_NO_TRAVEL_IN_HR)), levels['snow'])
    return min(4.0, max(wind, rain, snow))


def summarize(checkpoints):
    """Miles at each risk level, mile-weighted average risk and worst level."""
    miles = dict.fromkeys(LEVEL_KEYS, 0.0)
    weighted = total = 0.0
    for cp in checkpoints:
        miles[LEVEL_KEYS[cp['risk']]] += cp['segmentMiles']
        weighted += cp['risk'] * cp['segmentMiles']
        total += cp['segmentMiles']
    return {
        **{f'{key}Miles': round(value, 1) for key, value in miles.items()},
        'avgRisk': round(weighted / total, 2) if total else 0.0,
        'maxRisk': max((cp['risk'] for cp in checkpoints), default=LOW),
    }


def ranking_key(route):
    """Fewest No Travel, Severe, High miles; then lowest average risk; then fastest."""
    s = route['summary']
    return (s['noTravelMiles'], s['severeMiles'], s['highMiles'], s['avgRisk'], route['durationMinutes'])


def explain(best, runner_up):
    """Names the first ranking criterion that separates the winner from the runner-up."""
    if runner_up is None:
        return f"{best['name']} is the only option."
    s, r, other = best['summary'], runner_up['summary'], runner_up['name']

    def vs(a, b, unit=' mi'):
        return f'{a}{unit} vs {b}{unit} on {other}'

    if s['noTravelMiles'] != r['noTravelMiles']:
        if s['noTravelMiles'] == 0:
            return f"{best['name']} avoids all No Travel conditions ({r['noTravelMiles']} mi on {other})."
        return f"{best['name']} has the fewest No Travel miles: {vs(s['noTravelMiles'], r['noTravelMiles'])}."
    if s['severeMiles'] != r['severeMiles']:
        return f"{best['name']} has the fewest Severe miles: {vs(s['severeMiles'], r['severeMiles'])}."
    if s['highMiles'] != r['highMiles']:
        return f"{best['name']} has the fewest High miles: {vs(s['highMiles'], r['highMiles'])}."
    if s['avgRisk'] != r['avgRisk']:
        best_avg, other_avg = f"{s['avgRisk']:.2f}", f"{r['avgRisk']:.2f}"
        return f"{best['name']} has the lowest average risk: {vs(best_avg, other_avg, '')}."
    minutes = round(runner_up['durationMinutes'] - best['durationMinutes'])
    return f"{best['name']} ties on weather risk and is {minutes} min faster than {other}."
