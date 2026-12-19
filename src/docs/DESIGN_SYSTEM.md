# RealmsRPG Design System

This document outlines the unified design system for RealmsRPG, based on the Figma mockup specifications and best practices for consistency across the entire application.

> **Unification status:** See `src/docs/ai/AGENT_GUIDE.md` (Unified patterns section) and `.cursor/rules/realms-unification.mdc`. Canonical import is `@/components/patterns` (ADR-0019).

## Token Architecture (Phase 0+)

The design system is built on a **single source of truth** in `src/app/globals.css`.

### Two tiers

1. **Canonical tokens — `--color-*` in `@theme`.** These are the real tokens Tailwind compiles into utilities (`bg-surface`, `text-text-primary`, `border-border-light`, etc.). Every semantic color is defined here once.
2. **Compat-alias shim — removed (Phase 1.5).** Legacy `:root` bare variables are gone;
   only canonical `--color-*` in `@theme` + `.dark` overrides remain.

Dark mode overrides **only** the canonical `--color-*` tokens inside `.dark { … }`; the aliases resolve through them automatically, so there are no duplicated hex values across themes.

> **Rule:** New styles reference canonical tokens (`bg-surface`, `text-text-secondary`, `border-border`). Never reintroduce a bare legacy variable, and never hardcode a hex/`gray-*` value outside the auth pages.

**M5 baseline (1dfe8wf68ev):** `src/app/globals.css` (`@theme` and `.dark`) is the single source of truth; current site colors and fonts remain the M5 baseline.
Figma **Realms Pages** (`ZaCCHz2P0YKv10EOxSvHnE`) and Katy Brooksby's Drive **Realms Graphics** are inspiration and utility-asset sources only—not competing token definitions.
Any token value change or new Katy utility asset requires Kadin's explicit approval before implementation.

### Theme-aware semantic foreground tokens

Status and archetype body/icon text **is** `text-success-fg`, `text-danger-fg`, `text-warning-fg`, `text-info-fg`, `text-power-fg`, `text-martial-fg` (plus `bg-primary-button` / `text-primary-fg`). Validated by `scripts/check-contrast.mjs`. Numbered ramps and `power-dark` / `martial-dark` stay as fills, borders, and CSS internals — see Status Colors and Game-Specific Colors.

### Muted vs secondary text (decision, 2026-08-13)

**`text-text-muted dark:text-text-secondary` is a no-op, and that is intentional. Write `text-text-muted` alone in new code.**

`--color-text-muted` and `--color-text-secondary` differ in light mode (`#707070` vs `#41464a`) but resolve to the same `#8b949e` in dark mode, where `--color-text-muted` is now written as `var(--color-text-secondary)` so the collapse is explicit rather than a duplicated hex.

**Why they cannot differ in dark mode.** Muted text must clear WCAG AA (4.5:1) on `--color-surface-alt` (`#21262d`), the densest surface it lands on. `#8b949e` measures **4.95:1** there — the entire remaining headroom is about four 8-bit steps (`#878f99` = 4.65:1; `#838b95` = 4.42:1 already fails and would trip `scripts/check-contrast.mjs`, whose baseline is empty). A "dimmer muted" step that stays legal would be visually indistinguishable from secondary, so a two-tier dark grey ramp buys nothing and costs a `dark:` override on every muted string.

**Consequence:** the pairing is redundant, not meaningful — the `dark:` half should be dropped, not made to matter.

**Follow-up (TASK-770, 2026-08-15):** the dead `dark:text-text-secondary` half is stripped next to `text-text-muted`. ESLint `realms/no-muted-dark-secondary-pairing` blocks new pairings. Do not add them back.

### Standard ladders (semantic scales)

Common scales are encoded as semantic tokens so components share one ladder instead of arbitrary values:

