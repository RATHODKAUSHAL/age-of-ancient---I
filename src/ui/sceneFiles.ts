const file = (name: string) => `${import.meta.env.BASE_URL}scene/${name}.webp`;

/** The harbour at sunset. `motion` says what moves in it: red is water, green sways in the wind, blue is how near it is. */
export const SCENE_FILES = { art: file('harbour'), motion: file('harbour-motion') };
