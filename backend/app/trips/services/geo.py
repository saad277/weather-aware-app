"""Small geometry helpers. Points are (lat, lng) tuples in degrees."""

import math
from bisect import bisect_left

EARTH_RADIUS_MI = 3958.8


def haversine_miles(a, b):
    lat1, lng1 = map(math.radians, a)
    lat2, lng2 = map(math.radians, b)
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lng2 - lng1) / 2) ** 2
    return 2 * EARTH_RADIUS_MI * math.asin(math.sqrt(h))


def cumulative_miles(geometry):
    """Running distance in miles at each vertex of a polyline."""
    cum = [0.0]
    for prev, cur in zip(geometry, geometry[1:]):
        cum.append(cum[-1] + haversine_miles(prev, cur))
    return cum


def value_at_mile(cum, values, mile):
    """Linearly interpolate a per-vertex value (e.g. elapsed seconds) at a distance."""
    if mile <= 0:
        return values[0]
    i = bisect_left(cum, mile)
    if i >= len(cum):
        return values[-1]
    span = cum[i] - cum[i - 1] or 1.0
    return values[i - 1] + (values[i] - values[i - 1]) * (mile - cum[i - 1]) / span


def point_at_mile(geometry, cum, mile):
    """Interpolated (lat, lng) at a distance along a polyline."""
    if mile <= 0:
        return geometry[0]
    i = bisect_left(cum, mile)
    if i >= len(cum):
        return geometry[-1]
    span = cum[i] - cum[i - 1] or 1.0
    t = (mile - cum[i - 1]) / span
    (lat1, lng1), (lat2, lng2) = geometry[i - 1], geometry[i]
    return (round(lat1 + (lat2 - lat1) * t, 5), round(lng1 + (lng2 - lng1) * t, 5))


def bounding_box(points, pad_deg=0.0):
    lats = [p[0] for p in points]
    lngs = [p[1] for p in points]
    return {
        'south': min(lats) - pad_deg,
        'north': max(lats) + pad_deg,
        'west': min(lngs) - pad_deg,
        'east': max(lngs) + pad_deg,
    }


def simplify(points, tolerance_deg):
    """Ramer–Douglas–Peucker simplification (planar, in degrees)."""
    if len(points) < 3:
        return list(points)
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    tolerance_sq = tolerance_deg**2
    while stack:
        first, last = stack.pop()
        (ay, ax), (by, bx) = points[first], points[last]
        dx, dy = bx - ax, by - ay
        length_sq = dx * dx + dy * dy
        worst, worst_index = -1.0, None
        for i in range(first + 1, last):
            py, px = points[i]
            if length_sq == 0:
                dist_sq = (px - ax) ** 2 + (py - ay) ** 2
            else:
                t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / length_sq))
                dist_sq = (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2
            if dist_sq > worst:
                worst, worst_index = dist_sq, i
        if worst_index is not None and worst > tolerance_sq:
            keep[worst_index] = True
            stack += [(first, worst_index), (worst_index, last)]
    return [p for p, k in zip(points, keep) if k]