| Scale | Tokens | Notes |
|-------|--------|-------|
| Radius | `--radius-control`, `--radius-card`, `--radius-pill` | controls = `lg`, cards = `xl`, pills/avatars = `full` |
| Elevation | `--shadow-card`, `--shadow-raised`, `--shadow-overlay` | resting card → hovered/raised → modal/popover |
| Motion | `--duration-fast` (150ms), `--duration-base` (200ms), `--duration-slow` (300ms), `--ease-standard` | one easing curve for all transitions; use `duration-base ease-standard` in TSX; in `@apply` use `var(--duration-base)` + `var(--ease-standard)` |
| Z-index | `--z-sticky` (10), `--z-header` / `--z-overlay` (50), `--z-popover` (70), `--z-toast` (100), `--z-floating` (1000), `--z-modal` (1050), `--z-tooltip` (1060), `--z-tour` (1100), `--z-skip-link` (9999), `--z-toast-stack` (10000) | sticky → header → popovers → floating widgets → modals (`z-modal`, above the roll-log dock) → contextual help (`z-tooltip`, above open modals) → onboarding tour cards → skip link / toast stack. C4 docks hide while `aria-modal` is open so they cannot cover modal footers (TASK-837 / 86e3jt15m). |
| Floating dock (C4) | `--dock-gap`, `--dock-fab-size`, `--dock-bottom`, `--sheet-mobile-dock-height`, `--sheet-mobile-fab-gutter` (FAB size + gap), `--dock-reserved-end`; `.floating-dock-bottom-right`, `.sheet-mobile-action-dock`, `.has-sheet-mobile-dock` | One owner per corner. Every sheet frame reserves the FAB gutter; owner frames reserve the dock strip. From `md`, main and the site footer reserve the FAB (86e3jt15m). Do not add a second `fixed bottom-*`. |
| Focus | `focus-visible:ring-2 focus-visible:ring-primary-outline-border focus-visible:ring-offset-2` | buttons, icon buttons, tabs; form controls use `:focus:` (same ring token); errors use `ring-danger-border` |
| Touch | `--touch-target-min: 44px`; utilities `.touch-tier-standard` / `.touch-tier-primary`, `.hit-area-dense` (height-first), `.hit-area-dense-square`, `.hit-area-layout-neutral` (16px icons) | **Pointer, not viewport:** `@media (pointer: coarse)` sets hit area (TASK-841). Tiers: Primary 48 / Standard 44 / Dense 32 painted + 44 expanded hit. InfoTippy and sheet proficiency dots use `.hit-area-layout-neutral` so the painted box stays 16px (TASK-836). `Input` / `Select` / `Textarea` / `SearchInput` use `.touch-tier-standard` (TASK-830). Codex spreadsheet / list Filters / RollLog send no longer use viewport `md:` 44 slabs (TASK-847). |
| Container | `--container-narrow` (4xl), `--container-standard` (7xl), `--container-wide` (1440px), `--container-full-tool` (1600px) | page max-widths; marketing chrome uses `.layout-shell-wide` |

## Color Palette

### Primary Colors (Deep Blue)
The main brand color used for primary buttons, links, and key UI elements.

| Token | Value | Usage |
|-------|-------|-------|
| `primary-50` | #e8f1f8 | Hover backgrounds |
| `primary-100` | #c5dbee | Light backgrounds |
| `primary-200` | #9ec3e3 | Borders, dividers |
| `primary-300` | #77abd8 | Secondary elements |
| `primary-400` | #4f94cd | Interactive elements |
| `primary-500` | #1a6aa8 | Standard primary |
| `primary-600` | #0a4a7a | Buttons, links |
| `primary-700` | #053357 | **Main brand color** |
| `primary-800` | #042845 | Dark variants |
| `primary-900` | #091d2d | Darkest, backgrounds |

### Accent Colors (Gold/Bronze)
Warm accent colors for highlights and special elements.

| Token | Value | Usage |
|-------|-------|-------|
| `accent-gold` | #c79956 | Primary accent |
| `accent-400` | #d99735 | Secondary accent |
| `accent-light` | #fdf0dc | `<Chip variant="rarityAscended">` background |

### Utility Colors (Cool Blue)
Secondary blue shades for utility buttons and accents.

| Token | Value | Usage |
|-------|-------|-------|
| `utility-100` | #c3e8fb | Light backgrounds |
| `utility-300` | #4584b6 | Utility buttons |
| `utility-400` | #407cb6 | Hover states |

### Image matte
Soft backdrop behind transparent card/portrait art at **display time only** (`bg-image-matte`, enlarge modal, cropper stage). **Never baked into stored files** — uploads preserve alpha (PNG/WebP) so light/dark theme switches stay correct.

| Token | Light | Dark | Usage |
|-------|-------|------|-------|
| `image-matte` | #e8f1f8 | #21262d | `bg-image-matte` on image frames; cropper container |

### Neutral Colors
Grays for text, borders, and backgrounds.

| Token | Value | Usage |
|-------|-------|-------|
| `text-primary` | #091d2d | Main body text |
| `text-secondary` | #41464a | Secondary text |
| `text-muted` | #707070 | Muted/disabled text |
| `text-on-dark` | #f9f9f9 | Text on dark backgrounds |
| `title` | #5a5645 | Title text |
| `border` | #707070 | Primary borders |
| `border-light` | #dad9d9 | Light borders |
| `divider` | #707070 | Section dividers |

### Status Colors
Semantic colors for success, danger, warning, and info states. **Body/icon text:** `text-success-fg`, `text-danger-fg`, `text-warning-fg`, `text-info-fg`. Hex ramps below are fills/borders only (Main is not the body-text token).

| Status | Main | Hover | Light | Dark |
|--------|------|-------|-------|------|
| Success | #059669 | #055745 | #d1fae5 | #055745 |
| Danger | #dc2626 | #b91c1c | #fee2e2 | #570705 |
| Warning | #f59e0b | #d97706 | #fef3c7 | - |
| Info | #3b82f6 | #2563eb | #dbeafe | - |

