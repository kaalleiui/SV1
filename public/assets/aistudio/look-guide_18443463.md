# Look guide for the active engine

The active Note7 engine uses camera-facing 2D canvas characters, simple painted materials, warm or night palettes, and a Three.js camera that moves through the cabin, terminal, and exterior sets.

Keep the style readable at 1080x1920:

- use near-black or dark-plum character outlines and high-contrast face features
- keep the acting subject separated from the background with position, scale, value, or lighting
- give a prop a clear silhouette before adding texture or text
- reserve HUD cards for discoveries, maps, phones, calendars, or other information that is easier to show graphically
- keep world ink and card ink separate. Character planes use the `NOINK` layer
- use slow camera creep during holds and smooth interpolation between camera keys
- avoid brown-on-brown compositions, tiny actors in wide shots, and captions across faces
