# DESIGN.md: HPPin Visual Identity & System Spec

## Design Read
Reading this as: operational F&B costing and inventory SaaS web app for Indonesian warung, cafe, and catering owners, in a crisp paper-ledger visual language with tabular currency discipline, dial `ENERGY 1 / RHYTHM 2 / MOTION 1`.

## Dial Settings
- `ENERGY: 1` (Calm operational focus: owners check HPPin between kitchen prep and market runs; zero marketing theatrics or glowing distractions)
- `RHYTHM: 2` (Structured asymmetric hierarchy: primary decision or alert banner leads, followed by ledger data tables or two-column work surfaces)
- `MOTION: 1` (Tactile hover, active press, and focus feedback only; no scroll animations, floating elements, or looping pulses)

## Brand Identity & Motif
- **Identity Concept**: *Buku Kas Dapur & Nota Pasar* (Indonesian Kitchen Costing Ledger).
- **Theme Rationale (Daylight Fixed)**: Designed specifically for high-glare environments (bright kitchen fluorescent lighting and outdoor morning wholesale markets) and side-by-side comparison against white thermal/handwritten paper receipts.
- **Identity Motif**:
  1. **Tabular Currency & Unit Ratios** (`font-mono tabular-nums`): Every Rupiah figure, gram/ml conversion ratio, and margin percentage aligns vertically so owners can scan cost leaks down a column at a glance.
  2. **Perforated Receipt Rule** (`border-dashed border-slate-300`): Separates subtotals, taxes, and final HPP figures on receipts, billing invoices, and recipe cards, echoing physical Indonesian *nota kontan*.

## Color System (WCAG AA Verified)
Core palette limited to neutral paper/ink surfaces + 1 deliberate emerald profit accent + semantic alert pairs:
- **Canvas & Sheet**: `#F8FAFC` (`slate-50` page ground), `#FFFFFF` (active sheet), `#F1F5F9` (`slate-100` recessed header/well).
- **Primary Ink**: `#0F172A` (`slate-900`, 17.06:1 on `#F8FAFC`).
- **Secondary Ink**: `#475569` (`slate-600`, 7.58:1 on `#FFFFFF`, 7.24:1 on `#F8FAFC`). Never use lighter greys for readable copy.
- **Interactive Field & Outline Control Border**: `#64748B` (`slate-500`, > 4.7:1 against `#FFFFFF` so form fields and outline buttons clear the 3:1 WCAG 1.4.11 non-text boundary rule).
- **Single Brand Accent (Profit Emerald)**: `#047857` (`emerald-700`, 5.48:1 with `#FFFFFF` text). Reserved for the primary CTA on each screen and active navigation indicator.
- **Semantic Status Pairings** (always paired with explicit text + icon, never color alone):
  - Healthy Margin / Verified: `#065F46` text on `#ECFDF5` (7.29:1).
  - Review Needed / Low Stock: `#92400E` text on `#FFFBEB` (6.84:1), solid warning action `#B45309` with `#FFFFFF` (5.02:1).
  - Margin Breach / Destructive: `#9F1239` text on `#FFF1F2` (7.30:1), solid danger action `#BE123C` with `#FFFFFF` (6.29:1).
  - Operational Role / Info: `#075985` text on `#F0F9FF` (> 7.5:1).

## Typography
- **UI & Prose**: `Plus Jakarta Sans` (designed for Indonesian word lengths and high x-height legibility on small Android viewports).
- **Numeric Figures & Codes**: `JetBrains Mono` (`tabular-nums`), strictly for currency, quantities, conversion ratios, and invoice numbers. Never used for decorative headings.

## Shape, Elevation & Affordances
- **Radius Scale**: `rounded-lg` (8px) for inputs and dense table controls, `rounded-xl` (12px) for primary buttons and sheets, `rounded-md` (6px) for compact status tags (avoiding uniform pill shapes across every component).
- **Elevation**: Flat borders (`border-slate-200`) on cards by default; subtle `shadow-sm` reserved strictly for sticky navigation chrome and active modal/sheet overlays.
- **Touch & Pointer**: Base CSS enforces `cursor: pointer` on all enabled controls, `cursor: not-allowed` on disabled controls, minimum `44px` (`min-h-11`) touch targets on mobile actions, and visible `2px` `#047857` `:focus-visible` outlines.
