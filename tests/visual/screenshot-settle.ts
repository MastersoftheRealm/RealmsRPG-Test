import type { Locator, Page } from '@playwright/test';

/** next-themes has hydrated once the toggle shows the resolved theme name. */
export const STYLEGUIDE_THEME_TOGGLE = /^Toggle theme \((light|dark)\)$/;

/** CSS injected before mobile styleguide captures (empty toast portal safe-area flake). */
export const HIDE_SCREENSHOT_CHROME_CSS = `
  [aria-label="Notifications"] {
    display: none !important;
  }
  vercel-live-feedback,
  iframe[src*="vercel"] {
    display: none !important;
  }
`;

/** Mobile full-page styleguide height when the Category chip row matches the Linux baseline PNG. */
export const STYLEGUIDE_MOBILE_BASELINE_SCROLL_HEIGHT = 10_763;

/** Extra page height when Category loses Duration on the first line (one chip row + gap-3). */
export const STYLEGUIDE_CATEGORY_WRAP_EXTRA_HEIGHT_PX = 42;

/**
 * Returns true when Duration shares the first Category line with Action (committed baseline).
 */
export function isStyleguideCategoryRowBaselineLayout(
  durationTop: number,
  actionTop: number,
  sameLineEpsilonPx = 8,
): boolean {
  return Math.abs(durationTop - actionTop) <= sameLineEpsilonPx;
}

/**
 * Returns true when the Category row wrapped (Duration dropped to its own line).
 */
export function isStyleguideCategoryRowWrappedLayout(
  durationTop: number,
  actionTop: number,
  wrappedLineEpsilonPx = 20,
): boolean {
  return durationTop - actionTop >= wrappedLineEpsilonPx;
}

/**
 * Returns true when the last \`requiredStable\` height samples are identical.
 * Used to end polling before full-page screenshots (styleguide mobile flake).
 */
export function isDocumentHeightSettled(samples: number[], requiredStable = 3): boolean {
  if (samples.length < requiredStable) return false;
  const tail = samples.slice(-requiredStable);
  const height = tail[0];
  return tail.every((value) => value === height);
}

export async function readDocumentScrollHeight(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollHeight);
}

export async function waitForStableDocumentHeight(
  page: Page,
  options?: { requiredStable?: number; intervalMs?: number; timeoutMs?: number },
): Promise<number> {
  const requiredStable = options?.requiredStable ?? 3;
  const intervalMs = options?.intervalMs ?? 100;
  const timeoutMs = options?.timeoutMs ?? 8_000;
  const samples: number[] = [];
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    samples.push(await readDocumentScrollHeight(page));
    if (isDocumentHeightSettled(samples, requiredStable)) {
      const settled = samples[samples.length - 1];
      if (settled === undefined) {
        throw new Error('No height samples collected');
      }
      return settled;
    }
    await page.waitForTimeout(intervalMs);
  }

  throw new Error(
    `Document height did not settle within ${timeoutMs}ms (samples: ${samples.join(', ')})`,
  );
}

/** Masks fixed portals that can extend mobile full-page capture height. */
export function styleguideMobileScreenshotMasks(page: Page): Locator[] {
  return [page.locator('[aria-label="Notifications"]')];
}

function styleguideCategoryChip(page: Page, label: string): Locator {
  const chipsSection = page.locator('section', {
    has: page.getByRole('heading', { name: 'Chips', exact: true }),
  });
  const categoryRow = chipsSection
    .locator('.flex.flex-col.gap-2')
    .filter({ has: page.getByText('Category', { exact: true }) });
  const firstCategoryLine = categoryRow.locator(':scope > div > div').first();
  return firstCategoryLine.getByText(label, { exact: true });
}

/** Mobile styleguide font wait. A hung woff2 must fail here, not at the 60s test timeout. */
const STYLEGUIDE_CHIP_FONT_TIMEOUT_MS = 4_000;
const STYLEGUIDE_CHIP_FONT_POLL_MS = 50;

type ChipFontFace = { family: string; weight: string; status: string };

type ChipFontProbe = {
  loaded: boolean;
  failed: boolean;
  status: string;
  check: boolean | string;
  spec: string;
  fontFamily: string;
  fontWeight: string;
  faces: ChipFontFace[];
};

/**
 * Wait until a FontFace for the Category chip's computed family and weight has
 * status "loaded". `document.fonts.check` is true for an unknown or errored
 * family, so it is reported and never used as the pass condition. A matching
 * face that has already failed throws immediately.
 */
async function waitForStyleguideChipFont(page: Page): Promise<void> {
  const chip = styleguideCategoryChip(page, 'Action');
  await chip.waitFor({ state: 'visible', timeout: 5_000 });
  const deadline = Date.now() + STYLEGUIDE_CHIP_FONT_TIMEOUT_MS;
  let probe: ChipFontProbe | undefined;

  while (Date.now() < deadline) {
    probe = await readChipFontProbe(chip);
    if (probe.loaded) return;
    if (probe.failed) {
      throw new Error(formatChipFontFailure('Styleguide chip font failed to load.', probe));
    }
    await page.waitForTimeout(STYLEGUIDE_CHIP_FONT_POLL_MS);
  }

  probe = probe ?? (await readChipFontProbe(chip));
  throw new Error(
    formatChipFontFailure(
      `Styleguide chip font was not loaded within ${STYLEGUIDE_CHIP_FONT_TIMEOUT_MS}ms.`,
      probe,
    ),
  );
}

