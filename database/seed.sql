-- =============================================================================
-- TERAVIX — Reference Commodities & Vegetation Index Seeds
-- =============================================================================

INSERT INTO public.commodities (code, name, scientific_name, description, optimal_ndvi_min, optimal_ndvi_max)
VALUES
    (
        'COCONUT',
        'Coconut',
        'Cocos nucifera',
        'Indonesian coconut estates across coastal lowlands and archipelago zones (Sulawesi Utara, Riau, Maluku, Jawa Tengah).',
        0.52,
        0.82
    ),
    (
        'COFFEE',
        'Coffee',
        'Coffea arabica / Coffea canephora',
        'Indonesian Arabica and Robusta coffee plantations across highland volcanic zones (Aceh Gayo, Sumatera Selatan, Lampung, Toraja, Jawa Timur).',
        0.55,
        0.85
    )
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.vegetation_indices (code, name, formula, description, value_min, value_max)
VALUES
    (
        'NDVI',
        'Normalized Difference Vegetation Index',
        '(B08 - B04) / (B08 + B04)',
        'Quantifies green canopy density and chlorophyll reflectance using Sentinel-2 NIR (B08) and Red (B04) bands.',
        -1.0,
        1.0
    ),
    (
        'NDMI',
        'Normalized Difference Moisture Index',
        '(B08 - B11) / (B08 + B11)',
        'Evaluates canopy water content and moisture stress using Sentinel-2 NIR (B08) and SWIR-1 (B11) bands.',
        -1.0,
        1.0
    )
ON CONFLICT (code) DO NOTHING;
