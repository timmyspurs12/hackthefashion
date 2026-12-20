import sharp from "sharp";

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_IMAGE_EDGE = 1800;

export type PreparedImage = {
  bytes: Buffer;
  width: number;
  height: number;
  format: "webp";
  sourceFormat: string | undefined;
};

/**
 * Decode, auto-orient and normalise an image without retaining its EXIF metadata.
 * This is local server processing only; this function does not upload or persist it.
 */
export async function prepareImage(input: Buffer): Promise<PreparedImage> {
  const decoded = sharp(input, { failOn: "error", limitInputPixels: 40_000_000 });
  const source = await decoded.metadata();

  if (!source.width || !source.height) {
    throw new Error("The image has no readable dimensions.");
  }

  const bytes = await sharp(input, {
    failOn: "error",
    limitInputPixels: 40_000_000,
  })
    .rotate()
    .resize({
      width: MAX_IMAGE_EDGE,
      height: MAX_IMAGE_EDGE,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 88, effort: 4 })
    .toBuffer();

  const prepared = await sharp(bytes).metadata();
  if (!prepared.width || !prepared.height) {
    throw new Error("The image could not be normalised.");
  }

  return {
    bytes,
    width: prepared.width,
    height: prepared.height,
    format: "webp",
    sourceFormat: source.format,
  };
}
