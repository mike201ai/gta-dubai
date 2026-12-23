# 201 · Dubai Drive

A photorealistic 3D game that runs in the browser. Drive a black Cullinan through Downtown Dubai, get out and complete activities at six locations, from the Burj Khalifa to 201 Studio. Built with Three.js. The in-game text is in Dutch.

![The Cullinan at Burj Lake](art/realisme-voor.jpg)

## Getting started

You need Node.js 22.12 or later and a browser with WebGL 2.

```sh
npm ci
npm run dev
```

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development version |
| `npm run build` | Build the whole game into a single file, `dist/index.html`, which runs without a server |
| `npm test` | Test the game rules, traffic and driving |

## Controls

| Key | Action |
| --- | --- |
| WASD or arrow keys | Walk or drive |
| Shift | Sprint |
| Space | Brake |
| E | Get in or out, perform an activity |
| M | Open the map and choose a destination |
| V | View the city from above |
| Drag and scroll | Rotate and zoom the camera |
| Esc | Pause |

On a touchscreen, use the on-screen buttons.

## Project structure

| Path | Contents |
| --- | --- |
| `src/main.js` | Game startup, controls and camera |
| `src/layout.js` | City plan: roads, water, buildings and locations |
| `src/city.js`, `src/downtown.js` | The city and its landmarks |
| `src/driving.js`, `src/traffic.js` | Driving physics and traffic |
| `src/models.js`, `src/player.js`, `src/streetlife.js` | 3D car, player, traffic and pedestrians |
| `src/render/` | Sky, light, materials, water, plants and post-processing |
| `src/scans/` | Scanned materials |
| `art/` | Blender files, the scripts that generate them and screenshots |
| `test/` | Tests |

## Editing the 3D models

`art/car.py` and `art/burj.py` generate the car and the Burj Khalifa with Python and `bpy` 5.1.2. They overwrite the `.blend` files in `art/` and the `.glb` files in `src/`, including any manual changes.

## Credits

The scanned materials are from [Poly Haven](https://polyhaven.com) (CC0): `asphalt_01`, `concrete_pavers_02`, `grass_ground` and `beige_wall_001`.
# gta-dubai
# gta-dubai
# gta-dubai
# gta-dubai
# gta-dubai
# gta-dubai