### Game-Specific Colors
HP/EN chrome uses dedicated fill pairings. Archetype body/icon text uses `*-fg`.

| Concept | Text | Background | Border |
|---------|------|------------|--------|
| Health | `text-health-text` | `bg-health-light` | `border-health-border` |
| Energy | `text-energy-text` | `bg-energy-light` | `border-energy-border` |
| Power (archetype) | `text-power-fg` | `bg-power-light` | `border-power-border` |
| Martial (archetype) | `text-martial-fg` | `bg-martial-light` | `border-martial-border` |

### Color Migration Guide (2026-02-13 Audit)

**Do NOT use** raw Tailwind color classes in shared or feature components. Use design tokens instead.

| Hardcoded Class | Replace With | Semantic Meaning |
|----------------|-------------|------------------|
| `blue-*` | `primary-*` | Primary actions, links, editable indicators |
| `green-*` | `success-*` fills; body `text-success-fg` | Positive values, equipped items |
| `red-*` | `danger-*` fills; body `text-danger-fg` | Negative values, errors, delete |
| `amber-*` | `warning-*` fills; body `text-warning-fg` | Warnings, costs, unsaved state |
| `blue-*` (energy) | `info-*` fills; body `text-info-fg` | Informational (HP/EN chrome: `health-text` / `energy-text`) |
| `purple-*` / `violet-*` | `power-*` fills; body `text-power-fg` | Power archetype (or keep `violet-*` where no token exists) |
| `red-*` (martial) | `martial-*` fills; body `text-martial-fg` | Martial archetype |
| `orange-*` (TP costs) | `tp-*` tokens | Training point costs |

> **Exception:** Auth pages (`/login`, `/register`) intentionally use `gray-*` for dark theme.
> **Exception:** `violet-*` is acceptable for power-archetype styling where no semantic token exists.

### Category Colors
Used for chips, badges, and content type indicators.

| Category | Background | Text | Border |
|----------|------------|------|--------|
| Action | `category-action` | Blue | Blue border |
| Activation | `category-activation` | Teal | Teal border |
| Area | `category-area` | Green | Green border |
| Duration | `category-duration` | Purple | Purple border |
| Target | `category-target` | Orange | Orange border |
| Special | `category-special` | Yellow | Yellow border |
| Restriction | `category-restriction` | Red | Red border |

---

## Modal, Error, and Loading Patterns (TASK-240)

Standard patterns for consistent UX across the app.

### Modals
- **Base component:** All modals must use `@/components/ui/modal` (Modal). Pass `isOpen`, `onClose`, and use `title`/`description` (simple) or `header`/`footer` (custom). After close, Modal holds an invisible `z-overlay` sink for 200ms so the dismiss click cannot fall through to Create/Save underneath.
- **Confirm/delete:** Use `ConfirmActionModal` or `DeleteConfirmModal` from `@/components/patterns`; both compose base Modal and accept `isOpen`. `DeleteConfirmModal` wraps `ConfirmActionModal` with delete copy (do not fork a third confirm body).
- **Selection:** Use `UnifiedSelectionModal` for add-feat, add-power, add-technique, etc.
- **Size guidance:** `sm`–`md` confirms; `lg`–`2xl` typical forms/lists; `full` (`max-w-6xl`) for high-complexity multi-section editors (admin codex add/edit). Large dialogs use `fullScreenOnMobile`.

### Error display
- **Persistent errors** (form validation, failed load, permission): Use `<Alert variant="danger">` (or `warning`/`info`). Keep in layout until user dismisses or fixes.
- **Transient feedback** (save success, copy link): Use Toast (e.g. `showToast(message, 'success')`). Auto-dismiss.
- **List/page empty error state:** Use `ErrorDisplay` from `@/components/patterns` for full-message + subMessage, or Alert for inline.

### Loading states
- **Page-level** (data fetch for whole page): Use `<LoadingState message="Loading…" size="lg" />` from `@/components/ui/spinner`.
- **Lists/tabs** (table or list loading): Use `LoadingState` or skeleton placeholders.
- **Inline** (button, small area): Use `<Spinner size="sm" />` from `@/components/ui/spinner`.
- **Suspense fallbacks:** Use `<LoadingState />` or `<Spinner />` instead of raw "Loading..." text.

---

## Component Classes

### Page Layout

```tsx
// Use PageContainer for consistent page layout
import { PageContainer, PageHeader } from '@/components/ui';

<PageContainer size="content"> {/* xs | sm | prose | md | content | lg | xl | full */}
  <PageHeader 
    title="Page Title"
    icon={<IconComponent className="w-8 h-8 text-primary-600" />} {/* Optional icon */}
    description="Optional description"
    actions={<Button>Action</Button>}
  />
  {/* Page content */}
</PageContainer>
```

