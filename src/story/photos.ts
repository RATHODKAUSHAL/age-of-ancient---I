import type { Resource } from '../sim/defs';

/**
 * Photographs from Wikimedia Commons, made smaller and, for the symbols, cropped.
 * Their licences require the author and licence to be shown, so keep both when adding one.
 */
export interface Credit {
  alt: string;
  title: string;
  author: string;
  licence: string;
  licenceUrl: string | null;
  page: string;
}
export interface Photo extends Credit {
  width: number;
  height: number;
}

export const PHOTOS = {
  "map": {
    "alt": "Map of the Indus civilisation at its height, about 2600 to 1900 BCE",
    "title": "Indus Valley Civilization, Mature Phase (2600-1900 BCE)",
    "author": "Avantiputra7",
    "licence": "CC BY-SA 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "page": "https://commons.wikimedia.org/wiki/File:Indus_Valley_Civilization,_Mature_Phase_(2600-1900_BCE).png",
    "width": 900,
    "height": 733
  },
  "city": {
    "alt": "The Great Bath at Mohenjo-daro, with the mound behind it",
    "title": "Mohenjo-daro",
    "author": "Saqib Qayyum",
    "licence": "CC BY-SA 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "page": "https://commons.wikimedia.org/wiki/File:Mohenjo-daro.jpg",
    "width": 900,
    "height": 675
  },
  "street": {
    "alt": "Foundations of houses in the lower town of Lothal",
    "title": "Lothal - lower town",
    "author": "Bernard Gagnon",
    "licence": "CC BY-SA 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "page": "https://commons.wikimedia.org/wiki/File:Lothal_-_lower_town.jpg",
    "width": 900,
    "height": 600
  },
  "ruins": {
    "alt": "Walls and lanes of Mohenjo-daro at dusk",
    "title": "Moen Jo Daro (The Mond of the Deads)",
    "author": "Gaffar772",
    "licence": "CC BY-SA 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "page": "https://commons.wikimedia.org/wiki/File:Moen_Jo_Daro_(The_Mond_of_the_Deads).jpg",
    "width": 900,
    "height": 506
  },
  "bath": {
    "alt": "Looking down into the Great Bath of Mohenjo-daro",
    "title": "Great bath view Mohenjodaro",
    "author": "Saqib Qayyum",
    "licence": "CC BY-SA 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "page": "https://commons.wikimedia.org/wiki/File:Great_bath_view_Mohenjodaro.JPG",
    "width": 900,
    "height": 675
  },
  "bathroom": {
    "alt": "Remains of a brick bathroom at Lothal",
    "title": "Lothal - bathroom structure",
    "author": "Bernard Gagnon",
    "licence": "CC BY-SA 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "page": "https://commons.wikimedia.org/wiki/File:Lothal_-_bathroom_structure.jpg",
    "width": 900,
    "height": 600
  },
  "well": {
    "alt": "A brick-lined well at Lothal",
    "title": "Lothal - ancient well",
    "author": "Bernard Gagnon",
    "licence": "CC BY-SA 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "page": "https://commons.wikimedia.org/wiki/File:Lothal_-_ancient_well.jpg",
    "width": 900,
    "height": 600
  },
  "drain": {
    "alt": "Brick drains at Lothal",
    "title": "The drainage system at Lothal 2",
    "author": "Abhilashdvbk",
    "licence": "CC BY-SA 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "page": "https://commons.wikimedia.org/wiki/File:The_drainage_system_at_Lothal_2.JPG",
    "width": 900,
    "height": 675
  },
  "granary": {
    "alt": "The building called the Granary, at Harappa",
    "title": "View of Granary and Great Hall on Mound F - Archaeological site of Harappa",
    "author": "Muhammad Bin Naveed",
    "licence": "CC BY-SA 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "page": "https://commons.wikimedia.org/wiki/File:View_of_Granary_and_Great_Hall_on_Mound_F_-_Archaeological_site_of_Harappa.jpg",
    "width": 900,
    "height": 675
  },
  "priest": {
    "alt": "The \"Priest-King\", a small stone figure from Mohenjo-daro",
    "title": "Mohenjo-daro Priesterkönig",
    "author": "Mamoon Mengal",
    "licence": "CC BY-SA 1.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/1.0",
    "page": "https://commons.wikimedia.org/wiki/File:Mohenjo-daro_Priesterk%C3%B6nig.jpeg",
    "width": 584,
    "height": 754
  },
  "dancer": {
    "alt": "The \"Dancing Girl\", a bronze figure from Mohenjo-daro",
    "title": "Dancing girl of Mohenjo-daro",
    "author": "Gary Todd",
    "licence": "CC0",
    "licenceUrl": "http://creativecommons.org/publicdomain/zero/1.0/deed.en",
    "page": "https://commons.wikimedia.org/wiki/File:Dancing_girl_of_Mohenjo-daro.jpg",
    "width": 578,
    "height": 900
  },
  "figurine": {
    "alt": "A clay figure of a woman from Mohenjo-daro, with a tall headdress and necklaces",
    "title": "Picture of original Godess",
    "author": "Quratulain",
    "licence": "CC BY-SA 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "page": "https://commons.wikimedia.org/wiki/File:Picture_of_original_Godess.jpg",
    "width": 731,
    "height": 900
  },
  "beads": {
    "alt": "Long carnelian and terracotta beads from Mohenjo-daro",
    "title": "Harappan carnelian and terracotta beads - Mohenjo-daro",
    "author": "Zunkir",
    "licence": "CC BY-SA 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "page": "https://commons.wikimedia.org/wiki/File:Harappan_carnelian_and_terracotta_beads_-_Mohenjo-daro.jpg",
    "width": 900,
    "height": 663
  },
  "bangles": {
    "alt": "Bangles cut from sea shell",
    "title": "Harappan shell bangles - BM",
    "author": "Zunkir",
    "licence": "CC BY-SA 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "page": "https://commons.wikimedia.org/wiki/File:Harappan_shell_bangles_-_BM.jpg",
    "width": 573,
    "height": 900
  },
  "weights": {
    "alt": "Harappan stone weights and a balance",
    "title": "Harappan (Indus Valley) Balance & Weights",
    "author": "Gary Todd",
    "licence": "CC0",
    "licenceUrl": "http://creativecommons.org/publicdomain/zero/1.0/deed.en",
    "page": "https://commons.wikimedia.org/wiki/File:Harappan_(Indus_Valley)_Balance_%26_Weights.jpg",
    "width": 900,
    "height": 675
  },
  "seal": {
    "alt": "A stamp seal with a one-horned animal, and its modern impression",
    "title": "Stamp seal and modern impression- unicorn and incense burner (?) MET DP23101 (cropped)",
    "author": "The Metropolitan Museum of Art",
    "licence": "CC0",
    "licenceUrl": "http://creativecommons.org/publicdomain/zero/1.0/deed.en",
    "page": "https://commons.wikimedia.org/wiki/File:Stamp_seal_and_modern_impression-_unicorn_and_incense_burner_(%3F)_MET_DP23101_(cropped).jpg",
    "width": 900,
    "height": 453
  },
  "pashupati": {
    "alt": "The \"Pashupati\" seal: a horned figure sitting among animals",
    "title": "Shiva Pashupati",
    "author": "Unknown photographer",
    "licence": "Public domain",
    "licenceUrl": null,
    "page": "https://commons.wikimedia.org/wiki/File:Shiva_Pashupati.jpg",
    "width": 894,
    "height": 900
  },
  "cart": {
    "alt": "A small bronze figure of a driver with his ox cart",
    "title": "Coach driver Indus 01",
    "author": "Miya.m",
    "licence": "CC BY-SA 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "page": "https://commons.wikimedia.org/wiki/File:Coach_driver_Indus_01.jpg",
    "width": 900,
    "height": 711
  },
  "toy": {
    "alt": "A clay toy on wheels, with a ram's head",
    "title": "Oiseau a tete de belier monte sur roues Indus Guimet",
    "author": "Zunkir",
    "licence": "CC BY-SA 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "page": "https://commons.wikimedia.org/wiki/File:Oiseau_a_tete_de_belier_monte_sur_roues_Indus_Guimet.jpg",
    "width": 873,
    "height": 900
  },
  "dice": {
    "alt": "A die from Mohenjo-daro",
    "title": "Dice Mohenjodaro EAMd25",
    "author": "Zunkir",
    "licence": "CC BY-SA 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "page": "https://commons.wikimedia.org/wiki/File:Dice_Mohenjodaro_EAMd25.jpg",
    "width": 900,
    "height": 812
  },
  "boat": {
    "alt": "A model of a Mohenjo-daro seal that shows a boat",
    "title": "Disha Kaka Boat with Direction Finding Birds, model of Mohenjo-Daro seal, 3000 BCE",
    "author": "Gary Todd",
    "licence": "CC0",
    "licenceUrl": "http://creativecommons.org/publicdomain/zero/1.0/deed.en",
    "page": "https://commons.wikimedia.org/wiki/File:Disha_Kaka_Boat_with_Direction_Finding_Birds,_model_of_Mohenjo-Daro_seal,_3000_BCE.jpg",
    "width": 900,
    "height": 479
  },
  "vessel": {
    "alt": "A painted Harappan pot",
    "title": "Ceremonial Vessel LACMA AC1997.93.1",
    "author": "Los Angeles County Museum of Art",
    "licence": "Public domain",
    "licenceUrl": null,
    "page": "https://commons.wikimedia.org/wiki/File:Ceremonial_Vessel_LACMA_AC1997.93.1.jpg",
    "width": 627,
    "height": 850
  },
  "kiln": {
    "alt": "A pottery kiln at Lothal",
    "title": "Pot furnace lothal",
    "author": "Prof Ranga Sai",
    "licence": "CC BY-SA 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "page": "https://commons.wikimedia.org/wiki/File:Pot_furnace_lothal.jpg",
    "width": 900,
    "height": 506
  },
  "dock": {
    "alt": "The great brick basin at Lothal",
    "title": "Dock at lothal",
    "author": "Orissa8",
    "licence": "CC BY-SA 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "page": "https://commons.wikimedia.org/wiki/File:Dock_at_lothal.JPG",
    "width": 900,
    "height": 600
  },
  "dholavira": {
    "alt": "Stone walls and a reservoir at Dholavira",
    "title": "DHOLAVIRA SITE (24)",
    "author": "Lalit Gajjer",
    "licence": "CC BY-SA 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "page": "https://commons.wikimedia.org/wiki/File:DHOLAVIRA_SITE_(24).jpg",
    "width": 900,
    "height": 600
  },
  "late": {
    "alt": "Painted jars from Cemetery H at Harappa, from the late period",
    "title": "Cemetery H Pottery",
    "author": "Avantiputra7",
    "licence": "CC BY-SA 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "page": "https://commons.wikimedia.org/wiki/File:Cemetery_H_Pottery.png",
    "width": 900,
    "height": 551
  },
  "harvest": {
    "alt": "Harvesting wheat by hand in Madhya Pradesh, India, today",
    "title": "Woman harvesting wheat, Raisen district, Madhya Pradesh, India ggia version",
    "author": "Yann Forget",
    "licence": "CC BY-SA 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "page": "https://commons.wikimedia.org/wiki/File:Woman_harvesting_wheat,_Raisen_district,_Madhya_Pradesh,_India_ggia_version.jpg",
    "width": 900,
    "height": 630
  },
  "script": {
    "alt": "The ten large signs found by the north gate of Dholavira",
    "title": "The 'Ten Indus Scripts' discovered near the northern gateway of the Dholavira citadel",
    "author": "Siyajkak",
    "licence": "CC BY-SA 3.0",
    "licenceUrl": "http://creativecommons.org/licenses/by-sa/3.0/",
    "page": "https://commons.wikimedia.org/wiki/File:The_%27Ten_Indus_Scripts%27_discovered_near_the_northern_gateway_of_the_Dholavira_citadel.jpg",
    "width": 549,
    "height": 173
  }
} satisfies Record<string, Photo>;
export type PhotoName = keyof typeof PHOTOS;

