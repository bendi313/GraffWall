import type { Plateforme } from "@graff-wall/engine";

/** Le moteur de dessin dans la page. */
export const plateformeNavigateur: Plateforme = {
  creerCanvas: (l, h) => {
    const c = document.createElement("canvas");
    c.width = l;
    c.height = h;
    return c;
  },
  creerChemin: (d) => new Path2D(d),
};