**PageContainer Sizes:**
| Size | Max Width | Use Case |
|------|-----------|----------|
| `xs` | max-w-2xl | Login/account forms |
| `sm` | max-w-3xl | Narrow forms |
| `prose` | max-w-4xl | Privacy, terms, resources |
| `md` | max-w-5xl | Medium content |
| `content` | max-w-6xl | Creators, character wizard |
| `lg` | `var(--container-standard)` | Default pages |
| `xl` | `var(--container-wide)` | Library, Codex |
| `tool` | `var(--container-full-tool)` | Character sheet, campaign view (1600px) |
| `full` | max-w-none | Full width |

Use the `<PageContainer>` component for all page layouts. Container widths and padding are defined in `page-container.tsx` and backed by `--container-*` tokens in `globals.css`.

### Buttons

```tsx
import { Button } from '@/components/ui';

// Variants (the full set — `gradient` / `success` / `utility` were removed in Phase 2.1)
<Button variant="primary">Primary Action</Button>
<Button variant="secondary">Secondary</Button>
<Button variant="outline">Outline</Button>
<Button variant="danger">Delete</Button>
<Button variant="ghost">Ghost</Button>
<Button variant="link">Link</Button>

// Sizes (`icon-sm` / `icon-lg` were removed 2026-08-13 — zero call sites)
<Button size="sm">Small</Button>
<Button size="md">Medium</Button>
<Button size="lg">Large</Button>
<Button size="xl">Extra Large</Button>
<Button size="icon">🔍</Button>

// Loading state
<Button isLoading>Loading...</Button>
```

**Touch tiers (ADR-0023 / TASK-841):** coarse pointer only. `size="lg"` / `xl` = Primary (48px min-h). Default `md` = Standard (44px min-h, no min-w). `size="sm"` and `variant="link"` = Dense (painted compact + `.hit-area-dense`). Icon-only `size="icon"` and `IconButton` md/lg set an explicit square (`h-11` / `h-12`), not a global `min-w`. **Modal/screen Primary CTAs** (Add Selected, Save, Continue, Confirm) must pass `size="lg"` — default `md` is Standard, not Primary. Cancel stays `md`.

**Always use the `<Button>` component for buttons.** Legacy gradient utilities (`.btn-primary`, etc.) and raw link button classes (`.btn-solid`, `.btn-outline-clean`) were removed in Phase 0.4 / Phase 2.1. For links styled as buttons, use `<Button asChild><Link …></Button>`.

**± Steppers (ADR-0002 — one chrome sitewide):**

- **Use:** `ValueStepper`, or `DecrementButton` / `IncrementButton` when the value display is custom (e.g. skill bonus between ±). Quantities in list rows: `QuantitySelector` (thin wrapper over `ValueStepper`).
- **Chrome:** `.btn-stepper` — soft `bg-surface-alt`, no invasive border, `rounded-lg`, bold ± glyphs in `text-text-primary`; disabled = `text-text-muted` **on the same plate** (not `text-border-light`, not `disabled:bg-transparent`). GLR enabled steppers stay plate-less (TASK-710); disabled GLR steppers restore the plate (TASK-910). Matches guided skills bonus steppers.
- **Allowed props:** `size`, layout `variant` (`default` | `inline` | `compact`), `enableHoldRepeat` (HP/EN pools only), and **value** coloring (`colorVariant` / `colorValue` for the number only). Buttons stay neutral everywhere.
- **Do not:** hand-roll ± buttons; tint stepper buttons green/red/blue; reintroduce `.btn-stepper-danger` / `.btn-stepper-success`.
- **Creator player-read value:** creator steppers wrap the value the player reads (skill bonus, movement speed). Stored rank/level is a quiet caption when it differs. Character Sheet `SkillRow` `editControlsPlacement="inline"` stays the compact exception (`DESIGN_INTENT.md`).

Touch targets follow the Primary / Standard / Dense tiers in `MOBILE_UX.md` (ADR-0023). Height under `@media (pointer: coarse)`, not a blanket `md:` 44px.

### Cards

```tsx
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui';

<Card>
  <CardHeader>
    <CardTitle>Card Title</CardTitle>
    <CardDescription>Optional description</CardDescription>
  </CardHeader>
  <CardContent>
    Card content goes here
  </CardContent>
  <CardFooter>
    Footer actions
  </CardFooter>
</Card>
```

`cardVariants` (the legacy `.card` / `.interactive-card` / `.selection-card` CSS was removed in Phase 2.3):
- `default` — `bg-surface` + `rounded-xl` + border + `shadow-sm`
- `selectable` / `selected` — selection card + selected state (used by `SelectionCard`)

The unused `interactive` variant was removed 2026-08-13; for a hoverable card, compose `default` with the hover utilities you need.

### Chips/Badges

Two chip **roles**:

| Role | Component | Shape | Use |
|------|-----------|-------|-----|
| **Descriptor** | `<DescriptorChip>` | `rounded-md`, opaque fill | Metadata only — feat type, tags, trait kind, requirements |
| **Expandable** | `<ExpandableChip>` | `rounded-lg` | Parts/properties with descriptions (expand in place) |
| **Filter / legacy** | `<Chip shape="pill">` | `rounded-full` | Removable tags, filter chips |

