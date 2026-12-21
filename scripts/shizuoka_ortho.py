"""静岡県 VIRTUAL SHIZUOKA の公開オルソ画像を路線駅程から参照する。"""
import bisect
from functools import lru_cache
import io
import math
from pathlib import Path
import re
import urllib.request
import zipfile

from PIL import Image
import mapbox_vector_tile
from pyproj import Transformer
from shapely.geometry import Point, shape

ROOT = Path(__file__).resolve().parents[1]
INDEX = "https://gic-shizuoka.s3.ap-northeast-1.amazonaws.com/2025/Vectortile/mw/LP/merge/ortho/15/{x}/{y}.pbf"


class OrthoSampler:
    def __init__(self, cache, fetch=False):
        self.cache = Path(cache)
        self.cache.mkdir(parents=True, exist_ok=True)
        self.fetch = fetch
        source = (ROOT / "nihondaira-world/src/route.ts").read_text().split(
            "export const ROAD_CENTERLINE_POINTS:")[1].split("] as const")[0]
        self.route = [tuple(map(float, m)) for m in re.findall(
            r"distanceMeters: ([\d.]+), x: ([\d.-]+), y: ([\d.-]+), z: ([\d.-]+)", source)]
        self.stations = [p[0] for p in self.route]
        self.transform = Transformer.from_crs(4326, 6676, always_xy=True)
        self.scale = 111320 * math.cos(math.radians(34.9812895))

    def cached(self, name, url):
        path = self.cache / name
        if not path.exists():
            if not self.fetch:
                raise FileNotFoundError(f"{path} がありません。取得には --fetch を指定してください")
            with urllib.request.urlopen(url, timeout=90) as response:
                path.write_bytes(response.read())
        return path

    def point(self, station):
        i = min(len(self.route) - 2, max(0, bisect.bisect_right(self.stations, station) - 1))
        a, b = self.route[i], self.route[i + 1]
        t = (station - a[0]) / (b[0] - a[0])
        return a[1] + (b[1] - a[1]) * t, a[3] + (b[3] - a[3]) * t

    @lru_cache(maxsize=None)
    def index(self, x, y):
        path = self.cached(f"index-{x}-{y}.pbf", INDEX.format(x=x, y=y))
        layer = mapbox_vector_tile.decode(path.read_bytes(), default_options={"y_coord_down": True})["Ortho"]
        return [(shape(f["geometry"]), f["properties"]) for f in layer["features"]]

    @lru_cache(maxsize=4)
    def image(self, mesh, url):
        path = self.cached(f"{mesh}.zip", url)
        with zipfile.ZipFile(path) as archive:
            a, d, b, e, c, f = map(float, archive.read(next(n for n in archive.namelist() if n.endswith(".tfw"))).split())
            if (a, d, b, e) != (0.2, 0, 0, -0.2):
                raise ValueError("オルソ画像の座標変換が想定と異なります")
            raster = Image.open(io.BytesIO(archive.read(next(n for n in archive.namelist() if n.endswith(".tif")))))
            raster.load()
            return raster, c, f

    def sample(self, station, offset):
        x, z = self.point(station)
        ax, az = self.point(station - 0.5)
        bx, bz = self.point(station + 0.5)
        length = math.hypot(bx - ax, bz - az)
        x -= offset * (bz - az) / length
        z += offset * (bx - ax) / length
        return self.sample_xy(x, z)

    def sample_xy(self, x, z):
        """モデル座標の地点でオルソ画像の画素を読む。"""
        lon, lat = 138.4385976 + x / self.scale, 34.9812895 - z / 111320
        wx = (lon + 180) / 360 * 2**15
        wy = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2**15
        tx, ty = math.floor(wx), math.floor(wy)
        query = Point((wx - tx) * 4096, (wy - ty) * 4096)
        east, north = self.transform.transform(lon, lat)
        nearby = sorted(((polygon.distance(query), props) for polygon, props in self.index(tx, ty)), key=lambda p: p[0])
        for distance, props in nearby:
            if distance > 10:
                break
            raster, left, top = self.image(props["MESH_NO"], props["URL"])
            col, row = round((east - left) / 0.2), round((top - north) / 0.2)
            if 0 <= col < raster.width and 0 <= row < raster.height:
                return raster.getpixel((col, row))[:3]
        raise ValueError(f"画像の範囲外です {station:.2f}m / {offset:.2f}m")
