# HELL YEAH Simulator — progress

Build: `npm i && node build.js` → `index.html` (single offline file). Screenshot test: `node tools/shot.js out.png 20000`, district tour: `node tools/tour.js '[{"name":"x","cam":{"x":0,"y":30,"z":0,"pitch":-0.6,"yaw":0}}]'` (debug camera via `window.HY.cam`).

## Done
- Freeze fix (Louis, 2026-12-22): light count in the scene must stay CONSTANT (16 pooled points + 2 pooled headlight spots, never toggle .visible, never add lights at runtime), else three.js recompiles every shader. Shaders/textures are prewarmed in boot. Adaptive resolution steps down under 42 fps. Audio: no catch-up bursts, inaudible bands skipped, 5 nearest engines only. Resume after ESC no longer re-pauses. Check with `node tools/stress.js` (`prog` must stay flat) and `tools/spikes.js`
- Ambient detail: garage forecourt (oil drums, burn barrel, tire stacks, project cars, flags), backyard mailboxes, lawn flamingos & gnomes, jungle ferns around the dino pens, pennant bunting at the arena and garages
- Audio: linear-falloff party boomboxes, district ambient one-shots (garage clanks, distant dino calls, arena crowd, lake splashes)
- Night lighting: festoon lights along Beer Lake beach, tiki torches on docks
- Renderer (bloom, grading, sky, day/night, fog, pooled lights, quality presets), procedural textures
- Plaza + saloon + stage, roads, terrain with color variation, mountains
- Skinned procedural characters (13 archetypes, ~45 anims), NPC AI (needs, spots, social groups, reactions, barks)
- Vehicles (pickup, monster, moto, quad, buggy, jeep, muscle, boat, jetski) with arcade physics; traffic drivers
- Player FP controller, viewmodel hands, inventory, interactions, fights, vehicles, sitting
- Synth audio (music bands, SFX, engines, ambience)
- World Director with events: argument/fight, armwrestle, bike won't start, toast, grill flare, dance-off, concert, fireworks, street race, arrival, dino escape
- Activities: beer/drinking contest, cigar, fireworks, food, vending, jukebox, arm wrestling, mech bull, darts, arcade, bench press, log toss, grill, pool
- Districts: Beast Arena (crushable wrecks, ramps, stands), Dino World (rex/trike/stego/raptors, feeding, petting, escape), Beer Lake (docks, boats, beach bar, fishing spots), Garage District (3 garages, gas station, scrapyard, car wash), Backyard District (houses, pools, trailers, BBQ, parties)
- Achievements (23), first-play intro message

- District events: monster truck show (laps, tabletop jumps, crushes, donuts, crowd in stands), demolition derby (player can join), lake party + jet ski race, backyard pool party (cannonballs), garage burnout contest, T-rex feeding show
- Player: fishing minigame at the docks (7 catches incl. a legendary), checkpoint races (street race vs rival on the ring road, lake time trial, arena run), cannonball reward
- Perf: frustum-culled characters, vehicle/dino distance LOD + shadow range, merged wheels, 96 m static chunks (~790 draw calls at the plaza, down from ~1340)
- Instanced wind-animated grass & wildflowers
- Debug: `HY.sim(sec)` fast-forwards the sim headless, `window.__noPause=1` keeps play without pointer lock, `tools/simtest.js`

## Next
- Nothing required. Last perf check (2026-12-22): ~800 draw calls / ~0.9M tris incl. shadow pass at the plaza and districts, acceptable for desktop GPUs, so tree impostors and vehicle material merging are deferred.
- Optional ideas if Louis asks for more: bar brawl tournament bracket, more NPC outfits.