async function readChipFontProbe(chip: Locator): Promise<ChipFontProbe> {
  return chip.evaluate((element) => {
    function firstFamily(fontFamily: string): string {
      const quoted = fontFamily.match(/^\s*(?:"([^"]*)"|'([^']*)'|([^,]*))/);
      return (quoted?.[1] ?? quoted?.[2] ?? quoted?.[3] ?? '').trim();
    }

    function normalizeFamily(value: string): string {
      return value.trim().replace(/^["']|["']$/g, '').trim().toLowerCase();
    }

    function weightMatches(faceWeight: string, computed: string): boolean {
      const target = Number(computed);
      if (!Number.isFinite(target)) return faceWeight.trim() === computed.trim();
      const parts = faceWeight.trim().split(/\s+/).map(Number);
      if (parts.length === 1 && Number.isFinite(parts[0])) return parts[0] === target;
      const start = parts[0];
      const end = parts[1];
      if (
        parts.length === 2 &&
        start !== undefined &&
        end !== undefined &&
        Number.isFinite(start) &&
        Number.isFinite(end)
      ) {
        return target >= start && target <= end;
      }
      return false;
    }

    const style = getComputedStyle(element);
    const family = firstFamily(style.fontFamily);
    const spec = `${style.fontWeight} ${style.fontSize} "${family}"`;
    let check: boolean | string;
    try {
      check = document.fonts.check(spec);
    } catch (err) {
      check = err instanceof Error ? err.message : String(err);
    }

    const faces: ChipFontFace[] = [];
    document.fonts.forEach((face) => {
      faces.push({ family: face.family, weight: face.weight, status: face.status });
    });

    const wanted = normalizeFamily(family);
    const matching = faces.filter(
      (face) => normalizeFamily(face.family) === wanted && weightMatches(face.weight, style.fontWeight),
    );
    const loaded = matching.some((face) => face.status === 'loaded');
    const loading = matching.some((face) => face.status === 'loading');
    const failed = !loaded && !loading && matching.some((face) => face.status === 'error');

    return {
      loaded,
      failed,
      status: document.fonts.status,
      check,
      spec,
      fontFamily: style.fontFamily,
      fontWeight: style.fontWeight,
      faces,
    };
  });
}

function formatChipFontFailure(reason: string, probe: ChipFontProbe): string {
  const faces = probe.faces.map((face) => `${face.family} | ${face.weight} | ${face.status}`);
  return [
    reason,
    `document.fonts.status: ${probe.status}`,
    `document.fonts.check(${JSON.stringify(probe.spec)}): ${probe.check}`,
    `chip font-family: ${probe.fontFamily}`,
    `chip font-weight: ${probe.fontWeight}`,
    'FontFace:',
    ...(faces.length > 0 ? faces : ['(none)']),
  ].join('\n');
}

/**
 * Chips › Category row must match the committed mobile baseline (Duration on line 1).
 */
export async function assertStyleguideCategoryRowBaseline(page: Page): Promise<void> {
  const action = styleguideCategoryChip(page, 'Action');
  const duration = styleguideCategoryChip(page, 'Duration');

  const [actionBox, durationBox] = await Promise.all([
    action.boundingBox(),
    duration.boundingBox(),
  ]);
  if (!actionBox || !durationBox) {
    throw new Error('Styleguide Category row chips missing bounding box');
  }
  if (!isStyleguideCategoryRowBaselineLayout(durationBox.y, actionBox.y)) {
    throw new Error(
      `Category row wrapped: Duration top ${durationBox.y} vs Action top ${actionBox.y} (expected same line)`,
    );
  }
}

/**
 * Settle layout after navigation: webfonts, styleguide theme hydration, and a stable
 * document height. Mobile styleguide skips the short fixed settle for other routes.
 */
export async function prepareDeterministicScreenshotPage(
  page: Page,
  pageDef: { name: string; path: string },
  viewportName: string,
): Promise<void> {
  const mobileStyleguide = pageDef.name === 'styleguide' && viewportName === 'mobile';
  // fonts.ready can already be fulfilled while the chip is still on the fallback,
  // and it never times out. The mobile styleguide path waits on the FontFace instead.
  if (!mobileStyleguide) {
    await page.evaluate(() => (document as Document).fonts?.ready);
  }

  if (pageDef.name === 'styleguide') {
    await page
      .getByRole('button', { name: STYLEGUIDE_THEME_TOGGLE })
      .waitFor({ state: 'visible', timeout: 15_000 });

    if (mobileStyleguide) {
      await page
        .locator('[aria-label="Notifications"]')
        .waitFor({ state: 'attached', timeout: 5_000 })
        .catch(() => {});
      await page.addStyleTag({ content: HIDE_SCREENSHOT_CHROME_CSS });
      await waitForStyleguideChipFont(page);
      await waitForStableDocumentHeight(page);
      await assertStyleguideCategoryRowBaseline(page);
      return;
    }

    await page.waitForTimeout(350);
    return;
  }

  await page.waitForTimeout(350);
}