**Descriptor + help (TASK-454):** When a non-mechanic property needs a description but must **not** expand, use **`DescriptorChipWithTip`** from `@/components/patterns` — `DescriptorChip` + compact `InfoTippy`. Hover, focus, and touch-hold follow the Floating UI / InfoTippy standard. Do not turn these into ExpandableChips.

**Compact facts:** Prefer formatters in `@/lib/detail-option/compact-facts` for Ability Requirement, handedness, damage, weapon Ability, Range, Spaces, Action Type, Currency, and Training Points. Dense GridListRow browse keeps labeled **columns**; chips are for when columns are omitted (see AGENT_GUIDE fact policy).

**Size by role** (use consistently — do not mix expandable `sm` into summary/list contexts):

| Context | Component | Size | Notes |
|---------|-----------|------|-------|
| GridListRow expanded sections, summary panels, creator part lists | `ExpandableChip` | **`md`** (default) | `text-sm` header; expanded body scales with size |
| Inline metadata (tags, feat type, row badges, choice-card tags) | `DescriptorChip` | **`sm`** → `descriptor` token (default) | Entity-row inline size — matches expandable `md` in chip groups |
| Property name + optional description tip | `DescriptorChipWithTip` | **`sm`** → `descriptor` token | Non-expanding; InfoTippy for description |
| Summary counters, TP totals, step progress (e.g. "2 / 5 feats") | `DescriptorChip` | **`md`** | **Prominent descriptor** — outside chip groups only |
| Hero emphasis (creator rarity badge) | `DescriptorChip` | **`lg`** | **Prominent descriptor** — single focal badge |
| Filter / removable pills | `<Chip shape="pill">` | `sm` in toolbars; `descriptor` when mixed in entity chip groups | Filters stay dense; match inline size when beside descriptor/expandable chips |
| GridListRow / summary expandable parts | `ExpandableChip` | **`md`** → `descriptor` token | Collapsed header matches DescriptorChip inline size |

Use **`SummaryChipList`** (`@/components/patterns`) for read-only entity lists (skills, traits, feats) in creators and modals.

**Variant = meaning** — prefer semantic `variant` / `category` tokens (`list`, `listWarning`, `listCost`, `power`, `technique`, part categories) over ad-hoc `className` color overrides.

```tsx
import { Chip, DescriptorChip, ExpandableChip } from '@/components/ui';
import { DescriptorChipWithTip } from '@/components/patterns';

// Descriptor metadata (opaque, non-expandable)
<DescriptorChip>Archetype Feat</DescriptorChip>
<DescriptorChip variant="rarityRare">Rare</DescriptorChip>

// Non-mechanic property with tip (never expands)
<DescriptorChipWithTip
  chip={{ name: 'Graze', description: 'Deal half damage on a miss.', kind: 'descriptor' }}
/>

// Expandable part/property chip (single implementation — GridListRow, sheet, creators)
// Default size is md — do not pass size="sm" for entity chips with descriptions
<ExpandableChip
  label="Elemental Damage"
  category="action"
  tpCost={2}
  description="Adds 1d6 fire damage."
  expanded={isOpen}
  onToggle={handleToggle}
/>

// GridListRow: use expandableChipPropsFromChipData(chip, costLabel)

// RECOMMENDED legacy Chip variants
<Chip variant="default">Default</Chip>
<Chip variant="primary">Primary (selected state)</Chip>

// Category variants (domain-specific, keep using — often on ExpandableChip)
<Chip variant="action" shape="expandable">Action</Chip>
<Chip variant="activation" shape="expandable">Activation</Chip>

// Status variants (for feedback only)
<Chip variant="success">Success</Chip>
<Chip variant="danger">Error</Chip>
<Chip variant="warning">Warning</Chip>

// Removable (pill shape default)
<Chip onRemove={() => {}}>Removable</Chip>

// Sizes
<Chip size="sm">Small</Chip>
<Chip size="md">Medium</Chip>
<Chip size="lg">Large</Chip>
```

**Chips are component-only.** The raw `.chip` / `.chip-*` utility classes were removed in Phase 0.4 — use the `<Chip>` component (with its `variant` and `shape` props) for all chips and badges.

### Creator Summary Panel

Unified sticky sidebar component for all creator tools (power, technique, item, creature).

