// The harbour behind both installers: background.html (Mac), and the pictures of the Windows one (../nsis), drawn at 2 px a dot.
import { Scene, paint } from "../../../web/src/lib/harbour/scene";
import { SUN, lightAt, paletteAt } from "../../../web/src/lib/harbour/sky";

function harbour(cv: HTMLCanvasElement, w: number, h: number, rock: number, sun: number, boat: number) {
  const g = cv.getContext("2d")!; cv.width = w; cv.height = h; const img = g.createImageData(w, h), light = lightAt(SUN, 11);
  paint(new Scene(w, h, rock, sun, boat, true).draw({ t: 4, hour: 11, ...SUN, light, snow: 0 }), paletteAt(light), img.data); g.putImageData(img, 0, 0);
}
Object.assign(window, { harbour }); harbour(document.querySelector("canvas")!, 254, 160, 0.9, 0.1, 0.33);
