import type { BuildMenuName, FighterKind, Resource } from '../sim/defs';

/** Fluent Emoji by Microsoft, MIT licence. Gold, clay, copper, wood and some of the soldiers are my own drawings. */
export const ICONS_PAGE = 'https://github.com/microsoft/fluentui-emoji';
const icon = (name: string) => `${import.meta.env.BASE_URL}icons/${name}.svg`;
export const iconUrl = (resource: Resource) => icon(resource);
export const peopleIconUrl = (kind: FighterKind) => icon(kind);
export const menuIconUrl = (menu: BuildMenuName) => icon(`ui-${menu}`);
export const skyIconUrl = (name: 'sun' | 'moon' | 'rain' | 'winter' | 'summer' | 'autumn') => icon(`ui-${name}`);
export const anyIconUrl = icon;