```tsx
import { CreatorSummaryPanel } from '@/components/creator';

<CreatorSummaryPanel
  title="Power Summary"
  // Cost stat boxes (Energy, TP, Currency)
  costStats={[
    { label: 'Energy Cost', value: 10, icon: <Zap />, color: 'energy' },
    { label: 'Training Points', value: 3, icon: <Target />, color: 'tp' },
  ]}
  // Optional rarity badge
  badge={{ label: 'Rare', className: 'bg-blue-100 text-blue-800' }}
  // Key-value stat rows
  statRows={[
    { label: 'Action', value: 'Basic Action' },
    { label: 'Range', value: '60 ft.' },
  ]}
  // Resource tracking items (with auto-coloring)
  items={[
    { label: 'Ability Points', remaining: 5 },
    { label: 'Skill Points', remaining: -1 }, // Shows as danger
  ]}
  // Quick stats (Health, Energy chips)
  quickStats={[
    { label: 'Health', value: 30, color: 'bg-red-50 text-red-600' },
  ]}
  // Breakdown lists
  breakdowns={[
    { title: 'TP Breakdown', items: ['Part A: +2', 'Part B: +1'] },
    { title: 'Properties', items: [{ label: 'Finesse', detail: 'Lvl 2' }] },
  ]}
>
  {/* Optional children (alerts, etc.) */}
  <Alert variant="info">Draft saved</Alert>
</CreatorSummaryPanel>
```

**Cost Stat Colors:**
| Color | Theme | Use Case |
|-------|-------|----------|
| `energy` | Blue | Energy costs |
| `tp` | Purple | Training Points |
| `health` | Red | Health/damage stats |
| `currency` | Amber | Currency costs |

### Tab Navigation

```tsx
import { TabNavigation } from '@/components/ui';

const tabs = [
  { id: 'powers', label: 'Powers', count: 5 },
  { id: 'techniques', label: 'Techniques', count: 3 },
  { id: 'equipment', label: 'Equipment' },
];

<TabNavigation
  tabs={tabs}
  activeTab="powers"
  onTabChange={(id) => setActiveTab(id)}
  variant="underline" // or "pill"
  size="md" // sm | md | lg
  trailing={advancedToggle} // optional; outside the tablist (TASK-827)
/>
```

`labelMobile` on a tab is the below-`md` label (viewport layout). `trailing` sits under the strip below `md` and in the bar from `md` — do not overlay a sibling button on `.tab-nav-list`. Overflowing underline strips fade the overflowing edge and show a chevron inside that fade (TASK-840); the affordance unmounts when the strip does not overflow. Active tabs scroll inside `.tab-nav-list` only (`scrollDeltaToRevealChild`), never via `scrollIntoView`. Wizard step rails (Legacy `CreatorTabBar`, Guided chapter rail) reuse **`TabNavOverflowScroller`** and the same CSS (TASK-848) — do not fork a second overflow helper.

CSS classes available:
- `.tab-nav`, `.tab-nav-list`, `.tab-nav-trigger`, `.tab-nav-trigger-active`
- `.tab-nav-scroll`, `.tab-nav-scroll-btn`, `.tab-nav-scroll-start`, `.tab-nav-scroll-end`
- `.tab-nav-with-trailing`, `.tab-nav-trailing`
- `.tab-pill-list`, `.tab-pill-trigger`, `.tab-pill-trigger-active`

### Form Inputs

```tsx
import { Input, SearchInput } from '@/components/ui';

<Input
  label="Username"
  placeholder="Enter username"
  error="This field is required"
  helperText="Your unique username"
/>

<SearchInput
  value={search}
  onChange={setSearch}
  placeholder="Search..."
  showClear
  size="md" // sm | md | lg
/>
```

Coarse pointer: `Input` / `Select` / `Textarea` / `SearchInput` use `.touch-tier-standard` (44px min-height, no `min-w` — TASK-830). Fine pointer keeps compact `h-10` (Textarea `min-h-[100px]`). Codex/Library filter rows use `FilterInput` / `FilterNativeSelect` (`FILTER_CONTROL_CLASS` `h-11`), not these primitives. `Input`, `Textarea`, and `Select` share label, error (`role="alert"`), and helper rendering via helpers in `input.tsx` (not re-exported from the ui barrel).

CSS classes available:
- `.search-input-wrapper`, `.search-input`, `.search-input-icon`

`.input-field` was removed (2026-08-13) — it duplicated `<Input>` and had zero call sites.

### Loading States

```tsx
import { Spinner, LoadingState } from '@/components/ui/spinner';

// Simple spinner
<Spinner size="md" variant="primary" />

// Centered loading state
<LoadingState message="Loading data..." size="lg" />

// Full overlay
```

Use the `<Spinner>` / `<LoadingState>` components for spinners (the raw `.loading-spinner` classes were removed in Phase 0.4). `Spinner` variants: `primary`, `white`. One skeleton class remains for placeholders:
- `.skeleton` — pair with your own `h-*` / `rounded-*` utilities. The `.skeleton-text` / `.skeleton-title` / `.skeleton-card` presets were removed (2026-08-13, zero call sites).

### Alerts

```tsx
import { Alert } from '@/components/ui';

<Alert variant="success" title="Success!">
  Your changes have been saved.
</Alert>

<Alert variant="error" title="Error" dismissible onDismiss={() => {}}>
  Something went wrong.
</Alert>
```

