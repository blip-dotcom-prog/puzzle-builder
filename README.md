# Puzzle builder

Design wooden puzzles for a laser cutter.

**Open it:** https://blip-dotcom-prog.github.io/puzzle-builder/

1. **Style.** Add a photo, set a feeling, or both. They steer the cuts together. You can also hide an image in the puzzle, or upload a shape to make one custom key piece.
2. **Pieces.** Type how many, how big, and pick the outline. **Japanese** mode makes straight cuts on a few slopes from the picture, uses only a few joinery-style joints, stands three shapes on one line, and has one piece that goes in last and locks its neighbors.
3. **Cut.** Save the cut file (SVG, real inches), the print and a frame. Print on paper at true size (PDF) and glue it down, or print right on the wood. There is a kerf test for your laser.

**Locals only** starts with whole pieces shaped like things from a place or a person, like a chairlift, an elk or your own uploads, drawn in marker or cut right out of your photo. You can also circle something in your photo to make it a piece. The rest of the puzzle flows around them. It also writes art prompts from your photo for any image generator, and turns the art you upload into pieces.

**Ready-made** has the Telluride series: Wilson Peak, Telluride, Mountain Village and Bridal Veil Falls, from real photos.

**Tonal** makes a puzzle from flat colors with no image, with a cut file for each color to paint or stain.

Test the fit on an offcut first. Lasers and woods differ.

Photos stay in your browser. Nothing is uploaded. Your settings and kept designs are saved in that browser only.

## Running it yourself

It is plain HTML and JavaScript with no build step. Serve the folder with any web server.

## Made with

- [polygon-clipping](https://github.com/mfogel/polygon-clipping) (MIT)
- [Human](https://github.com/vladmandic/human) and its models by Vladimir Mandic (MIT), used to find faces and people
- Some Locals only shapes adapted from [game-icons.net](https://game-icons.net) by Lorc, Delapouite and contributors ([CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)), Material Design Icons (Apache 2.0) and Phosphor Icons (MIT)
- Fonts: Londrina Solid, Jost and Caveat, from Google Fonts (Open Font License)

Full notices are in `THIRD-PARTY.md`.
