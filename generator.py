"""
==============================================================================
  THE DYNAMIC MARGIN SHIELD — Data Generation Engine
  generator.py
  
  Generates a realistic mock dataset for 10-15 E-commerce SKUs,
  calculates profitability metrics, flags loss-making products,
  and exports a structured margin_data.json file.
==============================================================================
"""

import pandas as pd
import json
import random

# ── Seed for reproducibility ──────────────────────────────────────────────────
random.seed(42)

# ── 1. Product Catalogue Definition ──────────────────────────────────────────
# Each product has realistic pricing anchors per category.
# (name, category, price_range, cogs_ratio, cpa_range, shipping_range, units_range)
PRODUCTS = [
    # Electronics — high price, reasonable margin but heavy CPA spend
    ("4K Smart TV 55\"",      "Electronics", (349, 499), (0.62, 0.72), (28, 55), (12, 22), (8,  25)),
    ("Wireless Earbuds Pro",  "Electronics", (79,  129), (0.45, 0.58), (18, 38), (4,  9),  (30, 80)),
    ("Mechanical Keyboard",   "Electronics", (89,  149), (0.50, 0.62), (15, 32), (6,  11), (20, 55)),
    ("USB-C Hub 10-Port",     "Electronics", (39,  65),  (0.55, 0.68), (10, 22), (3,  7),  (40, 90)),
    ("Portable Power Bank",   "Electronics", (29,  55),  (0.52, 0.65), (8,  20), (3,  6),  (50, 110)),
    # Fashion — lower price, volatile CPA, thin margins
    ("Premium Denim Jacket",  "Fashion",     (59,  99),  (0.40, 0.55), (12, 28), (5,  10), (15, 40)),
    ("Running Sneakers X9",   "Fashion",     (69,  119), (0.42, 0.58), (14, 30), (6,  12), (25, 60)),
    ("Oversized Hoodie",      "Fashion",     (35,  60),  (0.38, 0.52), (10, 24), (4,  8),  (35, 75)),
    ("Leather Belt Classic",  "Fashion",     (19,  35),  (0.35, 0.50), (7,  18), (3,  6),  (45, 95)),
    ("Yoga Pants FlexFit",    "Fashion",     (29,  55),  (0.40, 0.55), (9,  22), (4,  8),  (40, 85)),
    # Home — mid-range, moderate shipping, stable demand
    ("Bamboo Cutting Board",  "Home",        (22,  40),  (0.42, 0.55), (6,  16), (4,  8),  (55, 120)),
    ("Smart LED Strip 5m",    "Home",        (25,  45),  (0.45, 0.58), (7,  18), (3,  7),  (60, 130)),
    ("Coffee Grinder Pro",    "Home",        (49,  89),  (0.50, 0.62), (11, 25), (6,  12), (20, 50)),
    ("Minimalist Wall Clock", "Home",        (28,  52),  (0.44, 0.57), (7,  17), (5,  10), (30, 70)),
    ("Ergonomic Desk Lamp",   "Home",        (32,  60),  (0.46, 0.59), (8,  20), (5,  10), (25, 60)),
]


# ── 2. Generate Dataset ───────────────────────────────────────────────────────
def generate_sku_id(index: int) -> str:
    """Create a padded SKU identifier."""
    return f"SKU-{str(index + 1).zfill(3)}"


rows = []
for i, (name, category, price_rng, cogs_ratio_rng, cpa_rng, ship_rng, units_rng) in enumerate(PRODUCTS):
    
    # Selling price — rounded to nearest .99 for realism
    selling_price = round(random.uniform(*price_rng) - 0.01, 2)
    
    # COGS — derived as a ratio of selling price (simulates supplier cost)
    cogs_ratio   = random.uniform(*cogs_ratio_rng)
    cogs         = round(selling_price * cogs_ratio, 2)
    
    # Avg CPA (Cost Per Acquisition from paid ads)
    avg_cpa      = round(random.uniform(*cpa_rng), 2)
    
    # Shipping cost (fulfillment + last-mile)
    shipping_cost = round(random.uniform(*ship_rng), 2)
    
    # Daily units sold
    daily_units  = random.randint(*units_rng)
    
    rows.append({
        "SKU_ID":         generate_sku_id(i),
        "Product_Name":   name,
        "Category":       category,
        "Selling_Price":  selling_price,
        "COGS":           cogs,
        "Avg_CPA":        avg_cpa,
        "Shipping_Cost":  shipping_cost,
        "Daily_Units_Sold": daily_units,
    })