Use the `<Alert>` component only — legacy `.alert-*` CSS utilities were removed in Phase 2.1.

### Empty States

```tsx
import { EmptyState } from '@/components/ui';
import { Search } from 'lucide-react';

<EmptyState
  icon={<Search className="w-10 h-10" />}
  title="No results found"
  description="Try adjusting your search or filters"
  action={{
    label: 'Clear filters',
    onClick: () => clearFilters(),
  }}
/>
```

### Modals

```tsx
import { Modal } from '@/components/ui';

<Modal
  isOpen={open}
  onClose={() => setOpen(false)}
  title="Modal Title"
  description="Optional description"
  size="md" // sm | md | lg | xl | 2xl | full
  fullScreenOnMobile // large / complex dialogs
>
  Modal content
</Modal>
```

| Size | Max width | Use for |
|------|-----------|---------|
| `sm` / `md` | max-w-sm / md | Confirms, short prompts |
| `lg` / `xl` / `2xl` | max-w-lg / max-w-2xl / max-w-3xl | Typical forms, selection lists |
| `full` | max-w-6xl | High-complexity admin / multi-section editors |

---

## Typography

### Fonts
- **Body text**: Nunito (`--font-sans` / `font-sans`)
- **Brand / marketing body**: Nunito (`--font-nunito` / `font-nunito` — same face as next/font `--font-nunito-face`)
- **Display/headers**: Nova Flat (`--font-display` / `font-display`)

### Text Colors
Use semantic color tokens for text:
- `text-text-primary` - Main body text
- `text-text-secondary` - Secondary text
- `text-text-muted` - Muted/disabled text
- `text-title` - Title/heading text
- `text-primary-foreground` - Text on primary backgrounds

---

## Spacing & Layout

### Container Sizes
| Size | Class |
|------|-------|
| xs | `max-w-2xl` |
| sm | `max-w-3xl` |
| prose | `max-w-4xl` |
| md | `max-w-5xl` |
| content | `max-w-6xl` |
| lg | `max-w-[var(--container-standard)]` |
| xl | `max-w-[var(--container-wide)] lg:px-24` |
| tool | `max-w-[var(--container-full-tool)]` |
| full | `max-w-none` |

### Standard Padding
- Page container: `px-4 sm:px-6 lg:px-8 py-8`
- Cards: `p-6`
- Modal content: `p-6`
- Modal `footer` slot: inset `px-4 py-3 md:px-6 md:py-4` (do not re-pad Cancel/Confirm rows)

---

## Migration Guide

### Replacing Hardcoded Colors

| Old Pattern | New Pattern |
|-------------|-------------|
| `text-gray-900` | `text-text-primary` |
| `text-gray-600` | `text-text-secondary` |
| `text-gray-500` | `text-text-muted` |
| `bg-white` | `bg-surface` |
| `bg-gray-50` | `bg-surface-secondary` |
| `border-gray-200` | `border-border-light` |
| `border-gray-300` | `border-border` |
| `#053357` | `primary-700` |
| `#0a4a7a` | `primary-600` |
| `#707070` | `border` or `text-muted` |

### Replacing Inline Spinners

```tsx
// Old
<div className="animate-spin rounded-full h-12 w-12 border-4 border-primary-200 border-t-primary-600" />

// New
import { Spinner } from '@/components/ui/spinner';
<Spinner size="lg" />
```

### Using Page Components

```tsx
// Old
<div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
  <h1 className="text-3xl font-bold text-gray-900 mb-8">Page Title</h1>
  ...
</div>

// New
import { PageContainer, PageHeader } from '@/components/ui';

<PageContainer>
  <PageHeader title="Page Title" description="Optional description" />
  ...
</PageContainer>
```

---

## UI organization contracts

Canonical one-component-per-job inventory for shared chrome. Exceptions live in [`ai/DESIGN_INTENT.md`](./ai/DESIGN_INTENT.md).

| UI job | Canonical owner | Contract |
|--------|-----------------|----------|
| Contextual help | `InfoTippy` / `FloatingHelpPanel` | One help surface. Help renders above open modals on an opaque plate. |
| Creator / editor sections | `CollapsibleSection` | `subtitle` stays the description. Expanded: show `subtitle` only. Collapsed: show `subtitle` when present, and `collapsedSummary` on its own line below it when present. If only one is given, show that one. Meta lines wrap (`break-words`). Cost/count chrome sits in `rightSlot`. |
| Non-collapsible sub-lists | `SectionHeader` | Section card is the only frame. |
| Budget remaining / total / overspent | `PointStatus` | Explicit `remaining` vs `spent`. Compact remaining mode uses overspent styling when remaining is negative. |
| Section EN / TP / IP / Currency contribution | `SectionCostBadge` | Header cost badge; do not invent a second counter. |
| Creator ± steppers | `ValueStepper` (`QuantitySelector` for quantities) | Buttons surround the player-read value. Stored rank/level is a quiet caption when different. |
| Dialogs | `Modal` + `UnifiedSelectionModalFooter` | Close sits in the title row. `UnifiedSelectionModal` owns footer padding and the scroll-edge hairline (`useScrollContainerEdges`). Other modals keep the default footer inset. |

