import area from "@turf/area";
import type { GeoJSONPolygon } from "@/types/api";

const INDONESIA_FALLBACK_CENTERS: Array<{ keys: string[]; lat: number; lon: number; label: string }> = [
  { keys: ["bandung"], lat: -6.9175, lon: 107.6191, label: "Bandung, Jawa Barat" },
  { keys: ["jawa barat", "west java", "bogor", "garut", "sukabumi", "tasikmalaya", "ciamis"], lat: -6.9147, lon: 107.6098, label: "Jawa Barat" },
  { keys: ["jakarta", "dki jakarta"], lat: -6.2088, lon: 106.8456, label: "Jakarta" },
  { keys: ["semarang", "jawa tengah", "central java", "temanggung", "wonosobo"], lat: -7.1510, lon: 110.1403, label: "Jawa Tengah" },
  { keys: ["yogyakarta", "diy", "sleman", "kulon progo"], lat: -7.7956, lon: 110.3695, label: "Yogyakarta" },
  { keys: ["banyuwangi"], lat: -8.2192, lon: 114.3691, label: "Banyuwangi, Jawa Timur" },
  { keys: ["malang"], lat: -7.9666, lon: 112.6326, label: "Malang, Jawa Timur" },
  { keys: ["jember"], lat: -8.1845, lon: 113.6681, label: "Jember, Jawa Timur" },
  { keys: ["bondowoso"], lat: -7.9135, lon: 113.8214, label: "Bondowoso, Jawa Timur" },
  { keys: ["surabaya", "jawa timur", "east java"], lat: -7.5361, lon: 112.2384, label: "Jawa Timur" },
  { keys: ["lampung selatan", "lampung"], lat: -5.4292, lon: 105.2610, label: "Lampung" },
  { keys: ["aceh tengah", "gayo", "takengon", "bener meriah", "aceh"], lat: 4.6285, lon: 96.8473, label: "Aceh Tengah (Gayo)" },
  { keys: ["medan", "sumatera utara", "north sumatra", "karo", "simalungun", "mandailing"], lat: 2.1154, lon: 99.5451, label: "Sumatera Utara" },
  { keys: ["indragiri hilir", "tembilahan", "riau", "pekanbaru"], lat: -0.3204, lon: 103.1628, label: "Indragiri Hilir, Riau" },
  { keys: ["padang", "sumatera barat", "west sumatra", "solok"], lat: -0.9471, lon: 100.4172, label: "Sumatera Barat" },
  { keys: ["palembang", "pagar alam", "sumatera selatan", "south sumatra", "muara enim"], lat: -3.3194, lon: 103.9144, label: "Sumatera Selatan" },
  { keys: ["bengkulu", "kepahiang", "rejang lebong"], lat: -3.6600, lon: 102.5700, label: "Bengkulu" },
  { keys: ["jambi", "kerinci"], lat: -1.6101, lon: 103.6131, label: "Jambi" },
  { keys: ["pontianak", "kalimantan barat", "west kalimantan"], lat: -0.0263, lon: 109.3425, label: "Kalimantan Barat" },
  { keys: ["samarinda", "balikpapan", "kalimantan timur", "east kalimantan"], lat: 0.5387, lon: 116.4194, label: "Kalimantan Timur" },
  { keys: ["banjarmasin", "kalimantan selatan"], lat: -3.0926, lon: 115.2838, label: "Kalimantan Selatan" },
  { keys: ["minahasa utara", "manado", "bitung", "sulawesi utara", "north sulawesi"], lat: 1.5095, lon: 124.9985, label: "Minahasa Utara, Sulawesi Utara" },
  { keys: ["tana toraja", "toraja utara", "toraja", "makassar", "sulawesi selatan"], lat: -3.0580, lon: 119.8520, label: "Tana Toraja, Sulawesi Selatan" },
  { keys: ["palu", "sulawesi tengah", "banggai"], lat: -0.8917, lon: 119.8707, label: "Sulawesi Tengah" },
  { keys: ["kendari", "sulawesi tenggara"], lat: -3.9985, lon: 122.5130, label: "Sulawesi Tenggara" },
  { keys: ["gorontalo"], lat: 0.5435, lon: 123.0568, label: "Gorontalo" },
  { keys: ["bali", "kintamani", "bangli", "tabanan"], lat: -8.2800, lon: 115.3200, label: "Bali" },
  { keys: ["lombok", "ntb", "nusa tenggara barat"], lat: -8.6500, lon: 116.3200, label: "Nusa Tenggara Barat" },
  { keys: ["flores", "bajawa", "manggarai", "ntt", "nusa tenggara timur"], lat: -8.6574, lon: 121.0794, label: "Nusa Tenggara Timur" },
  { keys: ["halmahera", "ternate", "maluku utara"], lat: 0.7893, lon: 127.3637, label: "Maluku Utara" },
  { keys: ["ambon", "maluku"], lat: -3.6954, lon: 128.1814, label: "Maluku" },
  { keys: ["jayapura", "papua", "wamena"], lat: -2.5916, lon: 140.6690, label: "Papua" },
];

export function makeBlockPolygon(lon: number, lat: number, halfDeg = 0.012): GeoJSONPolygon {
  const minLon = Number((lon - halfDeg).toFixed(6));
  const maxLon = Number((lon + halfDeg).toFixed(6));
  const minLat = Number((lat - halfDeg).toFixed(6));
  const maxLat = Number((lat + halfDeg).toFixed(6));
  return {
    type: "Polygon",
    coordinates: [
      [
        [minLon, minLat],
        [maxLon, minLat],
        [maxLon, maxLat],
        [minLon, maxLat],
        [minLon, minLat],
      ],
    ],
  };
}

export function polygonAreaHa(poly: GeoJSONPolygon): number {
  return Number((area(poly as unknown as GeoJSON.Polygon) / 10_000).toFixed(2));
}

export async function geocodeIndonesiaPlace(
  query: string
): Promise<{ lat: number; lon: number; label: string } | null> {
  const cleaned = query.trim();
  if (!cleaned) return null;

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=id&limit=1&q=${encodeURIComponent(
      cleaned
    )}`;
    const resp = await fetch(url, { headers: { Accept: "application/json" } });
    if (resp.ok) {
      const data = (await resp.json()) as Array<{ lat: string; lon: string; display_name: string }>;
      if (data.length > 0) {
        return {
          lat: Number(Number(data[0].lat).toFixed(6)),
          lon: Number(Number(data[0].lon).toFixed(6)),
          label: data[0].display_name.split(",").slice(0, 2).join(", "),
        };
      }
    }
  } catch {
    // fallback below
  }

  const lower = cleaned.toLowerCase();
  for (const entry of INDONESIA_FALLBACK_CENTERS) {
    if (entry.keys.some((k) => lower.includes(k))) {
      return { lat: entry.lat, lon: entry.lon, label: entry.label };
    }
  }
  return null;
}
