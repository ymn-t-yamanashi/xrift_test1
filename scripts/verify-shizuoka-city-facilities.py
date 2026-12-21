#!/usr/bin/env python3
"""静岡市施設照合の座標投影を外部データなしで検証する。"""

import math
import runpy
import unittest
from pathlib import Path

audit = runpy.run_path(str(Path(__file__).with_name("audit-shizuoka-city-facilities.py")))


def project_world(x, z, points):
    lat = audit["LAT"] - z / 111320
    lon = audit["LON"] + x / audit["LON_SCALE"]
    return audit["project"](lat, lon, points)


class FacilityProjectionTest(unittest.TestCase):
    def test_segment_and_start_clipping(self):
        points = [(2200, 0, 0, 0), (2300, 100, 0, 0), (2400, 100, 0, 100)]
        distance, station = project_world(50, 0, points)
        self.assertAlmostEqual(station, audit["START"])
        self.assertAlmostEqual(distance, audit["START"] - 2250, places=5)
        distance, station = project_world(110, 50, points)
        self.assertAlmostEqual(distance, 10, places=5)
        self.assertAlmostEqual(station, 2350, places=5)

    def test_yume_terrace_reference(self):
        distance, station = audit["project"](34.97551553, 138.4659869, audit["read_course"]())
        self.assertTrue(math.isclose(distance, 61.4, abs_tol=0.2))
        self.assertTrue(math.isclose(station, 6702.4, abs_tol=0.2))


if __name__ == "__main__":
    unittest.main()