### Allocation-tile contract (docs only)

One unified tile will cover ability, defense, and creature speed allocation. The card is short and centered, sized to the real column width (not a square). The stepper wraps the player-read value; stored level/rank is a quiet caption when different.

PR A2 documents this contract only. The first M5 creator PR that uses allocation tiles builds the tile, migrates then-current callers, and deletes replaced local markup in the same PR. `sheet-large-stat-block.tsx` stays for the Character Sheet header glance job.

### UI acceptance checklist (Architecture Discovery §11A)

Every UI PR that touches shared components or creators must pass:

1. **One component per repeated job** — no new local variant, card, or counter.
2. **Show the value the player reads** — steppers wrap the effective value; stored rank/level is a quiet caption; derived from one rules helper.
3. **Bound each iteration** — state the task, real column width, short/long names, edge states, and stop condition before coding.
4. **Assign overlay and spacing ownership** — help tested over card, sticky header, and open modal; modal footer tested on short, long, and filtered lists.
5. **Give each visual element a job** — single frame, single counter, single toggle; no untouched-draft error noise.
6. **Change the pattern across consumers** — grep callers and imitations; classify each as shared, a justified `DESIGN_INTENT.md` exception, or a duplicate to retire.
7. **Verify before owner review** — exercise the primary flow and at least one neighboring consumer with behavioral tests and real-width checks.

## Additional Shared Components

These components are used across multiple pages and should be imported rather than reimplemented.

| Component | Import | Purpose |
|-----------|--------|---------|
| `ErrorBoundary` | `@/components/patterns/chrome/error-boundary` | Catches rendering errors, shows retry UI |
| `EditSectionToggle` | `@/components/patterns/chrome/edit-section-toggle` | Color-coded pencil icon (normal/has-points/over-budget) |
| Sheet Edit / Temp Modifier | `SheetActionToolbar` + `EditSectionToggle` / `TempModifierToggle` (ADR-0006 / TASK-782) | Exclusive sheet modes; per-section/per-stat open-close. Temp icon: none = blue, + = gold, − = danger |
| `SelectionToggle` | `@/components/patterns/select/selection-toggle` | + → ✓ toggle for adding items in modals |
| `EquipToggle` | `@/components/patterns/select/equip-toggle` | Equipment equipped/unequipped toggle |
| `InnateToggle` | `@/components/patterns/select/innate-toggle` | Innate power toggle |
| `HealthEnergyAllocator` | `@/components/creator/health-energy-allocator` | Health/Energy pool allocation (PointStatus + steppers; HP/EN only when compact) |
| `CreatorSummaryPanel` | `@/components/creator/creator-summary-panel` | Cost/point summary in creators |
| `RecoveryModal` | `@/components/character-sheet/recovery-modal` | Full/partial recovery dialog |
| `RollLog` | `@/components/rolls` | Dice roll history; C4 `.floating-dock-bottom-right` (TASK-837) |
| `SheetActionToolbar` | `@/components/character-sheet/sheet-action-toolbar` | Sheet actions; C4 `.sheet-mobile-action-dock` below md, top-right from md (TASK-837) |
| `TabSummarySection` | `@/components/patterns/chrome/tab-summary-section` | Color-coded solid summary bar for tabs (no gradient fills) |
| `PoweredMartialSlider` | `@/components/patterns/select/powered-martial-slider` | Power/martial proficiency allocation slider |

## Best Practices

1. **Use semantic tokens** instead of hardcoded colors (see Color Migration Guide above)
2. **Import primitives from `@/components/ui` and shared patterns from `@/components/patterns`**
3. **Use CSS utility classes** from globals.css for consistent styling
4. **Prefer Lucide icons** over inline SVGs
5. **Follow the component patterns** established in this guide
6. **Wrap `React.memo`** around list item components (GridListRow, SkillRow already wrapped)
7. **Use `ErrorBoundary`** around sections that may fail independently
8. **Use `apiFetch`** from `@/lib/api-client` instead of raw `fetch` in services

---

## Color Palette Summary (Figma Reference)

| Role | Color | Token |
|------|-------|-------|
| Primary buttons | #053357 | `primary-700` |
| Text on dark | #F9F9F9 | `primary-foreground` |
| Paragraph text | #091D2D | `text-primary` |
| Borders/dividers | #707070 | `border` |
| Titles | #5A5645 | `title` |
| Utility buttons | #4584B6 | `utility-300` |
| Side sections | #302E33 | `neutral-900` |
| Gold accent | #C79956 | `accent-gold` |
| Bronze accent | #D99735 | `accent-400` |
| Deep red | #570705 | `danger-dark` |
| Deep green | #055745 | `success-dark` |
