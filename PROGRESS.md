# HELL YEAH Simulator — progress

Build: `npm i && node build.js` → `index.html` (single offline file). Screenshot test: `node tools/shot.js out.png 20000`, district tour: `node tools/tour.js '[{"name":"x","cam":{"x":0,"y":30,"z":0,"pitch":-0.6,"yaw":0}}]'` (debug camera via `window.HY.cam`).

## Done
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

## Next
- District events: monster truck show + demolition derby (arena), lake party/jet ski race, backyard party bust, garage burnout contest
- Player activities: fishing minigame, swimming, races vs player, boxing
- Driver npc.pos sync, hurt uniform decay
- Performance pass (LOD, culling), polish, more detail
