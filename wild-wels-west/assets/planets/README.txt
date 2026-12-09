PLANET TEXTURES FOLDER
======================
By default every planet texture is generated procedurally from the
catalog (seed + color + texture preset), so this folder is empty.
To use a custom texture for one planet, place an equirectangular
image here (2:1 ratio, e.g. 1024x512) and set in data/tracks.json:
  "planet": { ..., "textureImage": "assets/planets/my-world.jpg" }
The Music Manager also supports choosing a custom texture file.
