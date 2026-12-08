/**
 * Sheet header grid (86e3jvv3j / C5).
 *
 * Identity | vitals | resources used to switch to three columns at `lg` (1024).
 * At that width the tool container leaves too little room for Health/Energy
 * steppers and the Action Points column stretches to an empty tower.
 *
 * Three columns start at `xl` (1280), matching the sheet body (86e3jvv37).
 * From `md` through `lg`, identity and resources share the top row and vitals
 * span full width with four compact tiles across.
 */

export const SHEET_HEADER_GRID_CLASSNAME =
  'grid min-w-0 grid-cols-1 items-stretch gap-4 md:grid-cols-2 md:items-start md:gap-5 xl:grid-cols-[minmax(0,1.5fr)_auto_minmax(16rem,1.1fr)] xl:items-center xl:gap-6';

/** Left cell of the shared row from `md` through `lg` (1024). Column 1 of the `xl` row. */
export const SHEET_HEADER_IDENTITY_CLASSNAME =
  'min-w-0 md:col-start-1 md:row-start-1 xl:col-start-1';

/**
 * Right cell of that same row. Explicit lines: a full-width vitals span does not
 * leave this cell empty beside identity (86e3jvv3j). Column 3 on the `xl` row.
 */
export const SHEET_HEADER_RESOURCES_CLASSNAME =
  'min-w-0 md:col-start-2 md:row-start-1 xl:col-start-3 xl:row-start-1';

/** Full width under identity | resources until `xl`, then the middle column of one row. */
export const SHEET_HEADER_STATS_WRAP_CLASSNAME =
  'flex min-w-0 justify-center md:col-span-2 md:col-start-1 md:row-start-2 xl:col-span-1 xl:col-start-2 xl:row-start-1';

/** Four vitals: 2×2 on phones, four-across when the cluster is full-width, 2×2 in the middle column. */
export function sheetHeaderVitalGridClass(vitalCount: number): string {
  if (vitalCount >= 4) {
    return 'grid w-max max-w-full grid-cols-2 gap-2 md:grid-cols-4 md:gap-2.5 xl:grid-cols-2';
  }
  if (vitalCount === 3) {
    return 'grid w-max max-w-full grid-cols-2 gap-2 sm:grid-cols-3 md:gap-2.5';
  }
  return 'grid w-max max-w-full grid-cols-2 gap-2 md:gap-2.5';
}
