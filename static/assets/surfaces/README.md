# Circuit materials

These local texture channels use [Poly Haven CC0 assets](https://polyhaven.com/license).
The browser contacts no external texture service. Run `node tools_web/bake_surfaces.cjs SOURCE`
with FFmpeg, cwebp and the 1K JPEG channels from each asset. Each source directory
is named for the asset ID and contains `Diffuse.jpg`, `nor_gl.jpg` and `Rough.jpg`.
Only diffuse is needed for the last three sources.

| Source | Artist | Usage |
| --- | --- | --- |
| [Asphalt Track](https://polyhaven.com/a/asphalt_track) | Dimitrios Savva | Racing surface |
| [Asphalt Pit Lane](https://polyhaven.com/a/asphalt_pit_lane) | Dimitrios Savva | Pit lane |
| [Grass Ground](https://polyhaven.com/a/grass_ground) | Charlotte Baglioni | Verge and infield |
| [Gravel Floor 02](https://polyhaven.com/a/gravel_floor_02) | Dimitrios Savva and Jenelle van Heerden | Gravel traps |
| [Aerial Asphalt 01](https://polyhaven.com/a/aerial_asphalt_01) | Rob Tuytel | Macroscopic resurfacing |
| [Concrete Floor Painted](https://polyhaven.com/a/concrete_floor_painted) | Rob Tuytel | Paint erosion |
| [Brushed Concrete 2](https://polyhaven.com/a/brushed_concrete_2) | Dimitrios Savva and Dario Barresi | Barriers and apron |

Each base tile uses sRGB. Its matching surface tile stores horizontal slopes in RG
and a roughness residual in B. The weathering tile packs scalar measurements at
three different real-world scales. All are filtered with mipmaps.
