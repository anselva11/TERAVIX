"""Enterprise PDF and CSV monitoring report generator using ReportLab."""

import csv
from datetime import date, datetime, timezone
from io import BytesIO, StringIO
from typing import Any

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


def generate_csv_report(
    *,
    organization_name: str,
    plantation_info: dict[str, Any],
    observations: list[dict[str, Any]],
    change_jobs: list[dict[str, Any]],
    date_from: date,
    date_to: date,
    data_mode: str,
) -> bytes:
    """Export plantation monitoring observations and change detection summary to CSV."""
    buf = StringIO()
    writer = csv.writer(buf)

    writer.writerow(["TERAVIX Enterprise Plantation Monitoring Report"])
    writer.writerow(["Organization", organization_name])
    writer.writerow(["Plantation", plantation_info["name"], "Code", plantation_info["code"]])
    writer.writerow(["Commodity", plantation_info["commodity_name"], "Location", f"{plantation_info['regency']}, {plantation_info['province']}, Indonesia"])
    writer.writerow(["Monitored Area (ha)", plantation_info["area_hectares"], "Reporting Period", f"{date_from.isoformat()} to {date_to.isoformat()}"])
    writer.writerow(["Data Mode", data_mode, "Generated At (UTC)", datetime.now(timezone.utc).isoformat()])
    writer.writerow([])

    writer.writerow([
        "Observation Date",
        "Source",
        "Data Mode",
        "Quality",
        "Cloud Cover (%)",
        "Valid Pixels (%)",
        "NDVI Mean",
        "NDVI Min",
        "NDVI Max",
        "NDMI Mean",
        "High Veg (ha)",
        "Moderate Veg (ha)",
        "Low Veg (ha)",
        "Non-Vegetated (ha)",
    ])
    for obs in observations:
        writer.writerow([
            obs["observation_date"],
            obs["source"],
            obs["data_mode"],
            obs["data_quality"],
            obs["cloud_cover_pct"],
            obs["valid_pixel_pct"],
            obs["ndvi_mean"],
            obs["ndvi_min"],
            obs["ndvi_max"],
            obs["ndmi_mean"],
            obs["high_veg_ha"],
            obs["moderate_veg_ha"],
            obs["low_veg_ha"],
            obs["non_veg_ha"],
        ])

    if change_jobs:
        writer.writerow([])
        writer.writerow([
            "Baseline Date",
            "Comparison Date",
            "Baseline NDVI",
            "Comparison NDVI",
            "NDVI Delta",
            "Percentage Change (%)",
            "Improved (ha)",
            "Stable (ha)",
            "Declined (ha)",
            "Direction",
            "Summary Note",
        ])
        for job in change_jobs:
            writer.writerow([
                job["baseline_date"],
                job["comparison_date"],
                job["baseline_ndvi_mean"],
                job["comparison_ndvi_mean"],
                job["ndvi_delta_mean"],
                job["percentage_change"],
                job["improved_area_ha"],
                job["stable_area_ha"],
                job["declined_area_ha"],
                job["change_direction"],
                job["summary_note"],
            ])

    writer.writerow([])
    writer.writerow([
        "Data Source & Limitations",
        "Sentinel-2 Level-2A optical reflectance processed via TERAVIX Geospatial Engine. Optical indices (NDVI, NDMI) are affected by cloud cover and atmospheric haze. Vegetation indices quantify spectral reflectance and canopy moisture only; they do not alone identify crop species or establish agronomic causality without field verification.",
    ])
    return buf.getvalue().encode("utf-8")


