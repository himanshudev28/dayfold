/** A picture file made into a small square data URL that fits data/prefs. */
import { MAX_PHOTO } from "@/lib/prefs";

export const PHOTO_SIDE = 256;
/** Far above any phone photo; stops a wrong file from freezing the page. */
const MAX_FILE = 25 * 1024 * 1024;

/** The largest square in the middle of a picture. */
export function centreSquare(width: number, height: number) {
  const side = Math.min(width, height);
  return { x: Math.round((width - side) / 2), y: Math.round((height - side) / 2), side };
}

export async function smallPhoto(file: File): Promise<string> {
  if (file.size > MAX_FILE) throw new Error("That picture is too large.");
  const unreadable = new Error("That picture could not be read. Try a JPEG or PNG.");
  const image = await createImageBitmap(file).catch(() => {
    throw unreadable;
  });
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = PHOTO_SIDE;
  const context = canvas.getContext("2d");
  if (!context) throw unreadable;
  // A see-through PNG would turn black as a JPEG
  context.fillStyle = "#fff";
  context.fillRect(0, 0, PHOTO_SIDE, PHOTO_SIDE);
  const { x, y, side } = centreSquare(image.width, image.height);
  context.drawImage(image, x, y, side, side, 0, 0, PHOTO_SIDE, PHOTO_SIDE);
  image.close();
  const url = canvas.toDataURL("image/jpeg", 0.85);
  if (!url.startsWith("data:image/jpeg") || url.length > MAX_PHOTO) throw unreadable;
  return url;
}
