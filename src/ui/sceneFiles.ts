const file = (name: string) => `${import.meta.env.BASE_URL}scene/${name}.webp`;

/** Drawn by scripts/bake.mjs. `still` is the finished picture, for small images and while the live one loads. */
export const SCENE_FILES = { city: file('city'), mask: file('city-mask'), boat: file('boat'), still: file('still') };