def generate_pdf_report(
    *,
    title: str,
    organization_name: str,
    plantation_info: dict[str, Any],
    observations: list[dict[str, Any]],
    change_jobs: list[dict[str, Any]],
    date_from: date,
    date_to: date,
    data_mode: str,
) -> bytes:
    """Build an institutional PDF plantation monitoring report using ReportLab."""
    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=18 * mm,
        bottomMargin=18 * mm,
        title=title,
    )

    styles = getSampleStyleSheet()
    navy = colors.HexColor("#0B1424")
    deep_blue = colors.HexColor("#142B45")
    emerald = colors.HexColor("#21B58A")
    border = colors.HexColor("#E1E6EC")
    bg_light = colors.HexColor("#F4F6F8")
    text_dark = colors.HexColor("#172334")
    text_muted = colors.HexColor("#718096")

    h1 = ParagraphStyle("TeravixH1", parent=styles["Heading1"], fontSize=18, textColor=navy, spaceAfter=4)
    h2 = ParagraphStyle("TeravixH2", parent=styles["Heading2"], fontSize=12, textColor=deep_blue, spaceBefore=12, spaceAfter=6)
    body = ParagraphStyle("TeravixBody", parent=styles["BodyText"], fontSize=9.5, leading=13, textColor=text_dark)
    muted = ParagraphStyle("TeravixMuted", parent=styles["BodyText"], fontSize=8.5, leading=11.5, textColor=text_muted)

    story = []
    story.append(Paragraph("TERAVIX — Vegetation &amp; Plantation Monitoring", muted))
    story.append(Paragraph(title, h1))
    story.append(
        Paragraph(
            f"Organization: <b>{organization_name}</b> &nbsp;|&nbsp; "
            f"Period: <b>{date_from.isoformat()}</b> to <b>{date_to.isoformat()}</b> &nbsp;|&nbsp; "
            f"Data Mode: <b>{data_mode}</b>",
            body,
        )
    )
    story.append(Spacer(1, 8))

    # 1. Plantation Profile
    story.append(Paragraph("1. Plantation Information &amp; Geographic Area", h2))
    profile_rows = [
        ["Plantation Name", plantation_info["name"], "Plantation Code", plantation_info["code"]],
        ["Commodity", plantation_info["commodity_name"], "Status", plantation_info["status"]],
        ["Province / Regency", f"{plantation_info['province']} / {plantation_info['regency']}", "Area (ha)", f"{plantation_info['area_hectares']:.2f} ha"],
        ["Centroid (Lon, Lat)", f"{plantation_info.get('centroid_lon', '-')}, {plantation_info.get('centroid_lat', '-')}", "Observations", str(len(observations))],
    ]
    t_profile = Table(profile_rows, colWidths=[38 * mm, 52 * mm, 36 * mm, 48 * mm])
    t_profile.setStyle(
        TableStyle([
            ("BACKGROUND", (0, 0), (0, -1), bg_light),
            ("BACKGROUND", (2, 0), (2, -1), bg_light),
            ("TEXTCOLOR", (0, 0), (-1, -1), text_dark),
            ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
            ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 8.5),
            ("GRID", (0, 0), (-1, -1), 0.5, border),
            ("PADDING", (0, 0), (-1, -1), 5),
        ])
    )
    story.append(t_profile)

    # 2. Latest NDVI & NDMI Statistics + Vegetation Distribution
    story.append(Paragraph("2. NDVI, NDMI Statistics &amp; Vegetation Distribution", h2))
    if observations:
        latest = observations[-1]
        ndvi_vals = [o["ndvi_mean"] for o in observations if o["ndvi_mean"] is not None]
        ndmi_vals = [o["ndmi_mean"] for o in observations if o["ndmi_mean"] is not None]
        avg_ndvi = sum(ndvi_vals) / len(ndvi_vals) if ndvi_vals else 0.0
        avg_ndmi = sum(ndmi_vals) / len(ndmi_vals) if ndmi_vals else 0.0

        stats_rows = [
            ["Metric", "Latest Observation", "Period Mean", "Latest Vegetation Class", "Area (ha)"],
            ["NDVI", f"{latest['ndvi_mean']:.3f}", f"{avg_ndvi:.3f}", "High Vegetation", f"{latest['high_veg_ha']:.2f}"],
            ["NDMI", f"{latest['ndmi_mean']:.3f}", f"{avg_ndmi:.3f}", "Moderate Vegetation", f"{latest['moderate_veg_ha']:.2f}"],
            ["Cloud Cover", f"{latest['cloud_cover_pct']:.1f}%", "-", "Low Vegetation", f"{latest['low_veg_ha']:.2f}"],
            ["Valid Pixels", f"{latest['valid_pixel_pct']:.1f}%", "-", "Non-Vegetated", f"{latest['non_veg_ha']:.2f}"],
        ]
        t_stats = Table(stats_rows, colWidths=[32 * mm, 34 * mm, 30 * mm, 44 * mm, 34 * mm])
        t_stats.setStyle(
            TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), navy),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("GRID", (0, 0), (-1, -1), 0.5, border),
                ("PADDING", (0, 0), (-1, -1), 5),
            ])
        )
        story.append(t_stats)
    else:
        story.append(Paragraph("No satellite vegetation observations were recorded in the selected date window.", body))

    # 3. Historical Observations
    story.append(Paragraph("3. Historical Observations Timeline", h2))
    if observations:
        hist_rows = [["Date", "NDVI Mean", "NDVI Min/Max", "NDMI Mean", "Cloud %", "Quality"]]
        for obs in observations[-12:]:
            hist_rows.append([
                str(obs["observation_date"]),
                f"{obs['ndvi_mean']:.3f}" if obs["ndvi_mean"] is not None else "-",
                f"{obs['ndvi_min']:.2f} / {obs['ndvi_max']:.2f}" if obs["ndvi_min"] is not None else "-",
                f"{obs['ndmi_mean']:.3f}" if obs["ndmi_mean"] is not None else "-",
                f"{obs['cloud_cover_pct']:.1f}%",
                obs["data_quality"],
            ])
        t_hist = Table(hist_rows, colWidths=[28 * mm, 24 * mm, 34 * mm, 24 * mm, 22 * mm, 42 * mm])
        t_hist.setStyle(
            TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), deep_blue),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.5, border),
                ("PADDING", (0, 0), (-1, -1), 4),
            ])
        )
        story.append(t_hist)

    # 4. Change Detection Summary
    story.append(Paragraph("4. Change Detection Comparisons", h2))
    if change_jobs:
        cd_rows = [["Baseline", "Comparison", "Delta", "% Change", "Improved (ha)", "Declined (ha)", "Direction"]]
        for job in change_jobs[:8]:
            cd_rows.append([
                str(job["baseline_date"]),
                str(job["comparison_date"]),
                f"{job['ndvi_delta_mean']:+.3f}",
                f"{job['percentage_change']:+.1f}%",
                f"{job['improved_area_ha']:.2f}",
                f"{job['declined_area_ha']:.2f}",
                job["change_direction"],
            ])
        t_cd = Table(cd_rows, colWidths=[24 * mm, 24 * mm, 20 * mm, 22 * mm, 28 * mm, 28 * mm, 28 * mm])
        t_cd.setStyle(
            TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), emerald),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.5, border),
                ("PADDING", (0, 0), (-1, -1), 4),
            ])
        )
        story.append(t_cd)
    else:
        story.append(Paragraph("No change detection comparisons executed for this plantation in the period.", body))

    # 5. Data Source & Limitations
    story.append(Paragraph("5. Data Source, Methodology &amp; Limitations", h2))
    story.append(
        Paragraph(
            f"Primary optical source: Sentinel-2 Level-2A (10m B04/B08, 20m B11 resampled) | Mode: <b>{data_mode}</b>. "
            "NDVI = (NIR - RED) / (NIR + RED); NDMI = (NIR - SWIR) / (NIR + SWIR). "
            "Pixels flagged by Sen2Cor SCL cloud/shadow/cirrus classes or invalid data masks are excluded prior to aggregation. "
            "Important Scientific Limitation: Spectral vegetation and moisture indices measure canopy reflectance and moisture conditions only; "
            "they do not independently identify crop species or conclusively diagnose causes of plantation stress without ground-truth field verification.",
            muted,
        )
    )

    doc.build(story)
    return buf.getvalue()
