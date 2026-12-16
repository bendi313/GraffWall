// Caméra : quelle partie du mur est à l'écran, et à quel zoom.
// (x, y) = point du mur en haut à gauche de l'écran ; zoom = pixels d'écran par pixel du mur.

export class Camera {
  x = 0;
  y = 0;
  zoom = 0.1;
  zoomMin = 0.05;
  zoomMax = 4;
  largeurEcran = 1;
  hauteurEcran = 1;

  constructor(
    readonly largeurMur: number,
    readonly hauteurMur: number,
  ) {}

  versMonde(sx: number, sy: number): { x: number; y: number } {
    return { x: this.x + sx / this.zoom, y: this.y + sy / this.zoom };
  }

  versEcran(wx: number, wy: number): { x: number; y: number } {
    return { x: (wx - this.x) * this.zoom, y: (wy - this.y) * this.zoom };
  }

  /** Recalcule le zoom minimal (tout le mur visible) quand l'écran change de taille. */
  redimensionner(largeur: number, hauteur: number): void {
    this.largeurEcran = largeur;
    this.hauteurEcran = hauteur;
    this.zoomMin = Math.min(largeur / this.largeurMur, hauteur / this.hauteurMur) * 0.9;
    this.borner();
  }

  /** Zoome d'un facteur en gardant fixe le point d'écran (sx, sy). */
  zoomerVers(facteur: number, sx: number, sy: number, zoomMin = this.zoomMin): void {
    const avant = this.versMonde(sx, sy);
    this.zoom = Math.max(zoomMin, Math.min(this.zoomMax, this.zoom * facteur));
    this.x = avant.x - sx / this.zoom;
    this.y = avant.y - sy / this.zoom;
    this.borner();
  }

  deplacer(dxEcran: number, dyEcran: number): void {
    this.x -= dxEcran / this.zoom;
    this.y -= dyEcran / this.zoom;
    this.borner();
  }

  centrerSur(wx: number, wy: number, zoom = this.zoom): void {
    this.zoom = Math.max(this.zoomMin, Math.min(this.zoomMax, zoom));
    this.x = wx - this.largeurEcran / 2 / this.zoom;
    this.y = wy - this.hauteurEcran / 2 / this.zoom;
    this.borner();
  }

  /** Rectangle du mur visible à l'écran. */
  visible(): { x: number; y: number; largeur: number; hauteur: number } {
    return { x: this.x, y: this.y, largeur: this.largeurEcran / this.zoom, hauteur: this.hauteurEcran / this.zoom };
  }

  /** Empêche de perdre le mur de vue : on garde toujours un bout de mur au centre. */
  private borner(): void {
    const l = this.largeurEcran / this.zoom, h = this.hauteurEcran / this.zoom;
    const cx = Math.max(0, Math.min(this.largeurMur, this.x + l / 2));
    const cy = Math.max(0, Math.min(this.hauteurMur, this.y + h / 2));
    this.x = cx - l / 2;
    this.y = cy - h / 2;
  }
}
