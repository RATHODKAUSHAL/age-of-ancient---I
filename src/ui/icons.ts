import type { FighterKind, Resource } from '../sim/defs';

/** Fluent Emoji by Microsoft, MIT licence. */
export const ICONS_PAGE = 'https://github.com/microsoft/fluentui-emoji';
export const iconUrl = (resource: Resource) => `${import.meta.env.BASE_URL}icons/${resource}.svg`;
export const peopleIconUrl = (kind: FighterKind) => `${import.meta.env.BASE_URL}icons/${kind}.svg`;
