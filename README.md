# Shhh 🤫

A cozy low-poly world full of busy villagers — hiding one **thief** and one **police officer** (or more, the host decides).

* **Thief** – blend in, hold **E** near sparkling treasure to steal it. Steal them all to win. If an officer sees you stealing, or shoots you — game over.
* **Police** – find the thief among the villagers. Hit the thief and you win; hit an innocent villager and you're out.
  * **Third person** (default): the mouse looks around and the crosshair stays in the centre. Whoever is under it lights up (pink glow + red ring) — **click** and you shoot exactly them. Right-click zooms.
  * **First person**: fixed crosshair, mouse-look, pistol in your right hand. **Click** to fire, **right-click** to aim down sights.
  * Press **V** any time (or use the button) to switch between the two.
* **Host settings** – map, thieves, police, villagers, treasures, round time, theft alerts, "caught red-handed" rule.
* **Maps** (pick one in the lobby; **Whispering Forest** is the default)
  * *Whispering Forest* – a campfire clearing with nine points of interest (lumber camp, forge, lake & dock, two cabins, trader row, picnic meadow, standing stones, hunters' camp) on winding trails through a dense forest of pine, birch, broad-leaf and autumn groves, bushes, rocks, logs and barricades. **New layout every round.** The cabins have real doors (press **E**), interiors and treasure inside.
  * *Dungeon* – one big rectangular hall built from the KayKit Dungeon Pack: a perimeter wall with torches and banners, interior walls with open doorways (framed by pillars) that divide it into eight themed areas (kitchen, treasury, library, barracks…) around a great hall. **New furnishing every round.**
* **Everything solid is a real model from `Assets/`** — no hand-built houses or grass. Cabins and the barn are assembled from the dungeon pack's wall, doorway, pillar, window, torch, banner and ceiling pieces; market stalls are furniture tables with goods; barricades are dungeon barriers; the dock is wood pallets; all trees, bushes, rocks, grass, flowers and plants come from the Quaternius / KayKit nature packs. Only ground, water, flames and sky are drawn procedurally.
  * *The Office* – a 60 × 40 m floor built from the VNB Low Poly Office Set (mixed with furniture, restaurant, tool and gold-bar models from the Map Objects packs): an open-plan hall of desk clusters and a lounge atrium, plus eight themed rooms (manager, meeting, archive, break room, supply closet, lounge, copy room, accounting vault) behind **real swinging doors** (press **E**). Each room uses a different one of the set's six colour palettes, and the layout is shuffled every round. Villagers work at desks, chat at the coffee corners and use the doors too.
* **HUD:** tasks top-left, minimap top-right with a portrait controls guide underneath. Press **Alt** to free the mouse cursor (e.g. to click the camera button); press Alt or click the game to capture it again.
* **First person** shows your hands: they gesture while you chat (**Q**) and reach out while you steal (**E**).
* **Thieves see the police:** officers are always marked red on screen and on the minimap when you play a thief.
* **Teams:** with more than one thief (or officer), only the caught thief (or the officer who shot a villager) is out — you automatically take over the nearest teammate and the round goes on. It only ends when nobody on your team is left.
* **Villagers** do chores, sit, and stop to talk to each other in pairs — so your own chatting and sitting look natural.
* **Treasure** is made of the real KayKit "Map Objects" models (gold bars, nuggets, silks, compass, lantern, journal, jars, food, picture frames…). The **task list** (top right) shows each item's picture, name and area; thieves tick them off, police see what to guard.
* **Game over reveals every thief** (pink glow, light beam, name tag, edge-of-screen arrows) whoever wins, and the result card lists them.
* **Camera** can be changed any time: **V**, the button under your role card, or the Pause menu.

## Main menu

**Play Solo** (map, role and rules), **Multiplayer** (Create Room / Join Room, see below), **About**, **Help**, **Exit** (disabled for now). Leaves, coins and treasure drift down behind the logo. A floating **💬 Feedback** button sits in the corner of every menu (and in the pause menu during a round).

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/
```

Controls: `WASD` move · `Shift` run · `E` steal / open doors · `Q` chat · `C` sit · `Click`/`F` shoot · `V` switch 1st/3rd person · `Esc` pause.
Both views capture the mouse (click the game once). Third person: mouse wheel zooms the camera. Look at a chair, bench, stool or log (it lights up green) and press `C` — your character walks over and sits.

**Controls menu** (main menu and pause menu): every keyboard key can be changed (click a key, press the new one; clashes swap; **Default keys** restores them) and you can switch between **Keyboard & mouse** and **Touch screen**. The defaults are always set. Code: `src/game/keymap.js` (rebinding: the game still reads the default keys, a pressed key is translated first), `src/game/controls.js`, `src/ui/Controls.jsx`.

**Phones and tablets:** a touch screen starts in Touch mode (it goes fullscreen and landscape after the first tap; hold the phone sideways). A joystick on the left walks (push it all the way out to run), swiping anywhere else looks around, a two-finger pinch zooms the third-person camera, and round buttons on the right do **Use** (hold to steal, doors, tasks) · **Shoot** · **Aim** · **Sit** · **Talk** · **Run** · camera **View** · **Pause**. Ghosts get Camera / Next / Up / Down. In *Controls → Touch screen* you pick the hand, button size and look speed, and **Edit layout** lets you drag every button where you like (Default layout resets). Code: `src/ui/TouchControls.jsx`.

**Announcements:** a banner for everybody when a thief is shot or caught red-handed, or spotted stealing, with how many are still to go ("2 thieves to go", "That was the last thief!").

## Game modes

* **Cast and weapons by map:** the **Office** keeps the modern characters and the police pistol; the **Whispering Forest** and the **Dungeon** use the medieval folk, with the **King** as the police carrying a **bow and arrow** (arrows fly to the target; first person shows the bow).

* **Steal Mode** – thieves vs police (as described above).
* **Serial Killer Mode** – no police; everybody is a villager-lookalike racing to steal *and* hunting each other. Shoot a rival to eliminate them; shoot a villager and you are slowed down for 5 s. First to steal enough, or the last one standing, wins.
* **Sanity Mode** – the police is a *citizen* with **no weapon**: they do the tasks (maths / sequence / ordering puzzles, press **E** at a task; a done task turns green) and win when every task is finished. The thieves are *ghosts* and never do tasks: they hold **E** at a finished task to *spoil* it, so the citizen has to go back and redo it. Ghost bodies blink and glow **red** in the citizen's view. The citizen's sanity rises with time (finished tasks calm it, spoiled ones rattle it); at 100 it is **ghost time** (20 s) and the ghosts can kill the citizen. Ghosts win by killing the citizen or when time runs out.
* **Serial Killer knife:** you stab people next to you (3 stabs to take someone out, silent, no marker), so a rival has to be close; stabbing a villager slows you down.
* **Team list:** the HUD names your fellow thieves / fellow police.
* **Talking:** look at a villager (blue ring) and press **Q** to walk over and chat; hold **Q** to gesture.
* **Online ghosts:** when you are caught, shot or killed you become a ghost: fly with WASD/Space/C, press **G** to switch between free camera, the police's view and the other players' views, **Tab** for the next one. The HUD lists the players (never their roles).
* **Online room options:** the host picks the mode, up to 8 thief seats / 4 police seats (empty seats are bots), and either lets players pick seats (the host can move people between teams) or **Random roles**, drawn at Start.

## Map Workshop

**Main menu → Map Workshop** lists the three maps. **Edit** changes a map in place (the ✕ button restores the original); **Duplicate** makes a custom copy. For each map you choose which **characters** exist on it (villagers/thieves/bots and police skins) and which **objects** are hidden or added (every model the game uses is listed, by pack, with search). Custom maps show up next to the built-in ones in Play Solo and in multiplayer rooms (online the map's changes are sent with the room settings, so everybody builds the same one). Code: `src/game/customMap.js`, `workshop.js`, `src/ui/Workshop.jsx`.

## Multiplayer

**Multiplayer → Create Room** makes a room and gives you a 6-character **invitation id** (e.g. `K7Q-F2X`, or a link: `…/?room=K7QF2X`). Friends choose **Multiplayer → Join Room** and type it in.

* The **host** has the *Room Settings* (map, thieves, police, villagers, treasures, round time, theft alerts, caught-red-handed). **Joiners see the same settings, read-only**, updating live when the host changes them.
* Everybody picks a seat (thief or police) in the room lobby; **empty seats are played by bots**, run by the host's game. Press **Start!** and every player builds the same world from one seed.
* The host is the referee (thefts, catches, who is out, the clock, the bots); each player is the authority for their own character. If a player leaves, a bot takes their character over; if the host leaves, the room closes. When you are caught (or shoot a villager) you **watch a teammate** (`Tab` cycles) while the round goes on. After a round everyone returns to the room.
* **It uses almost no Supabase Realtime Messages.** Gameplay (positions, shots, steals…) goes **peer-to-peer over WebRTC data channels**. Supabase is only the room registry (REST/RPC calls, not Realtime) plus one Broadcast channel per room for the join handshake and the WebRTC signalling: about **a dozen messages for a whole 2-player session, around a hundred for 4 players** (the lobby shows the running count). No Presence, no database-change subscriptions.
* If two players' networks cannot connect directly (strict NAT), that pair falls back to a **relay over the same Supabase channel**, thinned to ~3 updates a second; the in-game chip shows **Direct** or **Relay**. Set `VITE_TURN_URL` / `VITE_TURN_USERNAME` / `VITE_TURN_CREDENTIAL` in `.env` to give those players a proper TURN relay instead.

### Setting it up (once)

1. Put your Supabase project's values in `.env` (see `.env.example`): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`. The anon key is public by design; `.env` is git-ignored. `FEEDBACK_READ_KEY` is private (no `VITE_` prefix, never shipped to the browser).
2. Run [`supabase/schema.sql`](supabase/schema.sql) **once** in the Supabase dashboard → *SQL Editor*. It creates the `shhh_rooms` table (not readable with the public key) and four small functions (`shhh_create_room`, `shhh_get_room`, `shhh_update_room`, `shhh_close_room`). It is safe to re-run, and it also contains the shared `feedback` table (already there if you ran the cuzi project's schema).
3. Until step 2 is done, *Create Room* shows a clear "run supabase/schema.sql" message.

Without any Supabase values (or with `?mp=local`) the game uses a **local test backend**: rooms live in this browser, so two tabs can play each other. `?relay=1` pretends direct connections are impossible, to try the relay. `?debug` exposes `window.__sim` / `window.__room` in the console.

### Feedback

The same form as the cuzi project (bug / feature / suggestion, up to 2000 characters, optional picture — from the pause menu the current game view is attached) writes to the shared `public.feedback` table, tagged `context.app = 'shhh'`. Read it with the `feedback_list` / `feedback_shot` / `feedback_mark` functions and your `FEEDBACK_READ_KEY`.

## Sound

* **Sanity Mode** plays *Waking the Devil* by Alexander Ehlers (`Assets/Music`) throughout; in ghost time the world also goes dark (sky, fog and lights fade, the field of view narrows) and the music slows down and muffles.
* **Music** (`Assets/Music`): *blossom* plays in the menus and in the Whispering Forest (the village); *regrowth (wip)* plays in the Office and the Dungeon. Songs crossfade when the place changes and fold back into themselves, so they loop without a gap.
* **Sound effects** (`Assets/Sound/UI`): clicks, pops, toggles, confirm / back sounds for the UI, and the steal / alert / busted / win / lose / countdown cues. Gunshots and doors stay synthesized (no matching file), and any sound whose file is missing falls back to a synthesized tone.
* The WAVs are compressed to MP3 in `public/audio` by `python tools/convert_audio.py` (needs `pip install soundfile numpy`). The mute button (top right) mutes both.

## Deploying (GitHub Pages)

```bash
npm run deploy     # vite build + publish dist/ to the gh-pages branch (the same way as the cuzi project)
```

In the repository's *Settings → Pages* choose **Deploy from a branch → `gh-pages` / `(root)`** (once). The site is then at `https://jasonllanes.github.io/shhh/`. The build reads `.env` (so the Supabase URL and anon key are baked in, exactly as for cuzi) — the private `FEEDBACK_READ_KEY` is not. `vite.config.js` uses a relative `base`, so the same build also works at a site root. Only the game itself is committed (see `.gitignore`); the raw asset packs in `Assets/` stay on your machine.

## How it's put together

| Folder | What |
| --- | --- |
| `src/game/world.js` | Map loader (`loadMap`), colliders, line-of-sight, A* navigation grid, reachability validation |
| `src/game/maps/forest.js` | Procedural forest generator (POIs, trails, trees, props, posts, loot) |
| `src/game/forest.js` | Forest renderer (instanced trees/props, lake, tents, campfires) |
| `src/game/props.js` | Shared prop library (KayKit + Quaternius models) and loot icon renderer |
| `src/game/loot.js` | The treasure catalogue (which object each treasure is) |
| `src/game/maps/structures.js` | Cabins (from dungeon walls) and market stalls (from tables + goods) |
| `src/game/maps/scatter.js`, `propSizes.js` | Shared nature model lists; measured model sizes so colliders match what's drawn |
| `tools/gen-tops.mjs` → `propTops.js` | Measured seat / tabletop heights, so seated characters rest on the cushion and items snap onto surfaces |
| `src/game/maps/office.js` | Office generator (rooms, doors, desks, treasure) · `officeMeta.js` is generated by `tools/gen-office-meta.mjs` |
| `src/game/maps/dungeon.js` | Procedural dungeon generator (rooms + corridors on a 4-unit grid, props, posts, loot) |
| `src/game/dungeon.js` | Loads the KayKit pieces and renders the generated dungeon (instanced meshes, torch lights) |
| `src/game/village.js` | Shared scene helpers (ground, clouds, materials) used by the Forest scene |
| `src/game/gun.js` | Pistol (Flat Guns West): orientation solver, first-person viewmodel (arm, recoil, muzzle flash) |
| `src/game/actors.js` | Loads the characters, builds animated actors + procedural poses (steal, aim, sit, work) |
| `src/game/sim.js` | The game: villager chores, thief/police bots, suspicion, spotting, shooting, win rules |
| `src/game/simnet.js` | Multiplayer glue for the sim: state sync, host-decided events, spectating, bot hand-over |
| `src/game/sfx.js` | Sound: UI/game sound files, music with crossfades, synthesized fall-backs |
| `src/net/` | Multiplayer: `room.js` (WebRTC mesh + lobby + relay), `backend.js` (Supabase / local), `session.js`, `feedback.js` |
| `supabase/schema.sql` | Room registry functions + feedback table (run once in the SQL Editor) |
| `src/ui/` | React UI built from the **Vector UI Pack** in `Assets/UI` (`multiplayer.jsx` = Create/Join + room lobby, `Feedback.jsx`) |
| `public/models` | Generated from `Assets/` (see below) |
| `public/ui` | Curated slice of the UI pack (`npm run assets` regenerates it) |
| `public/models/dungeon` | Curated KayKit pieces (`node tools/copy-dungeon.mjs`) |

### Rebuilding the models (only needed if you change `Assets/`)

The `.blend` characters and `.fbx` motions are converted with Blender's Python module — see [tools/README.md](tools/README.md).

## Credits & licences

* Characters: *Vocations and Uniforms* — **CC BY-SA** (credit the original itch.io creator; derived GLBs in `public/models` are therefore also CC BY-SA).
* Motions: *Human Basic Motions (free)*.
* Medieval people (Forest and Dungeon; the king is the police): *Free Medieval 3D People Low Poly Pack* (CraftPix free licence, https://craftpix.net/file-licenses/), skinned onto the shared rig by `tools/build_medieval.py` so every animation works on them.
* Bow and arrow (Forest and Dungeon police weapon; the Office keeps the pistol): *Low Poly Weapon Pack* by Kickin It Studios (no credit required, may not be re-sold as models), converted by `tools/build_weapons.py`.
* Pistol: *Flat Guns West* (`Assets/Gun`) — check the pack's own licence before redistributing.
* Forest: *KayKit Forest Nature Pack* and Quaternius *Ultimate Nature Pack* — **CC0**.
* Treasure objects: KayKit *Resource Bits, RPG Tools Bits, Restaurant Bits, Furniture Bits* — **CC0**.
* Logo: `Assets/Images/Logo.webp`, cropped to a circle.
* Office: *Low Poly Office Set* by VNB (vnbp.itch.io) — check the pack's licence before redistributing.
* Dungeon pieces: *KayKit Dungeon Pack 1.1* by Kay Lousberg — **CC0**.
* UI: *Vector UI Pack* by Duplo (dobo_ui).
* Music: *Waking the Devil* by Alexander Ehlers (check the licence/credit he asks for); *blossom* and *regrowth (wip)* (`Assets/Music`) and the UI sound effects (`Assets/Sound/UI`) — add the composer / sound-pack credit here if its licence asks for one.

* **Carry a basket or a broom** – press **R** (rebindable; a *Carry* button on touch screens) to carry a basket, then a broom, then nothing. Other players see it, and it makes you look like one of the busy villagers (the police bots get a little less suspicious).
* **Shots turn heads** – when a shot goes off near you, your character and camera swing round to look at the shooter, like the villagers do (move the mouse or touch the screen to take the view back).
* **Seats in rooms** – each team has **+ Seat / −** buttons. Empty seats stay *open for players* — they are no longer filled with bots. The host can tap **+ Bot** on a seat to give it to a bot; seats nobody takes are left out of the round, and the round needs someone (player or bot) on each side.
* **Thief skills** (in Sanity Mode they belong to the **citizen** instead: the flashbang blinds the ghosts, and the ghosts have no skills) – **T** throws a *flashbang*: every officer within 16 m with a clear line to you is blinded (white screen for a human, a frozen bot) for ~4.5 s, and cannot spot or catch you meanwhile. **X** *switches your look* to another villager (the officers lose track of you). Both are limited: the host sets how many each thief gets (0–5) in the Room Settings / Play Solo rules (*Flashbangs*, *Look swaps*; defaults 2 and 1; no flashbangs in Serial Killer Mode). Keys are rebindable and there are *Flash* / *Look* buttons on touch screens.
* **Caught red-handed** is now **off by default**: an officer who sees a theft raises the alarm and has to catch the thief (turn it on in the rules for the old instant game over).
* **Fixed camera** – the Office and the Dungeon keep a fixed third-person distance (no zooming out) but tilt freely like the Forest, so you can aim up and down.
* **Ghost time monsters** – when the citizen's sanity bar fills, a **thunder flash** whites out every screen, and while it is white the ghosts turn into the **bone crawler** monster (hand-animated: crawling gait, bobbing, breathing). When ghost time ends there is a second flash and each ghost comes back as a *different* normal villager than before, so nobody can tell who was who. Loaded only in Sanity Mode (3.8 MB).
* Monster model: *Horror Monsters & Zombies – Rigged 3D Pack* by Akuyzer (bone crawler creature), used under its license (games allowed; the raw files may not be resold or redistributed as a pack).
* **Sanity Mode citizen** – the citizen is an ordinary villager (no police uniform or king), carries no weapon, and is the one with the skills: **T** flashbang (blinds the ghosts) and **X** switch look. The ghosts have neither.
* **Hiding spots (Sanity Mode)** – the citizen can hide: **lockers** in the Office, **kegs and crates** in the Dungeon and the Forest (6–8 per map, the same for every player). Walk up and press **E**: before ghost time you only get the hint *"This is a good spot to hide"*; once the sanity bar is full (ghost time) green rings show the spots on the map and floor, and **E** climbs in. Inside, the screen goes dark with just a hole to look through (three vent slits in a locker, a round gap in a keg, slat gaps in a crate) and you can turn a little. Hidden, you cannot be seen or killed by the ghosts; **E** (or the end of ghost time) brings you out.
* Hiding models: *Crates and Barrels* by jhonyy (https://jhonyy.itch.io/, CC BY 4.0) for the keg and the crate; the locker is the cabinet from *Lockers And Rack Pack 1* with a vented front added in the game.
* Deploy: `npm run deploy` builds and publishes `dist/` to the `gh-pages` branch with `tools/deploy.mjs` (the `gh-pages` package overflowed the Windows command-line limit once the site had ~1,100 files). `main` still needs its own `git push origin main`.
* **Hits** – the *Hit_Head* flinch from the Universal Animation Library (CC0, retargeted onto the shared rig by `tools/retarget_ual.py` into `public/models/anim_extra.json`) plus a recoil, blood spray and a spreading puddle: when the ghosts strike the citizen (Sanity), on every Serial Killer knife hit, and when a villager is shot. Victims then **lie down** (Sanity citizen, Serial Killer player, shot villager); a thief busted by the police puts their **hands up**.
* **Big call-outs** – *"The Police busted a thief!"* and *"The Police shot a citizen!"* appear large and bold in the middle of the screen.
* **Police chances (Classic)** – a room / solo setting (1–5, default 1): how many innocent villagers an officer may shoot before they are out. Each wrong shot shows *"The Police shot a citizen!"* with the chances left (hearts on the officer's HUD); the last one puts the officer out as before.
* **Villagers** – they no longer break into random sprints. Some pairs now meet, **walk off together** side by side (the leader waits for the other), talk again at the destination and then part. They are also polite: a villager waits (up to ~2 s) for someone in the way instead of shoving, so doorways and narrow lanes do not clog.
* **Bottom row** – the Flashbang and Switch look skills are two floating buttons at the bottom of the screen (key, count, clickable when the mouse is free); the ghost-time bar, the Serial Killer HP bar and the Classic police chances (hearts) sit there too.
* **Hiding spots** now use the map's own kegs, barrels and crates in the Dungeon and the Forest (our own are only added when a map has too few); the Office has lockers.
* **Police map** – the officers (not the thieves) get the little map again: it shows where the **last theft** happened as a pulsing red "!" with a rough circle around it (the area stays on the map until the next theft; the bright alert ring still pulses for the first seconds). Needs *Theft alerts* on in the rules.
