// Draft asking prices from Master_Tool_Inventory_and_Sales_Log.xlsx, v1.
// Only public catalog fields; no buyer info, serials, private floor or cost basis.
// All prices and physical units require seller QA before checkout is enabled.
export type ProductKind = "tool" | "battery-kit" | "complete-kit" | "corded";
export type Variant = "standard" | "bundle";
export type CatalogProduct = {
  id: string; brand: string; name: string; model: string | null;
  priceCents: number; unitSkus: string[]; kind: ProductKind;
  condition: string; bundleEligible: boolean; photo?: string;
};
export const catalog: CatalogProduct[] = [
  {
    "id": "FLX-001",
    "brand": "FLEX",
    "name": "24V brushless drywall cut-out tool",
    "model": "FX2471-Z",
    "priceCents": 8000,
    "unitSkus": [
      "FLX-001",
      "FLX-002"
    ],
    "kind": "tool",
    "condition": "New / unused (reported)",
    "bundleEligible": true
  },
  {
    "id": "FLX-003",
    "brand": "FLEX",
    "name": "24V 2½-in compact band saw",
    "model": "FX2331-Z",
    "priceCents": 14500,
    "unitSkus": [
      "FLX-003"
    ],
    "kind": "tool",
    "condition": "New / unused (reported)",
    "bundleEligible": true
  },
  {
    "id": "FLX-004",
    "brand": "FLEX",
    "name": "24V jobsite radio",
    "model": "FX5351-Z",
    "priceCents": 11000,
    "unitSkus": [
      "FLX-004"
    ],
    "kind": "tool",
    "condition": "New / unused (reported)",
    "bundleEligible": true
  },
  {
    "id": "FLX-005",
    "brand": "FLEX",
    "name": "24V flood light",
    "model": "FX5131-Z",
    "priceCents": 6500,
    "unitSkus": [
      "FLX-005"
    ],
    "kind": "tool",
    "condition": "New / unused (reported)",
    "bundleEligible": true
  },
  {
    "id": "FLX-006",
    "brand": "FLEX",
    "name": "24V 30° framing nailer",
    "model": "FX4351B-Z",
    "priceCents": 24900,
    "unitSkus": [
      "FLX-006"
    ],
    "kind": "tool",
    "condition": "New / unused (reported)",
    "bundleEligible": true
  },
  {
    "id": "FLX-007",
    "brand": "FLEX",
    "name": "24V 21° framing nailer",
    "model": "FX4351A-Z",
    "priceCents": 26000,
    "unitSkus": [
      "FLX-007"
    ],
    "kind": "tool",
    "condition": "New / unused (reported)",
    "bundleEligible": true
  },
  {
    "id": "FLX-008",
    "brand": "FLEX",
    "name": "24V 16-gauge straight finish nailer",
    "model": "FX4321-Z",
    "priceCents": 19000,
    "unitSkus": [
      "FLX-008",
      "FLX-009"
    ],
    "kind": "tool",
    "condition": "New / unused (reported)",
    "bundleEligible": true
  },
  {
    "id": "FLX-010",
    "brand": "FLEX",
    "name": "24V 15-gauge angled finish nailer",
    "model": "FX4311B-Z",
    "priceCents": 20500,
    "unitSkus": [
      "FLX-010"
    ],
    "kind": "tool",
    "condition": "New / unused (reported)",
    "bundleEligible": true
  },
  {
    "id": "FLX-011",
    "brand": "FLEX",
    "name": "24V 7¼-in rear-handle circular saw",
    "model": "FX2141R-Z",
    "priceCents": 19000,
    "unitSkus": [
      "FLX-011"
    ],
    "kind": "tool",
    "condition": "New / unused (reported)",
    "bundleEligible": true
  },
  {
    "id": "FLX-012",
    "brand": "FLEX",
    "name": "24V 1-in SDS-Plus rotary hammer",
    "model": "FX1551A-Z",
    "priceCents": 20000,
    "unitSkus": [
      "FLX-012",
      "FLX-013"
    ],
    "kind": "tool",
    "condition": "New / unused (reported)",
    "bundleEligible": true
  },
  {
    "id": "FLX-014",
    "brand": "FLEX",
    "name": "24V 2.5Ah battery + 160W fast charger starter kit",
    "model": "FX0411-1A",
    "priceCents": 7000,
    "unitSkus": [
      "FLX-014",
      "FLX-015",
      "FLX-016"
    ],
    "kind": "battery-kit",
    "condition": "New / unused (reported)",
    "bundleEligible": false
  },
  {
    "id": "FLX-017",
    "brand": "FLEX",
    "name": "24V ¼-in Quick-Eject Hex Impact Driver KIT (2×2.0Ah stacked batteries, charger, case)",
    "model": "FX1371A-2K",
    "priceCents": 14500,
    "unitSkus": [
      "FLX-017"
    ],
    "kind": "complete-kit",
    "condition": "New / unused (reported)",
    "bundleEligible": false
  },
  {
    "id": "FLX-018",
    "brand": "FLEX",
    "name": "24V ½-in 2-Speed Drill Driver TURBO KIT (2×2.0Ah stacked batteries, charger, case)",
    "model": "FX1171T-2K",
    "priceCents": 12900,
    "unitSkus": [
      "FLX-018"
    ],
    "kind": "complete-kit",
    "condition": "New / unused (reported)",
    "bundleEligible": false
  },
  {
    "id": "BAU-001",
    "brand": "Bauer",
    "name": "10A 5-in variable-speed deep-cut band saw kit",
    "model": "1678E-B",
    "priceCents": 8500,
    "unitSkus": [
      "BAU-001"
    ],
    "kind": "complete-kit",
    "condition": "New / unused (reported unopened)",
    "bundleEligible": false
  },
  {
    "id": "CM-001",
    "brand": "Central Machinery",
    "name": "5-speed benchtop drill press with work light",
    "model": "60238",
    "priceCents": 6500,
    "unitSkus": [
      "CM-001"
    ],
    "kind": "corded",
    "condition": "Used / untested",
    "bundleEligible": false
  },
  {
    "id": "HRB-001",
    "brand": "Hercules",
    "name": "20V 7¼-in brushless cordless circular saw",
    "model": "HCB721B",
    "priceCents": 6500,
    "unitSkus": [
      "HRB-001"
    ],
    "kind": "tool",
    "condition": "Used / untested",
    "bundleEligible": false,
    "photo": "/images/projects/tools-for-sale/hercules_deals/CIRCULAR SAW/SIDE_1.jpeg"
  },
  {
    "id": "KOB-001",
    "brand": "Kobalt",
    "name": "24V MAX XTR brushless reciprocating saw",
    "model": "KXRS 124B-03",
    "priceCents": 6500,
    "unitSkus": [
      "KOB-001"
    ],
    "kind": "tool",
    "condition": "Used / untested",
    "bundleEligible": false,
    "photo": "/images/projects/tools-for-sale/kobalt_deals/recip_saw/left_brand_side.jpeg"
  },
  {
    "id": "KOB-002",
    "brand": "Kobalt",
    "name": "24V MAX 7¼-in brushless cordless circular saw",
    "model": "KXCS 124B-03",
    "priceCents": 8500,
    "unitSkus": [
      "KOB-002"
    ],
    "kind": "tool",
    "condition": "Used / untested",
    "bundleEligible": false,
    "photo": "/images/projects/tools-for-sale/kobalt_deals/circular_saw/RIGHT_BRAND_SIDE.jpeg"
  },
  {
    "id": "SKL-001",
    "brand": "SKIL",
    "name": "20V brushless reciprocating saw",
    "model": "RS5884-00",
    "priceCents": 5000,
    "unitSkus": [
      "SKL-001"
    ],
    "kind": "tool",
    "condition": "Used / untested",
    "bundleEligible": false,
    "photo": "/images/projects/tools-for-sale/SKIL DEALS/RECIP SAW/LEFT_BRAND_SIDE.jpeg"
  },
  {
    "id": "SKL-002",
    "brand": "SKIL",
    "name": "20V 6½-in cordless circular saw",
    "model": "CR540601",
    "priceCents": 4500,
    "unitSkus": [
      "SKL-002"
    ],
    "kind": "tool",
    "condition": "Used / untested",
    "bundleEligible": false,
    "photo": "/images/projects/tools-for-sale/SKIL DEALS/CIRCULAR SAW/RIGHT_SIDE_BRAND_SIDE.jpeg"
  }
];
export const batteryKit = catalog.find(p => p.kind === "battery-kit")!;
export const currency = (cents: number) => new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(cents / 100);
export const variantLabel = (p: CatalogProduct, variant: Variant) =>
  variant === "bundle" ? "Tool + battery + charger" :
  p.kind === "battery-kit" ? "Battery + charger only" :
  p.kind === "complete-kit" ? "Complete kit (as packaged)" :
  p.kind === "corded" ? "Tool (as listed)" : "Tool only";