df = pd.DataFrame(rows)


# ── 3. Profitability Calculations ─────────────────────────────────────────────

# Total cost per unit sold (all variable costs)
df["Total_Cost"] = (df["COGS"] + df["Avg_CPA"] + df["Shipping_Cost"]).round(2)

# Net profit per unit after deducting all costs
df["Net_Profit_Per_Unit"] = (df["Selling_Price"] - df["Total_Cost"]).round(2)

# Total daily profit across all units sold that day
df["Total_Daily_Profit"] = (df["Net_Profit_Per_Unit"] * df["Daily_Units_Sold"]).round(2)

# Total daily revenue (gross)
df["Total_Daily_Revenue"] = (df["Selling_Price"] * df["Daily_Units_Sold"]).round(2)

# Net margin percentage = (Net Profit / Selling Price) * 100
df["Margin_Percentage"] = ((df["Net_Profit_Per_Unit"] / df["Selling_Price"]) * 100).round(2)


# ── 4. Status Flagging ────────────────────────────────────────────────────────
def classify_sku(margin: float) -> str:
    """
    Classify a SKU into one of three risk tiers:
      - Bleeding/Loss : margin < 0%      → immediate intervention required
      - Warning       : margin 0% – 10%  → monitor closely
      - Healthy       : margin > 10%     → operating profitably
    """
    if margin < 0:
        return "Bleeding/Loss"
    elif margin <= 10:
        return "Warning"
    else:
        return "Healthy"

df["SKU_Status"] = df["Margin_Percentage"].apply(classify_sku)


# ── 5. Summary Statistics (injected into JSON for KPI cards) ─────────────────
summary = {
    "total_daily_revenue":    round(df["Total_Daily_Revenue"].sum(), 2),
    "total_daily_profit":     round(df["Total_Daily_Profit"].sum(), 2),
    "total_daily_cost":       round((df["Total_Cost"] * df["Daily_Units_Sold"]).sum(), 2),
    "overall_margin_pct":     round(
        (df["Total_Daily_Profit"].sum() / df["Total_Daily_Revenue"].sum()) * 100, 2
    ),
    "bleeding_sku_count":     int((df["SKU_Status"] == "Bleeding/Loss").sum()),
    "warning_sku_count":      int((df["SKU_Status"] == "Warning").sum()),
    "healthy_sku_count":      int((df["SKU_Status"] == "Healthy").sum()),
    "top_profit_sku":         df.loc[df["Total_Daily_Profit"].idxmax(), "Product_Name"],
    "worst_loss_sku":         df.loc[df["Total_Daily_Profit"].idxmin(), "Product_Name"],
}


# ── 6. Export to JSON ─────────────────────────────────────────────────────────
output = {
    "generated_at": pd.Timestamp.now().strftime("%Y-%m-%d %H:%M:%S"),
    "summary":      summary,
    "products":     df.to_dict(orient="records"),
}

output_path = "margin_data.json"
with open(output_path, "w", encoding="utf-8") as f:
    json.dump(output, f, indent=2, ensure_ascii=False)

print("✅  margin_data.json generated successfully.")
print(f"\n{'─'*50}")
print(f"  Total SKUs        : {len(df)}")
print(f"  Daily Revenue     : ${summary['total_daily_revenue']:,.2f}")
print(f"  Daily Net Profit  : ${summary['total_daily_profit']:,.2f}")
print(f"  Overall Margin    : {summary['overall_margin_pct']}%")
print(f"  🩸 Bleeding SKUs  : {summary['bleeding_sku_count']}")
print(f"  ⚠️  Warning SKUs   : {summary['warning_sku_count']}")
print(f"  ✅ Healthy SKUs   : {summary['healthy_sku_count']}")
print(f"{'─'*50}\n")
print(df[["SKU_ID", "Product_Name", "Selling_Price", "Total_Cost",
          "Net_Profit_Per_Unit", "Margin_Percentage", "SKU_Status"]].to_string(index=False))