/** Where the symbol of each material was cropped from. */
export const ICON_CREDITS: Record<Resource, Credit> = {
  "food": {
    "alt": "",
    "title": "Wheatberries",
    "author": "zandland",
    "licence": "CC BY-SA 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "page": "https://commons.wikimedia.org/wiki/File:Wheatberries.jpg"
  },
  "wood": {
    "alt": "",
    "title": "Mexico logs",
    "author": "Oregon State University",
    "licence": "CC BY-SA 2.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/2.0",
    "page": "https://commons.wikimedia.org/wiki/File:Mexico_logs.jpg"
  },
  "stone": {
    "alt": "",
    "title": "Cobbles Nash Point",
    "author": "Wilson44691",
    "licence": "CC0",
    "licenceUrl": "http://creativecommons.org/publicdomain/zero/1.0/deed.en",
    "page": "https://commons.wikimedia.org/wiki/File:Cobbles_Nash_Point.jpg"
  },
  "clay": {
    "alt": "",
    "title": "Boulder clay cliff south of Withernsea (geograph 6054962)",
    "author": "Hugh Venables",
    "licence": "CC BY-SA 2.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/2.0",
    "page": "https://commons.wikimedia.org/wiki/File:Boulder_clay_cliff_south_of_Withernsea_(geograph_6054962).jpg"
  },
  "bricks": {
    "alt": "",
    "title": "A block of fired bricks",
    "author": "Sabina Bajracharya",
    "licence": "CC BY-SA 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "page": "https://commons.wikimedia.org/wiki/File:A_block_of_fired_bricks.jpg"
  },
  "pottery": {
    "alt": "",
    "title": "Ceremonial Vessel LACMA AC1997.93.1",
    "author": "Los Angeles County Museum of Art",
    "licence": "Public domain",
    "licenceUrl": null,
    "page": "https://commons.wikimedia.org/wiki/File:Ceremonial_Vessel_LACMA_AC1997.93.1.jpg"
  },
  "copper": {
    "alt": "",
    "title": "Native Copper from the Keweenaw Peninsula Michigan",
    "author": "John Mortimore",
    "licence": "CC BY-SA 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "page": "https://commons.wikimedia.org/wiki/File:Native_Copper_from_the_Keweenaw_Peninsula_Michigan.jpg"
  }
};

export const photoUrl = (name: PhotoName) => `${import.meta.env.BASE_URL}photos/${name}.webp`;
export const iconUrl = (resource: Resource) => `${import.meta.env.BASE_URL}photos/icon-${resource}.webp`;
