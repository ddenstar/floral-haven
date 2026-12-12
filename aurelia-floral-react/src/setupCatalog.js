import { IMAGES } from "./imageCatalog";

export const SETUPS = [
  { id: "garden-aisle", type: "decor", title: "Garden Aisle", details: "Romantic aisle florals with soft seasonal color.", image: IMAGES.spring },
  { id: "rose-table", type: "decor", title: "Rose Table", details: "An intimate tablescape of roses and candlelight.", image: IMAGES.roseClose },
  { id: "colorful-celebration", type: "event", title: "Colorful Celebration", details: "Bright arrangements for joyful gatherings.", image: IMAGES.colorful },
  { id: "pastel-reception", type: "event", title: "Pastel Reception", details: "Blush, peach, and cream florals for receptions.", image: IMAGES.coral }
];

export const decorSetups = SETUPS.filter((setup) => setup.type === "decor");
export const eventSetups = SETUPS.filter((setup) => setup.type === "event");

export const setupById = new Map(SETUPS.map((setup) => [setup.id, setup]));