export const variantPrice = (p: CatalogProduct, variant: Variant) => p.priceCents + (variant === "bundle" ? batteryKit.priceCents : 0);
export type CartLine = {
  productId: string; variant: Variant; unitSku: string; accessorySku?: string;
};
export function allocateLine(cart: CartLine[], productId: string, variant: Variant): CartLine | null {
  const p = catalog.find(x=>x.id===productId);
  if (!p || (variant !== "standard" && variant !== "bundle") || (variant === "bundle" && !p.bundleEligible)) return null;
  const used = new Set(cart.flatMap(x => [x.unitSku, ...(x.accessorySku ? [x.accessorySku] : [])]));
  const unitSku = p.unitSkus.find(x=>!used.has(x));
  const accessorySku = variant === "bundle" ? batteryKit.unitSkus.find(x=>!used.has(x)) : undefined;
  if (!unitSku || (variant === "bundle" && !accessorySku)) return null;
  return {productId, variant, unitSku, ...(accessorySku ? {accessorySku} : {})};
}
// Re-allocate by product/variant, never trust client-supplied prices or SKU assignments.
// This is a preview-only allocation; the live service must atomically reserve the units across buyers.
export function validateCart(input: unknown): CartLine[] | null {
  if (!Array.isArray(input) || input.length < 1 || input.length > 25) return null;
  const cart: CartLine[] = [];
  for (const row of input) {
    if (!row || typeof row !== "object" || typeof row.productId !== "string" || !["standard","bundle"].includes(row.variant)) return null;
    const line=allocateLine(cart,row.productId,row.variant);
    if (!line) return null;
    cart.push(line);
  }
  return cart;
}
