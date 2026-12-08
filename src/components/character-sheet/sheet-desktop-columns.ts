/**
 * Sheet body columns (86e3jvv37 / C5).
 *
 * Skills | Archetype | Library used to become `1fr 1fr 2fr` at `lg` (1024).
 * Each side track was then about a quarter of the tool container, so from
 * 1024 through 1440 the Weapons name cell collapsed (measured 38px at 1440)
 * and the Skills Bonus column was clipped. 1920 was fine because the name
 * cell was about 100px.
 *
 * Three columns start at `xl` (1280), and only with minimum tracks that keep
 * a 100px weapon name and the Bonus column inside the card. Below that the
 * sections stack. The tool container is `--container-full-tool` (1600px)
 * with `lg:px-8`.
 */

export const SHEET_DESKTOP_GRID_CLASSNAME =
  'md:grid md:snap-none md:grid-cols-1 md:items-start md:overflow-visible md:pb-0 xl:grid-cols-[minmax(22.5rem,1fr)_minmax(22.5rem,1fr)_minmax(26rem,2fr)]';
