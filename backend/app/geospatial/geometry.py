"""Geospatial validation, GeoJSON normalization, and geodesic area calculation."""

from dataclasses import dataclass
from typing import Any

from pyproj import Geod
from shapely.geometry import MultiPolygon, Polygon, mapping, shape
from shapely.ops import unary_union
from shapely.validation import explain_validity, make_valid

WGS84_GEOD = Geod(ellps="WGS84")


class GeometryValidationError(ValueError):
    """Raised when uploaded or drawn GeoJSON cannot form a valid polygon."""


@dataclass(frozen=True)
class NormalizedGeometry:
    multipolygon: MultiPolygon
    geojson: dict[str, Any]
    wkt: str
    centroid_wkt: str
    centroid_lon: float
    centroid_lat: float
    bbox: list[float]
    area_hectares: float


def _extract_polygon_geometries(payload: dict[str, Any]) -> list[Any]:
    if not isinstance(payload, dict) or "type" not in payload:
        raise GeometryValidationError("Invalid GeoJSON object: missing 'type' field.")

    gtype = payload["type"]
    if gtype == "FeatureCollection":
        features = payload.get("features")
        if not isinstance(features, list) or not features:
            raise GeometryValidationError("FeatureCollection must contain at least one feature.")
        geoms: list[Any] = []
        for feat in features:
            if not isinstance(feat, dict) or "geometry" not in feat or feat["geometry"] is None:
                continue
            geoms.extend(_extract_polygon_geometries(feat["geometry"]))
        if not geoms:
            raise GeometryValidationError("FeatureCollection contains no polygon geometries.")
        return geoms

    if gtype == "Feature":
        geom_obj = payload.get("geometry")
        if not isinstance(geom_obj, dict):
            raise GeometryValidationError("GeoJSON Feature is missing a valid geometry.")
        return _extract_polygon_geometries(geom_obj)

    if gtype in ("Polygon", "MultiPolygon"):
        try:
            geom = shape(payload)
        except Exception as exc:
            raise GeometryValidationError(f"Unable to parse {gtype} geometry: {exc}") from exc
        if geom.is_empty:
            raise GeometryValidationError("Polygon geometry cannot be empty.")
        return [geom]

    raise GeometryValidationError(
        f"Unsupported geometry type '{gtype}'. Expected Polygon, MultiPolygon, Feature, or FeatureCollection."
    )


def _validate_lon_lat_bounds(geom: Any) -> None:
    minx, miny, maxx, maxy = geom.bounds
    if minx < -180.0 or maxx > 180.0 or miny < -90.0 or maxy > 90.0:
        raise GeometryValidationError(
            "Coordinates out of WGS84 EPSG:4326 bounds (longitude -180..180, latitude -90..90)."
        )


def calculate_geodesic_area_hectares(geom: Polygon | MultiPolygon) -> float:
    """Compute exact ellipsoidal surface area on WGS84 in hectares (1 ha = 10,000 m²)."""
    area_sq_meters, _ = WGS84_GEOD.geometry_area_perimeter(geom)
    return round(abs(area_sq_meters) / 10_000.0, 4)


def normalize_geojson_polygon(payload: dict[str, Any]) -> NormalizedGeometry:
    """Validate, repair minor ring issues if possible, and normalize GeoJSON to MultiPolygon SRID 4326."""
    geoms = _extract_polygon_geometries(payload)
    merged = unary_union(geoms)

    if not merged.is_valid:
        repaired = make_valid(merged)
        if not repaired.is_valid or repaired.is_empty:
            raise GeometryValidationError(f"Invalid polygon geometry: {explain_validity(merged)}")
        merged = repaired

    # Extract only polygon parts if make_valid produced a GeometryCollection
    polygons: list[Polygon] = []
    if isinstance(merged, Polygon):
        polygons = [merged]
    elif isinstance(merged, MultiPolygon):
        polygons = list(merged.geoms)
    elif hasattr(merged, "geoms"):
        for part in merged.geoms:
            if isinstance(part, Polygon):
                polygons.append(part)
            elif isinstance(part, MultiPolygon):
                polygons.extend(list(part.geoms))

    if not polygons:
        raise GeometryValidationError("Geometry does not contain any valid polygon area.")

    multipolygon = MultiPolygon(polygons)
    _validate_lon_lat_bounds(multipolygon)

    area_ha = calculate_geodesic_area_hectares(multipolygon)
    if area_ha <= 0.0:
        raise GeometryValidationError("Polygon area must be greater than 0 hectares.")

    centroid = multipolygon.centroid
    minx, miny, maxx, maxy = [round(v, 6) for v in multipolygon.bounds]

    return NormalizedGeometry(
        multipolygon=multipolygon,
        geojson=mapping(multipolygon),
        wkt=multipolygon.wkt,
        centroid_wkt=centroid.wkt,
        centroid_lon=round(centroid.x, 6),
        centroid_lat=round(centroid.y, 6),
        bbox=[minx, miny, maxx, maxy],
        area_hectares=area_ha,
    )
