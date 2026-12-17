# HELL YEAH Simulator — Progress

Single-file 3D first-person sandbox. Sources in `src/` (ES modules), Three.js is bundled inline by `node build.js` into the standalone `index.html` (offline, no CDN).

Build: `npm install && node build.js` — Test screenshot: `node tools/shot.js tools/shots/a.png 8000`

## Done
- Build pipeline (esbuild → single index.html), screenshot tool (Playwright, swiftshader)
- Renderer: ACES tonemapping, shadows, bloom, colour grading/vignette/grain/chromatic aberration, drunk warp shader
- Sky dome with day/night cycle (sun, moon, stars), fog, pooled dynamic point lights (nearest N)
- Procedural textures with normal maps (asphalt, dirt, grass, sand, concrete, wood, brick, metal, shingle, tile, gravel, plaster, siding)
- Static batching per material per spatial chunk, world-space UVs
- Collision grid (boxes, rotated boxes, circles, walls) + walkable floors/ramps
- Skinned procedural characters (1 draw call each): 13 archetypes, lofted bodies, faces, hair, beards, hats, clothing; 45+ procedural animations with crossfade + head look-at
- Prop library (40+): tables, stools, barrels, kegs, bonfire, grills, food trucks, stage gear, jukebox, arcade, vending, pool table, darts, weights, flags (animated cloth), ramps, stands, docks, trees, palms...
- Building generator (doors/windows openings, interiors, roofs, porches, awnings), neon signs with flicker, swinging saloon doors
- Vehicle models: pickup, monster truck, chopper, quad, buggy, safari jeep, muscle car, speedboat, jet ski; arcade physics (drift, ramps, airtime, collisions, water)
- Particles: fire, smoke, dust, sparks, explosions, fireworks, splash, confetti, exhale
- HELL YEAH Plaza: walk-in saloon (bar counter, taps, stools, pool, darts, arcade, jukebox), stage, bonfire, food trucks, picnic area, arm-wrestling, mechanical bull, iron pit, string lights, welcome arch, parking
- Road network (ring road, spokes, outer loop)
- First-person controller (walk/sprint/jump/step-up/swim/head-bob), vehicle seat + chase camera

## Next (in order)
1. Main menu (animated scene + logo, PLAY/SETTINGS/ABOUT), HUD, pause, settings
2. NPC system: personalities, schedules, activity spots, groups, barks, reactions
3. World Director: ambient/small/major/exceptional events with stages
4. Interactions: drink/eat/smoke with FP hands, vending, food trucks, jukebox, sit, pick up/drop
5. Drivable vehicles (enter/exit), NPC traffic
6. Activities: arm wrestling, mech bull, darts, pool, drinking contest, fights/boxing, races
7. Districts: Beast Arena, Dino World (+dinos), Beer Lake, Garage District, Backyard District
8. Audio (Web Audio): music, ambience, engines, crowd, dinos, explosions
9. Polish: achievements, performance LOD, settings, testing
