# Changelog

Every release needs a `## <version>` section here: CI copies its bullet points into the
GitHub release and into the in-app update window, and refuses to publish without it.
The same section must also exist, translated, in changelog/<lang>.md for every UI language.

## 0.99.22

- Fixed: Boss mechanic alerts can be dragged wherever you want, like the event alerts, and stay there (they could not be moved, for example off a second screen); they no longer play a sound, the card on screen is the alert.

## 0.99.21

- Improved: Brawler checked on real fights: every Brawler skill, its combo and the [Rampage] forms included, counts on the Brawler's row with its name and icon; a Brawler's basic attacks show the basic attack icon like the other classes.

## 0.99.20

- Fixed: Zikel's laser walls in the replay are a row of separate lasers with the gaps between them, no longer one solid wall.

## 0.99.19

- Improved: The Brawler's skills in the skill pages now have their descriptions.

## 0.99.18

- New: Brawler is a full class: its icon and colour on the meter, in the history and in the class averages, in every class filter and in the character setup, and its 36 skills in the skill pages.

## 0.99.17

- Improved: Eternal Ludra in the replay: Zikel's laser walls are drawn, each waiting at the edge of the arena and then sweeping across it (south, west, east, north).

## 0.99.16

- Improved: Eternal Ludra in the replay: the fly-up blast is a 120° cone in front of her (no longer a full circle); the breath lands as a circle where each player stood, not as a line; the aimed cleave the game does not announce, the two circles after the combo and the personal circles are drawn; the hurricanes' lanes, the stomp's and the sweeping wave's rings, the tail, side and rear swipes and the diagonal beam have their measured sizes and timings; Urugugu's ring turns the floor red only once it is active.
- Fixed: A cast the boss calls off is no longer drawn as an area that never strikes (Ludra's last casts at the end of a pull, Rahu's interrupted sweep).

## 0.99.15

- Improved: Isolation Specialist Rahu in the replay: the double cleave (its most frequent attack) and the chained attack's last parts are drawn even though the game does not announce them, in the direction they really strike; Fixed Gaze's arc always faces the same side of the room, with its safe gap; each personal ring sends its wave out to 54 m; Time of Predation's lines are 6 m wide; the predators are shown where the monsters really stand; the edge puddles and the four sections turn purple once they have struck, as every lasting area.

## 0.99.14

- Changed: In the replay an area that stays on the ground after its hit (Rahu's edge puddles, the bomb's puddles) turns purple, as every lasting area.
- Improved: Normal Eternal Ludra in the replay: its side swipe, rear swipe, tail swipe and fly-up blast are drawn (sizes from the hits seen, dashed).

## 0.99.13

- Fixed: The replay uses the same colours for every boss: an area is orange until it strikes and red from then on, and a size that is only estimated is dashed instead of grey. Everything about Rahu's bomb is purple.
- Improved: Isolation Specialist Rahu in the replay: each area now lands with its hit (several showed up to a second early); Soul Strike covers the whole room; Fixed Gaze reaches 45 m; the Eye's line starts at the arena's edge and follows the marked player until it locks 2 s before the hit; both Time of Predation lines aim at their player; the chained attack's second half-circle and its three rectangles in a row; the bomb's 4 m reach around its holder; the Abyss Predators, and the puddle one left alive leaves.
- Note: the objects of a mechanic (bomb, puddles, predators, sections, Wheel of Torment) only appear in fights recorded with 0.99.11 or later.

## 0.99.12

- Fixed: In the fight history, summons whose appearance the meter had missed (Spiritmaster spirits and others) could show up as rows of their own with a number for a name; they now count in their owner's damage, as on the live meter. Applies to fights saved from this version on.

## 0.99.11

- Fixed: Since the game update of 16 December the replay no longer showed the bosses' mechanic objects (orbs, tiles, vines, puddles); they are back.
- Added: Isolation Specialist Rahu in the replay: the bomb on its holder with its 20 s countdown as it passes from player to player, the purple puddle a lost bomb leaves (it grows over time), the crosses, rings and cleaves around the boss, the edge puddles, the players' rings, the four sections and the turning fans of the Wheel of Torment. Sizes not measured yet are dashed.
- Added: An alert 5 s before the bomb's timer runs out.
- Added: Normal Rahu and Normal Eternal Ludra get the same replay and alerts as Easy.

## 0.99.10

- Added: Ferocious Horn Nuakum (Ferocious Horn Den) in the replay: each of its attacks shows its area around the boss, along where it faces, from the cast to the hit (cones, circles and the double ring of its quake).

## 0.99.9

- Fixed: Heals on a party member whose name had not come yet are no longer counted as PvP.

## 0.99.8

- Fixed: The Black Market panel lists every pet on sale you have not maxed yet, the ones you own at level 1 or 2 included; only pets at MAX stay hidden. The "only pets not owned" option is gone.

## 0.99.7

- Added: A "Names" button in the replay shows every player's name over their marker (long names shortened); the choice is remembered.

## 0.99.6

- Added: Vakron (Conquest, Normal) and Ultimate Berk (Krao Cave, Hard) in the replay: Vakron's thorn vines, roots and falling rocks; Berk's pillar rain, rocks and Sniping Croka.
- Fixed: Ludra's Bingo as the game lays it out: a 6×6 grid of 6 m tiles (36 m) in the middle of the arena, each tile covered until a lightning or a hit shows it, then red, or blue with OK for the safe one.
- Added: Ludra's Zikel in two steps in the replay: the line strikes first, then the floor on both sides while the line is the safe place; the alert's tip says so.
- Added: Ludra's Cross Lightning and the Expanding Ring after the stomp in the replay; the orbs marked R (red diamond) and B (blue).
- Changed: Replay colours: orange while a mechanic is on its way, red from its hit; sizes that are an estimate are drawn dashed.
- Fixed: A mechanic's objects no longer go missing from the replay when the game hands their id out again.

## 0.99.5

- Fixed: Ludra's replay: Urugugu's round arena is 25 m wide around the centre, so it holds both orbs; Wing Whack shows one wing at a time with its wider safe slice, left on the first and right on the second; the Bingo grid shows the safe tile in blue where the party gathers and stays on the ground until the stagger.

## 0.99.4

- Added: Ludra's replay shows the arena: centred, with its square edge marked and the void around it darkened.
- Added: Ludra's mechanics in the replay: Frontal Cleave as an 85° claw from the right paw, the orbs in their colours (one red, four blue), Urugugu's round arena with the outside in red and its hurricanes, the eye on the marked player, the 6×6 Bingo grid with its countdown, the 6 m diagonal beam, the Sweeping Waves from the paws one after the other, the two Wing Attack sides in turn, Zikel's lines one at a time, the Color Orbs teams and the final circles.
- Added: The hits players take float over them in red in the replay; a fight without that data says so.
- Fixed: Damage taken is booked on the right fight: before, it could land on another fight and add up over the whole session.

## 0.99.3

- Added: Replay redesigned: the boss shown with its portrait (Ludra), a ring for its HP and a notch where it faces; a boss panel with HP, current target and the cast under way; trails behind everyone, a line to the boss's target and its big hits floating over it.
- Added: Replay controls: speeds from 0.25× to 4×, Space, arrow keys, Home and End, and drag on the chart to move through the fight.
- Added: Replay panels: the group's damage, average DPS and damage taken at that moment, the latest events (boss casts, deaths, returns, kill) and four views: stacked DPS per player, Health (the boss's HP and who was alive), Build and Damage taken per player and skill.
- Added: Boss fights now record the boss's HP and every hit the players take, for the replay (kept on your PC). Older fights show the boss's HP estimated from the damage dealt.
- Fixed: Damage taken from bosses and monsters is now counted: the report's Damage taken tab and the killing blow of each death are filled in.

## 0.99.2

- Added: Boss mechanic alerts for Sanctuary Ludra (Easy) and Rahu: a popup over the game names the mechanic about to land, says what to do and counts down to the hit, the lethal ones in red with a chime; Ludra's 10-minute enrage is announced a minute early. On or off in Options (Boss mechanic alerts).
- Added: Spatial replay: the boss's facing, its casts with a cast bar, its danger areas, ground markers and mechanic objects, the Colours red and blue teams, and a line from each player to the boss with the skill used. Recorded from this version on; it stays on your PC.
- Fixed: A Sorcerer's Bittercold Wind no longer shows as dozens of unnamed rows when the group has two Sorcerers: its damage goes to the Sorcerer who cast it.

## 0.99.1

- Added: History: spatial replay of boss fights (History → Report → Replay): the arena seen from above, with every player by class and the boss moving in time and the deaths marked, following the replay's timeline. Fights are recorded this way from this version on; the movements stay on your PC and are never uploaded.
- Added: The spatial replay opens in a window of its own, to put on another monitor or full screen (F11).
- Fixed: Sanctuary Ludra (Easy): its bosses are recognized as bosses with their live HP and named in every language, and deaths are dated when they happen.
- Fixed: Ludra: a pull ends when the boss heals back to full, so the phases where nobody can hit it no longer split a pull in two, and a wiped pull is never saved as a kill.
- Fixed: Map: your position no longer jumps onto the boss when you cast on it.

## 0.99.0

- Added: Activities: a checklist of daily and weekly activities for all your characters, as a table (characters × activities) or a list, with the widget's counters per character, the last time each was read, caps, and tasks of your own that stay between restarts.
- Added: Timer window over the game (Options → Events): the next window of every event, the ones in progress first with the time left.
- Added: Event notices: several leads per event (1, 3, 5 and 10 minutes), each event on or off from the Timer page, and a popup that queues events close together instead of showing only the last one.
- Added: Abyss boss times follow the week's server return after the maintenance, so a late return no longer leaves the timers early.
- Added: Field bosses in the Timer: a kill you saw is told apart from a presumed one, and a prediction expires one respawn interval after it was due.
- Added: Meter: "last 5 s" DPS next to the average (Settings → DPS widget), the boss kill estimate next to the berserk timer, "5/8" when the row limit hides players, and the boss HP and your ping in the pill (each can be turned off).
- Added: Meter: total DPS switch in the compact meter, in DPS, Heal and Aggro.
- Added: Meter: in a force or on a battlefield the meter shows your side, with shares of its damage; it lets go of it as soon as the match ends or you leave.
- Added: Heals: the game sends one amount per heal, so overheal and shields are marked as not available instead of being guessed.
- Added: History: a fight's chronological replay (History → Report → Replay).
- Added: History: dungeon runs are saved and stay the same after a restart; Nightmare runs are recognized.
- Added: Trainer on the dummy: goals (free, 1, 3 or 5 minutes, damage) that stop by themselves, your personal best per character, class and goal, and the series of attempts.
- Added: PVP MOD: kills, assists, deaths and Abyss Points, "Killed by" with the killer's name, the season line, sessions saved between restarts, Reset to close a session and New season.
- Added: Online logs: fights waiting to upload survive a restart, and the visibility of automatic and manual uploads is set in Settings.
- Added: Black Market: show pets at MAX (always last) or only the ones you don't own, order by hard to farm, level or name; "?" when no collection is known instead of every pet locked.
- Added: Map and Cube Finder: dense cube and monolith spots are grouped with their count at low zoom (a click zooms in); Cube Finder's zoom keeps the spots within 100, 200 or 400 m in view (Options).
- Fixed: Party: long names, missing combat power and empty slots in the party list.
- Fixed: Boss: after a wipe, pulling the boss again starts its damage, heals and deaths over, and the failed pull is saved whole in the History.
- Fixed: Klaw and Hydraulic Press are no longer counted as bosses.
- Fixed: Pets: a pet's level up in game moves the pet counter.
- Fixed: Daily and weekly resets follow your region's clock (Europe 08:00 UTC, North America 09:00 New York time); logging in on an alt no longer overwrites the previous character's counters.
- Fixed: A death to a monster is no longer counted as a PvP death.
- Fixed: Links opened from the app go straight to your browser.

## 0.5.82

- Fixed: Meter, Map and Cube Finder: with the meter open before the game, a large download on your PC could catch the meter instead of the game, leaving the meter empty and the map without your position until a restart. The meter now ignores web traffic and lets go of a connection that is not the game within 2 minutes.
- Fixed: Widget counters (Daily Dungeon, Shugo keys, Nightmare, Odyle...): they load as soon as you enter the world again, instead of staying empty or old until each one changed.
- Fixed: History: a boss fight with a pause of 10 seconds or more (out of reach, a wipe) is saved whole, not only the part before the pause.

## 0.5.81

- Fixed: Map → Pets and the pet popup: with the meter started or restarted while already in game (no login, no zone change: inside a rift), your kills now count for your active character again: pets reaching MAX leave the map and the pet list as they should, instead of staying at old counts.

## 0.5.80

- Added: Minimap and Cube Finder: a map button, bottom right, always in sight, to pick the map by hand; it still follows the game's map by itself as before. The zone choice left the Options menu.
- Added: Map: when the meter can't tell which map you are on (restarted where you can't teleport or log out), a note asks you to pick your map.

## 0.5.79

- Fixed: Map and Cube Finder: a hidden cube leaves the map 5 minutes after it appeared, as it does in game, instead of staying as a red dot.

## 0.5.78

- Fixed: Map: if you restart the meter where you can't teleport or log out (the Elyos side of a rift), the map now remembers where you were for an hour, and your position shows on the map you open.
- Fixed: Pet popup: after restarting the meter in game, the kills of your collection pets show their card again, without going back to character select.

## 0.5.77

- Added: Dungeon → Sanctuary: the event raid Corroded Decontamination Facility (until December 16): level 45, item level 2,100, 10 players, 7 runs a week, 10,000 Corroded Coin once a week, reset on Wednesday, with its bosses.
- Added: Six new Special pets of the shop: Babymeow, Prissypaws, Azure Flame Kumiho, Glossy Pink Puppy, Little Ghost and Pumpkin Carriage, in the pet lists, the Map and the Black Market panel.
- Fixed: Special pets now say where they really come from: the shop at 16.99 €, and Wandering Merchant Lugi for 3,600 Shugo tokens.

## 0.5.76

- Fixed: Map → Pets: a picked pet that reaches level 3 now leaves the picked list at the top of the panel too, not just the map, so you no longer have to close it by hand.

## 0.5.75

- Fixed: Map → Pets and the Black Market panel: each monster now leads to the pet whose soul it really drops. Variants that look alike were mixed up: Aberrant Odyle Spider showed spots, but it only comes from boxes; its monsters give Mutated Aberrant Odyle Spider.
- Fixed: Pets no monster drops now read "Boxes or Black Market only" instead of "Source unknown", and 27 pets also list Chaotic Middle Reshanta, where their monsters live.

## 0.5.74

- Added: PVP MOD (Options → Windows): your PvP kills, the Abyss Points each kill or assist gave, your Abyss rank, your Rank Points, your place in your class's ranking and how many Rank Points you still need for the next rank (open the game's Rank window to update place and target).
- Added: Map → Pets and the Black Market panel show where each pet comes from: instance, miniboss or elite, Elyos side, Asmodian side or Abyss. Inside an instance its pets come first, marked "You are here".
- Fixed: The Black Market panel opens also when PowerMeter was started with the game already running, and updates the pet levels as soon as the game sends them.

## 0.5.73

- Changed: In an Abyss force or on a battlefield side, the meter shows your force, your party and you, no longer the strangers fighting the same boss. Shares are of your force's damage.
- Fixed: Summons (Spiritmaster spirits and others) showing as a number instead of their owner's name in crowded Abyss fights.

## 0.5.72

- Fixed: Map → Pets: "Show every pet I'm missing" also filters the pet list, hiding the pets at MAX; the switch stays visible with pets picked.

## 0.5.71

- Fixed: PvP in battlefields: your side's damage on the enemy is counted again (it was taken for healing and the meter showed only you).

## 0.5.70

- Changed: The meter hides only when you open the game menu with Esc (and in the Black Market), no longer every time you free the mouse: with the mouse free you can click the meter. It comes back in action mode.

## 0.5.69

- Added: The event alert card can be dragged anywhere on screen and keeps its place.
- Fixed: The meter now really hides while the game's mouse pointer is free over it (Esc, menus, bag, Black Market) and comes back in action mode.
- Fixed: The meter's × and "Start DPS meter" in the dashboard no longer fail with "overlay window not found"; the meter can no longer be destroyed by Alt+F4.
- Fixed: Odyle and the other counters load as soon as you enter the world, also when the game was started after PowerMeter.
- Fixed: More skill icons right: Theostones, Chanter skills, Comrade in Arms, Sorcerer's Dodge, Earth Punishment.

## 0.5.68

- Added: Compact meter: pick the size of names, numbers and column titles (100-130%) and make each bold (Options → Meter). The meter keeps its size.
- Added: Your combat power (CP) next to your character's name at the top of the meter, solo too (Options → Elements to turn it off).
- Added: Black Market pets: a × button closes the panel without buying.
- Added: The meter steps aside while the game shows the mouse pointer over it (Esc, menus, bag, Black Market) and comes back in action mode. A meter on another screen stays. Switch in Options.
- Changed: Compact meter: DPS is the highlighted figure, before the total damage; its column reads "DPS" instead of "/s".
- Changed: The "Soft" background is now clearly see-through, unlike "Full".
- Fixed: Your deaths are counted again.
- Fixed: Missing skill icons (grey wand) in the player breakdown.
- Fixed: The player breakdown no longer grows off screen with many skills: the list scrolls.

## 0.5.67

- Added: Meter: combat power (CP) badge next to each player (Options → Elements to turn it off).
- Added: A party member shown as "#number": click the row and pick who it is among the party's names. The meter also names party members more often when other players are fighting around you.
- Added: Combat history: the Details window now lists the fight's deaths (minute, player, what killed them).
- Added: My characters: each card shows class, level, CP, GS, "Playing now" and the character's counters (Odyle with its bar). A character you play that is not in the list is now added by itself.
- Changed: Training dummy: a party test is now one fight with every player in it, so you can compare.
- Changed: Event alerts: a small card in the bottom right corner that stays until the event starts.
- Changed: The meter hides while the Black Market is open and comes back when you leave the shop.
- Fixed: Switching character no longer stops after playing two characters with similar names (e.g. Angs and Angx); the right one is picked.
- Fixed: Skill icons missing in the combat history and details.
- Fixed: The meter now follows the theme you pick, in compact and full mode.
- Fixed: Compact meter: rows spaced apart, cleaner end-of-fight buttons, bigger close button on the dummy test.

## 0.5.66

- Changed: Meter: the settings button now opens a floating Options window you can drag anywhere on the screen (it remembers where you left it). It holds all the meter options, counters, training dummy, windows and layout; the panel under the meter is gone. Your choices are kept.

## 0.5.65

- Added: Event alerts now pop up in their own big card at the top centre of the screen (like the pet card), with the event name and a live countdown; they no longer sit inside the meter.
- Added: Meter: class colours on the bars and coloured class icons in compact mode too; skill icons in the player details and in the training dummy test.
- Changed: Meter: one settings button only (bottom right) that opens Customize, with the counters, the dummy, Window controls and More settings inside.
- Changed: Counters: only Odyle is shown by default; turn the others on one by one in Customize. They no longer get cut off or overlap the meter.
- Fixed: Compact meter: status text no longer cut off (a coloured dot, details on hover), more readable over bright backgrounds, cleaner error card, window buttons no longer cover the boss row, no coloured frame round the meter on a capture error.

## 0.5.64

- Added: Controls window over the game (button on the meter and in the dashboard): show or hide the DPS meter, History, Map, Cube Finder, ping, event alerts and counters, start a training dummy test, and "Move windows" to line windows up on a grid (the grid can be hidden; 8, 16 or 32 px).
- Added: Combat history: new Deaths tab (who died, at what minute, and the last hit they took), and a "Viewing" bar on every tab that shows clearly whose skills, timeline, rotation, damage taken and healing you are looking at.
- Added: Compact meter redesigned, with a Customize panel: presets, columns (total, per second, share, deaths), row density, visible players, background and bar colour.
- Added: Training dummy: DPS, crit/back/parry/perfect/double rates and the skills you used in the same window, in both meter modes; start it from Customize or from Controls.
- Fixed: Clicking a player (or yourself after a dummy test) showed empty details in All mobs and dummy mode: stats and skills now show.
- Fixed: Training dummy sometimes missed hits: a dummy that was already in view when PowerMeter started now counts.
- Fixed: Playing a character of another Steam account kept the previous character's name and class on the meter and in the dashboard: they now follow the character the game says you are playing.
- Fixed: Meter: the timer no longer overlaps the AGGRO tab, the status text is no longer cut off, no doubled timer and no empty space under the rows; the share % no longer changes with the number of visible players; slightly rounder corners.

## 0.5.63

- Fixed: Pets: each level now has its own target, 5 souls to unlock, 25 for level 2 and 75 for level 3 (105 in all). Level 1 pets now count x/25 and move to level 2 at the right kill, instead of always counting to 75.

## 0.5.62

- Fixed: Black Market pets: the panel now stays open as long as you are in the shop, and closes 5 seconds after you are back in the game (the mouse pointer is hidden again). It no longer closes 15 seconds after the last tab.

## 0.5.61

- Added: Packet log (Settings): with it on, the game's other connections are logged too, not only the combat one. It helps find what the game sends when the Black Market closes.

## 0.5.60

- Fixed: World map: pets are now found in the Abyss too. Chaotic Lower Reshanta shows the spots of its pet monsters, and the new Chaotic Upper Reshanta map is added with its pets, your position and follow. A few more pet monsters in Verteron and Altgard are shown too.

## 0.5.59

- Changed: Black Market pets: like the pet popup, the panel now shows only once the game has sent your collection (on login, teleport or zone change), so its levels and counts are always the game's own.

## 0.5.58

- Fixed: Pet popup: with PowerMeter started after entering the game, the count could be wrong (an old collection or another character's), even show MAX too early, and then start counting again. It now waits for the game's own collection, sent on login and on every teleport or zone change, and always counts from it.

## 0.5.57

- New: Black Market pets: the panel has its own window: drag it by its title and it stays where you put it.
- Changed: Black Market pets: the level pips take the colour of the pet's category (Cogni blue, Feral red, Nature green, Varian gold, Special teal), and the panel closes 15 seconds after the last tab you open or the last purchase.

## 0.5.56

- Fixed: Black Market pets: pets marked Sold Out are no longer listed, even when you bought them before starting PowerMeter.
- Changed: Black Market pets: the panel closes 30 seconds after the last tab you open or the last purchase (it was 60). The game does not tell when the shop closes.

## 0.5.55

- New: Black Market pets: when you open the Black Market, a panel under the pet popup lists the pets on sale that are not at MAX yet, with their level and progress (for example ●●○ 12/75), the ones you don't have yet, and a "Hard to farm" tag for pets that are rare on the map or only come from bosses, dungeons and events. A pet you buy leaves the list. Turn it off in Settings > DPS Widget > Black Market pets.

## 0.5.54

- New: Pet popup: every kill that counts for a collection pet shows a small card at the top of the screen with the pet's icon, name and progress (for example 45/75, or MAX). It lets clicks through and never takes focus from the game. Turn it off in Settings > DPS Widget > Pet popup.

## 0.5.53

- New: Builder: the Wings tab works: pick a wing of your faction and its enchant level (+0 to the maximum); its stats add to the build.
- New: Builder: the Titles tab (it was "Achievements") lists every title by category with search and grade filter: the stats when equipped, the bonus for owning it and how to get it. The equipped title's stats add to the build.

## 0.5.52

- New: Home: the News card shows the latest official AION 2 announcements and patch notes; click one to open it in your browser.
- New: Dungeons: a Hard tab with the Hard level of every Expedition dungeon, a Transcendence tab with Deus Research Base and Shattered Arkanis and their four levels, and a Sanctuary tab with the Abyssal Forge: Ludra raid (Normal and Hard, 10 players, 1 entry a week). Deus Research Base and Shattered Arkanis are also in Exploration.
- Fixed: Timer: event times match the European servers: Artifact Siege and the Executors on Thursday and Saturday (21:10 and 21:40), Argo, the Spirit King every day at 10:30 and 22:30, the right length for bosses, sieges, Dimensional Invasion and Arena of Tactics, and the resets no longer shift with daylight saving.

## 0.5.51

- Fixed: Home, recent fights: the result (Killed / Not killed) and the group DPS show instead of a dash; hover the result for what it means. The Position column is gone.
- Fixed: Home: the News card no longer says it arrives after the Aion 2 launch.
- Fixed: Timer: an event rule with no minutes listed no longer freezes the app.
- Changed: Home, Characters and Builder: your combat power is the current one the game shows, no longer the highest ever reached, so it goes down when you take off a piece.

## 0.5.50

- New: Settings > General: Start with Windows works. PowerMeter opens with the PC, so it is already running when you enter the game and the widget's counters update without logging out and in again.

## 0.5.49

- Changed: Minimap and Cube Finder: hiding in game menus only happens when the minimap lies over the game; moved to another monitor it stays on screen instead of blinking each time the pointer is freed.

## 0.5.48

- New: DPS widget: the Nightmare counter joins the others (Nightmare, Daily Dungeon, Beritra, Shugo, Odyle), and every counter has a new, sharper icon.

## 0.5.47

- Changed: DPS widget: the Daily Dungeon counter has its own icon from the game.

## 0.5.46

- Fixed: DPS widget, compact and Interface: the entry and key counters always show, with a dash until the game sends them; the last values read for a character show from the start, before the next login.

## 0.5.45

- New: Minimap: your dot moves more like real time: it asks for your position 4 times a second and glides to each new place, and the map glides with it while following you. On a mount it now keeps up; in flight the game sends your position only on take-off and landing.
- New: Minimap and Cube Finder, Options: a Zoom slider picks how close the minimap follows you, still keeping you in the middle.
- New: DPS widget: Beritra keys join the counters, and every counter has the game's own icon (dungeon, Beritra, Shugo, Odyle).
- Fixed: DPS widget, Interface mode: the counters and the character bar no longer hide under the timer; the window also grows when the top row appears.

## 0.5.44

- New: DPS widget: your Daily Dungeon entries, Shugo Festival keys and Odyle, as the game shows them (base (+charged) / max), next to your character, and in the right-hand column in compact mode. They update when you log in, change character or spend one.
- New: Minimap and Cube Finder: they hide while a game menu is open (bag, map, menus: when Aion 2 shows the mouse pointer) and come back when you close it. Options, Hide in game menus: turn it off if you play with the pointer always free (Aion 1 controls).

## 0.5.43

- Changed: DPS widget, compact mode: new three-column layout. Ping, DPS/HEAL/AGGRO, settings and minimise in a column on the left; target, players and their DPS with the share under it in the middle; total DPS at the bottom; a column on the right ready for the entry and key counters.

## 0.5.42

- Changed: World, Cube Finder: the menu entry opens the Cube Finder widget straight away (the dashboard page was the Map page again).
- Fixed: Cube Finder widget: full screen works (it showed a permission error).
- Fixed: Minimap and Cube Finder: they open square, the shape of the map, instead of leaving an empty band.
- Fixed: DPS widget, compact mode: the character name in the top row reads in full; the event notice wraps beside it.

## 0.5.41

- New: World, Cube Finder: the map on hidden cubes, teleports and villages only, with its own settings, and a button to open it as a widget over the game.
- Changed: Minimap: new look. The hidden cube compass sits top left on the map (direction, distance, height), and the Next cube button is in the icon column.
- Changed: Minimap: a new Options button holds the lock, Map, Icon and Compass Opacity and the map choice; zoom is on the mouse wheel only.
- Changed: Map: the hidden cube guide button is gone; the guide is now the compass of the minimap and of Cube Finder.
- New: DPS widget: a row over the header shows the active character, and the event notice moved there, in red, pulsing until the event starts.
- Removed: DPS widget: the DPS over time chart, for a more compact widget.

## 0.5.40

- Fixed: Timer and widget alerts: the Reshanta bosses are on the EU schedule: Watcher Kaira every 3 hours from 01:00, Guardian Lord Nahma Sunday and Friday 21:10, Executors Tamasa, Argo and Kaira Monday, Thursday and Saturday 21:40 (they were 7 hours off). Artifact Siege at 21:00, and the Arena of Tactics (11:00 and 19:00) is new.
- Fixed: DPS widget: an event notice with two events starting together wraps instead of cutting the names.

## 0.5.39

- Fixed: Timer, All tab: the Shugo Festival shows with every Spacetime Rift it opens with (it was listed only at its next hour, so the rifts looked alone), and events starting together sit together with the time shown once.

## 0.5.38

- New: Timer: Dimensional Invasion (every hour at half past), the Artifact Siege in a new Sieges tab, and Executor Kaira.
- Fixed: Timer and widget alerts: event times follow the EU servers' clock through daylight saving; since 25 October they showed an hour early.

## 0.5.37

- New: Minimap: a hidden cube that just appeared shows bright yellow, one already standing fire red, both a size up on your dot.
- Changed: Minimap: following you, it zooms in close on your position by itself; dragging or zooming out pauses it for 10 seconds, then it picks you up again.
- Fixed: Hidden cubes: a cube no longer drops off the guide and the minimap as soon as it is out of sight; it stays until it is really gone.
- Fixed: Minimap: switching to the map you are on works again after a zone change (Elyos, Asmodian, Abyss).
- Fixed: A cut-off effect record no longer upsets your position.

## 0.5.36

- New: Minimap: it follows you, keeping your position in the middle as you move. Drag the map to look elsewhere; the crosshair button brings it back to you.
- New: Hidden cube guide: resize the window by hand; the card shrinks or grows with it.
- Changed: Hidden cube guide: the distance count is quicker, so it keeps up with your position in a fight.

## 0.5.35

- Changed: Hidden cube guide: the compass stays north up like the game's minimap; the arrow points at the cube and a cone shows where your last skill aimed.
- New: Hidden cube guide: the distance counts down to the new value when your position updates.
- New: Minimap: a hidden cube that just appeared keeps pulsing, so you spot it at a glance.
- Changed: Hidden cube guide: bigger window and text, easier to read over the game.
- Fixed: Hidden cube guide: the window no longer opens too short, cutting the list and the bottom lines.
- Fixed: DPS widget in compact mode: the mode's name sits centered in its row again instead of touching the line above.

## 0.5.34

- New: Hidden cube guide: it lists every cube spot around you (within 100 m) with distance and direction, and arrows show if the cube is above or below you, with the height difference.
- New: Hidden cube guide: the compass turns to where you aimed your last skill (the game's crosshair), so the arrow says ahead, left or behind; after a minute without skills it goes back to north up.
- New: Your position updates far more often: also with buffs, heals and every effect you cast, dashes on the ground and server corrections, so casters no longer need to attack to update the guide and the minimap.
- Fixed: A dash no longer moves your dot on the minimap to the corner of the map.
- Fixed: DPS widget: a boss no longer turns into a "PvP" fight with only part of the group (the boss was taken for another player's summon, and the others' damage was lost).

## 0.5.33

- New: Hidden cube guide: a small window over the game that points at the nearest hidden cube on your map, north up, with the distance. It updates when you teleport or use a skill (the game doesn't send your position while you just walk).
- New: Hidden cubes: when a cube appears near you, the guide points at it with a sound and a flash and the map marks it; once it is opened it goes away.
- New: Map: 2,811 hidden cube spots, every place a cube can appear, replace the 226 shown before.
- Fixed: DPS widget: after you enter a new instance, players from your previous group no longer show up with their old names or damage.
- Fixed: DPS widget in compact mode: the end-of-fight, uploaded-log and error boxes fit in the window again, with no buttons off the edge or over the text.

## 0.5.32

- New: Minimap: it switches by itself to the map you are on (Elyos, Asmodian or the Abyss), and your last known position shows in the Abyss too.
- Fixed: Fight history and details: a Sorcerer's Fire Wall no longer shows up as an extra unnamed player; its damage goes to the Sorcerer, in fights saved before this update too.
- Fixed: DPS widget: a language changed in the dashboard applies to the widget right away.
- Fixed: Settings: the on and off states of the switches are easier to tell apart in the PowerMeter theme.
- Changed: The old settings panel left inside the DPS widget is gone (every option is in the dashboard).

## 0.5.31

- New: Minimap: a dot shows where you last were on your faction's world map. It moves when you teleport or use a skill (the game doesn't send your position while you just walk), so after a kill you can see if you are on the right spot.
- New: Minimap: it opens on your faction's map (Asmodian or Elyos) when the faction is set on your character; a map you pick by hand stays until you play a character of the other faction.

## 0.5.30

- Fixed: Pets: a pet goes up a level as soon as its progress reaches 75 (level 3 shows MAX), instead of stopping at 75/75.
- Fixed: Pets: if you start the app while you are already in game, the progress counts your kills from the last collection read, instead of standing still until your next login.
- Removed: Settings > DPS widget: the "Scale" and "Visible columns" options, which did nothing.

## 0.5.29

- Fixed: The ping on the DPS widget works: it is now measured on the connection itself (your packet to the server and back), since the game's own ping can no longer be read.

## 0.5.28

- Fixed: DPS widget, Compact layout: the mode's name (for example "PowerMeter" or "Boss Targets") is no longer oversized.
- Fixed: Minimap and Character Builder, pets: the family names shown on hover are no longer hidden under the pet cards; the first filter is "ALL" in every language.

## 0.5.27

- Fixed: Pets: the progress of each pet now moves with every monster you kill for it, instead of staying at the value read at login.
- Fixed: DPS widget: a Sorcerer's Fire Wall no longer shows up as an extra unnamed player (#id) in a full party: its damage goes to the Sorcerer who cast it.

## 0.5.26

- Fixed: The character you are playing is recognised again when you log in or switch: another player's name (for example a stranger near you) could be taken as yours, and the dashboard and the widget followed it.

## 0.5.25

- Fixed: The ping on the DPS widget (signal bars, value and the colour of the live dot) works again: the game changed how it times its ping, so the app never got a value; it now measures it from your request to the server's answer.

## 0.5.24

- Changed: The lock of the DPS widget and of the minimap now only keeps the window in place: every button stays visible and clickable, and clicks no longer pass through to the game. The settings switch and Ctrl+Alt+L do the same.
- New: DPS widget: the signal at the top left shows your real in-game ping, green with full bars, amber when it rises and red when it is high, with the value next to it.
- Changed: The DPS widget and the minimap have square corners, in the style of the game's own icons.
- Fixed: Settings: the DPS widget lock switch now follows the lock when you change it from the widget or with the hotkey.

## 0.5.23

- Changed: The DPS widget stays visible when you leave the game (Alt+Tab) instead of going to the taskbar. To hide it outside the game, turn on "Auto-hide meter" in Settings > DPS Widget.

## 0.5.22

- Fixed: The minimap can be moved again: since 0.5.20 it stayed where it was.

## 0.5.21

- Fixed: Alt+Tab out of the game no longer freezes the mouse: with the minimap open, the app you switched to kept losing focus to it every second and a half.

## 0.5.20

- Fixed: Minimap: moving it no longer snaps it to the screen edges or corners or maximizes it on a double-click, so it stays where you put it, also over the game's own minimap.
- Fixed: Minimap: resizing it keeps the map's zoom and center instead of starting over from the whole map.
- Fixed: Using the minimap no longer hides the DPS widget, and no longer stalls the mouse.
- Fixed: Minimap pets: the pet list is compact, with a small thumbnail next to the name and level; the Map page keeps the big cards.

## 0.5.19

- New: Minimap: the Map widget is now a see-through minimap over the game, styled like the in-game one, with Map opacity and Path opacity sliders, side buttons (move, filter, pets, full screen, zoom) and a lock that lets clicks pass through to the game.
- New: Minimap filters: a "Gathering" menu with every resource by its in-game name (Asvata, Calendula, Azpha, Odyle...) and its own icon, and a "Layers" menu with the other markers; both have Select all / Deselect all. The big map has them too.
- New: Minimap pets: pick a family and a pet and its monsters show as dots on the minimap, with the name on hover; completed pets never show.
- New: Themes: the widget's colour themes (PowerMeter, AION2, Asmodian, Elyos, Ember, Frost, Obsidian, Cogni, Fera, Natura, Varian) now style the whole app, one choice for the widget, the dashboard and every window.
- New: DPS widget settings are now in the app, in Settings > DPS Widget; the widget's gear button opens them there.
- New: Event alerts can also show a popup on the widget with the event and its countdown, for 3 to 30 seconds (8 by default); on or off in the settings.
- New: Character Builder: each item shows its bonus stats and manastones read from the game, and the bonus stats count in the totals (the few whose stat is not certain yet are shown as #id and left out; manastones show their tier only, as the game sends no value).
- New: Character Builder: Arcana stats count in the totals, and main stats (Time, Life, Freedom, Justice, Illusion and the attributes) add their derived stats as the game's conversion table says.
- New: Character Builder, Pets: each pet shows its effects at levels 1, 2 and 3, and Owned effects shows the collection total by family next to the Insight options; the collection now counts in the stats.
- New: Gear Viewer: set the enhancement of each compared item and pick its bonus stats (or type them in), so the comparison is the real one.
- Fixed: Character Builder: item levels match the game (base + enhancement + manastones).
- Fixed: Character Builder: Arcana worn in game are recognised and filled in automatically like the rest of the gear.

## 0.5.18

- New: Map widget: the interactive map opens in its own window over the game (button on the Map page), with a full screen button on both the widget and the page (Esc leaves).
- New: Map layers for gathering (Od, gems, metals, herbs, shellfish, vegetables, wood, berries) next to hidden cubes and the other markers, each one on or off and remembered.
- New: Map, Pet panel: pick pets (for example Kuru Overseer and Kuru Worker) and the map shows exactly where their monsters are, with the name on hover. Completed pets (level 3) never show, so you only see what you still miss; "Show every pet I miss" puts them all on the map.
- New: Character Builder, Pets: each pet shows where it lives, with "Show on map" opening the Map widget on it. Family icons are the game's own, with the family name on hover.
- New: Character Builder, Pets: owned effects are read from the game at login and counted in the stats (24 of the game's options; the few whose stat is not certain yet are left out).
- New: Character Builder: an item the game data does not have yet (for example Spiritforged Guard) can be identified once from the list; it is remembered and shared, so it is known for everyone.
- Fixed: Character Builder: Arcana you wear are read from the game and counted in the stats.
- Fixed: Character Builder: enhancement above +15 (+16 to +20) is shown at its real level and its extra bonuses are listed; where the published values stop at +15, the +15 bonus is used and the panel says so.
- Fixed: DPS widget: no extra 6th player in a 5-player instance (healers or buffers nearby, or the same player on a new id after dying).
- Fixed: DPS widget: a player who changed id (death, reconnect) keeps their damage and their name instead of restarting from 0 or showing as #id; a missing name is taken from the party list.
- Fixed: DPS widget: the meter resets cleanly between two bosses, also when you pull the same boss again or change zone.
- Fixed: Closing PowerMeter now closes it for good: the hidden widget no longer stays running in the background and blocking the next start.

## 0.5.17

- New: Events, Field bosses tab: "Respawns from your kills". When a field boss dies with PowerMeter running, you see when it comes back (kill time + its respawn time), with a countdown and "Should be up" once the timer runs out. Covers the 48 Verteron and Altgard bosses; respawn times are estimates.

## 0.5.16

- Changed: Events: the "All" tab shows only the next Shugo Festival, so rifts and bosses are no longer buried under 24 rows a day; the Events tab still lists every one.

## 0.5.15

- Fixed: Resizing the widget now scales everything inside it (text, rows, icons), not just the frame. Dragging the height still adds room for rows.
- Fixed: "Window opacity" and "Meter bar opacity" in the Settings window now change the widget right away.
- Fixed: "Target name size" also changes the title shown when no boss is targeted.

## 0.5.14

- Fixed: Dragging the "Target name size" slider no longer makes the meter flicker and fill up the RAM: the Settings window and the meter kept sending each other the old and the new value.
- Changed: Organizer: the Timer page is now called Events; the Shugo Festival and Spacetime Rift pages are gone (both are in Events).

## 0.5.13

- New: Timer page redesigned: countdowns for the next Rift, event, field boss and reset; tabs All / Rift / Events / Field bosses / Resets; a timeline by day with each window's start, end and countdown.
- New: Choose when event alerts arrive: 1, 3, 5 or 10 minutes ahead. The widget alert follows the same setting.
- Changed: The event sound now plays only from the widget, so it never rings twice.

## 0.5.12

- Fixed: Your own row no longer shows a number (#6653) instead of your name after the automatic reset between two bosses: PowerMeter follows your new id when the game does not resend your name.
- Fixed: Event alerts: every Shugo and world boss gets its own alert 10 minutes ahead, also when several start a minute apart (one line each); closing an alert no longer hides the next ones, and a failed load retries after a minute instead of an hour.

## 0.5.11

- Changed: Widget: the top bar, the boss row and the footer stay solid; the opacity setting now only thins the player list, so the buttons stay readable over a bright game.

## 0.5.10

- Fixed: The widget stayed on "Not connected" / "no packets" even after PowerMeter had connected to the game: it now follows the connection every few seconds.

## 0.5.9

- New: When PowerMeter cannot connect to the game, the widget says why (no packets from the network adapters, no game packets, game window not recognised…) and "Copy diagnosis" copies a report to paste in Discord.
- Fixed: Wi-Fi: network adapters are no longer opened in promiscuous mode, which on many Wi-Fi drivers captured nothing at all.
- Fixed: Network adapters that tag their packets (Killer and other gaming adapters) are now read.
- Fixed: The "not connected" warning never appeared: the widget took "no port yet" for a port.
- Changed: Widget: Reset is in the footer, bottom left.

## 0.5.8

- New: Redesigned widget: DPS / HEAL / AGGRO tabs, boss name with HP bar, ranked rows with class-coloured DPS bars. The Compact layout follows the same style.
- Changed: Widget layouts are now just "Interface" and "Compact". The Classic layouts are gone: if you used one, you move to the matching new layout.
- Fixed: PowerMeter finds the game even when its window has a different title (for example "AION 2"): it recognises it by its program.
- Fixed: Npcap installed without "WinPcap API-compatible mode" now works; if Npcap cannot start, the widget says so.
- Fixed: Network adapters turned on after start (VPN, ExitLag, Wi-Fi after sleep) are captured without restarting, and the meter no longer stays stuck on a dead connection.
- Fixed: World map: markers and zone borders were upside down (Asmodian cubes in the sea). Now they sit on land on every map.
- Changed: Supporter: the three Patreon plans unlock everything; they differ only in billing period and discount.

## 0.5.7

- New: Character Builder: Pet tab: your pet collection as in the game's Pet window (categories, level, progress x/75, MAX), opened with "Show pets". PowerMeter reads it from the game at login; you can also mark pets by hand. The count matches the game (Special pets excluded).
- Fixed: Character Builder: a worn item missing from the item data (like the Cleric's guard) stays in its slot instead of disappearing.
- Fixed: Switching character in game now switches the whole Character tab, Character Builder included, not just the header.

## 0.5.6

- New: Fight report: the damage of every hit is now recorded, so a selected time range shows each skill's real damage, not an estimate (fights from now on).
- New: Trainer in the widget too, Compact Beta included: the target icon in the footer.
- New: Trainer: a Restart button runs the countdown and the reset again.
- Fixed: Your character is recognised even when PowerMeter starts while you are already in the game: no more number instead of your name.
- Fixed: Trainer: it measures again (it stayed empty), and the widget no longer switches it back to PVE.
- Fixed: "Only my DPS" in the widget now hides the other players.
- Fixed: Compact Beta widget: the top bar stays readable on hover (it showed only "I").

## 0.5.4

- New: DPS Meter: Trainer mode: a 3-2-1 countdown, then your DPS on the training dummy only.
- New: "Only my DPS" flag in the widget footer and in the DPS Meter: hides everyone else.
- New: Fight history: training dummy tests are saved as their own fights, a few seconds after you stop.
- New: Compact Beta widget: animated DPS bars, cleaner rows and a Reset button in the footer.
- Fixed: Reset no longer turns party members into numbers: names and classes stay.
- Fixed: Switching widget layout shows names and classes right away, never a number.
- Fixed: Classic layout and widget history: class icons were missing.
- Fixed: Fight report: clicking a name selects that player, and the time range no longer flickers while you drag.

## 0.5.3

- New: Admin panel inside the app: admins open it from Settings. The web panel is gone.
- Fixed: Items that had no icon (such as Wrathful Mind) now show it, from the official game icons.
- Fixed: Dungeons: Conquest cards are no longer always red: they unlock with your character's Gear Score.
- Changed: Dungeons: a dungeon opens only once your Gear Score unlocks it; locked ones stay closed.

## 0.5.2

- New: Admins open the new web admin panel from the Supporter page.
- New: A suspended account sees a clear message when signing in.
- Changed: The app sends its version to the PowerMeter server, to see which versions are in use.

## 0.5.1

- Changed: Crafting is simpler: the item you pick with its materials beside it, below it only the next step with its materials, then the table of the materials you need and the ones you have.
- Changed: Crafting: the item list is wider and easier to read.
- Changed: Crafting: the quantities you have are one inventory per character, shared by every item.

## 0.5.0

- New: Crafting redone: Alchemy, Blacksmithing, Cooking, Armorsmithing and Handicrafting tabs, each with its own sub-categories.
- New: Crafting tree: pick an item and see its whole chain, from the base to the last step, with every material; start from an intermediate item to see the rest of the chain.
- New: Crafting inventory: enter the materials you already have and mark the steps you crafted; they come off what is still missing, saved per character.
- New: Widget: DPS, HEAL and AGGRO tabs: damage, healing done and damage taken by every player.
- New: Widget: the Copy button copies the fight as an image: paste it on Discord with Ctrl+V.
- New: Builder: your real Gear Score and Combat Power, read from the game.
- New: Dungeons: unlocked by your character's Gear Score, with how much is missing for the locked ones.
- New: Builder: Pet, Wings, Pantheon, Achievements and Closet sections (coming soon).
- Changed: Fight history (widget and dashboard) shows the last 10 fights, with a button to show 10 more.
- Changed: Widget: the Build and Lobby tabs are removed.
- Fixed: Widget: switching tab no longer resizes the widget.

## 0.4.9

- New: Roles: everyone starts as Player with a full 30-day trial (Discord login and a Discord account at least 8 months old); then Party, rotations and Gear Viewer are for the plans. Patreon plans are coming soon.
- New: Dungeons page redone: Exploration and Conquest cards with entry requirements, rewards and drops.
- New: Builder: the skill bar is shown as in game, every set with the skills chained above each slot (stigmas included).
- New: Widget: Copy button for the fight's DPS, ready to paste on Discord.
- New: Widget: volume of the event alert in the settings.
- New: After a character switch, a hint suggests a teleport to refresh the character.
- Fixed: Switching character switches the whole profile, Builder and Daevanion included.
- Fixed: Widget resize: no more transparent edges blocking the game, size remembered, the minimized icon can be dragged.
- Fixed: An Npcap already installed is recognised: no request to install it again.
- Fixed: Quests: the list no longer starts with unnamed quests.
- Changed: Packet and debug logs are only for the Debugger and Admin roles.
- Changed: Calculators and Armory removed.
- Changed: Terms and privacy updated: you will be asked to accept them again.

## 0.4.8

- New: Builder: each god of the Daevanion tab shows its board in small, with the nodes you took; the magnifier enlarges it.
- Fixed: The top bar follows the character you switch to in game (the game window title kept bringing back the previous one).
- Fixed: Builder: your skill bar is read when you enter the world, not only when you change it.
- Fixed: Skill Database and Daevanion: every skill shows its icon.

## 0.4.7

- New: Report: Inspect shows the gear of the other players in the fight (weapon, armor, necklace, earrings, with enhancement).
- New: Builder: your Daevanion comes from the game, points per god; click a god to see its Daevanion skills.
- New: Builder: the Skills tab shows your skill bar in game, per character.
- New: Builder: enhancement levels (+N) are read from the game.
- New: The widget event alert plays the Timer sound, if you turned it on.
- Fixed: Widget: “Average DPS by class” shows the fight on the meter instead of fixed numbers.
- Fixed: Runes and amulet now show in the gear taken from the game.
- Fixed: Report and Skill Database: icons for many more skills (damage over time, Theostones, renamed skills); every game skill is listed.
- Fixed: Widget: more space between the event alert and the boss bar.
- Fixed: Chanter and Templar icons in their class colors.
- Fixed: A Ranger's guard is kept in the off-hand slot.

## 0.4.6

- Fixed: Builder: the gear is read again when you enter the world (a large login packet was being dropped, so the current gear stayed empty).
- Fixed: The gear goes to the character you are playing: switching character no longer saves the new one's gear on the previous one.
- Fixed: Gear taken from the game now shows the item icons.

## 0.4.5

- New: Builder: your current gear comes from the game (read at login and on every change), with item stats and enhancement levels.
- New: The widget warns 10 minutes before an event (rift, world bosses, Shugo Festival, resets) with a countdown.
- Fixed: Report: only real players, named as in the logs; no more grey rows with numbers.
- Fixed: A character already in your list is recognised even if its name was typed slightly differently: no prompt to create it again.
- Fixed: Items: the shield shows as off-hand for every class.

## 0.4.4

- New: The meter switches mode by itself: BOSS at a boss, PVP against players, PVE for everything else.
- Changed: TRAIN is gone: training dummies count as PVE, in the widget and in the dashboard.
- New: RESET button always visible in the widget, next to the mode selector.
- New: Boss kills are uploaded automatically (when signed in, can be turned off in Settings); log pages show only in-game character names.
- New: Rankings (biggest hit, fastest kill, party DPS) and the best players of each class in Class stats.
- New: Rotation tab in the Report; the Report opens your last boss with the dungeon and Boss 1/2/3.
- New: History grouped by dungeon, with a real Dungeon filter.
- New: Skill Planner fills the skill bar from the game; passives as points, level 1–20.
- New: Builder with current and wanted gear and the stat difference.
- New: Item filters (category, slot, grade, level, trade, faction, source, class); Gear Viewer can select, compare and pin.
- Fixed: The widget no longer freezes when switching mode, and the STAGGER bar updates without new damage.
- Fixed: Lost packets recovered and lower latency: the meter follows the fight in real time.
- Changed: Marketplace removed.

## 0.4.3

- New: When an update is available, a window shows it as soon as you open the app, with Update now and Release notes buttons.

## 0.4.2

- New: STAGGER bar under the boss HP bar in the widget, with the real gauge: it drops with your hits and shows when the boss is broken.
- Fixed: The widget and its Settings now follow the chosen language (they stayed in English in the installed app).
- Fixed: Daily and weekly resets at 07:00 UTC, shown in your local time.
- Fixed: Your own HP no longer mixes with the monsters' HP.

## 0.4.1

- Changed: New DPS Meter widget design: bigger, easier to click buttons, clearer boss bar and player rows with class icons.
- New: Class average DPS view in the widget, from the button next to the lock.

## 0.4.0

- New: Database: search, items, NPCs and monsters with their drops and a Map button that shows where they are, quests, dungeons, crafting and skills, with the game data.
- New: Gear Viewer with the game data.
- New: Timers: 9 recurring events in your local time, with a countdown and an optional sound.
- New: Daevanion Planner: the game's Daevanion boards, pick the nodes and see the stats and skill levels they give.
- New: Character Builder: base stats, enhancement levels and an estimate of CP and DPS for the build.
- Changed: PowerMeter is described everywhere as an unofficial, amateur project made for the Aion 2 community.
- Fixed: the game is detected reliably when launched from Purple.
- Fixed: DPS and damage no longer turn negative on very large multi-hit attacks.
- Fixed: heals from a healer who has not used a skill yet in the fight are no longer lost.
- Fixed: in My characters, clicking a character opens its build in the Character Builder directly.
- Fixed: the Character Builder no longer shows likes and replies that do not exist: a build starts at 0.
- Fixed: a monster's card is no longer empty, and the Map button opens its map in a popup.
- Fixed: Gear Viewer shows each piece once instead of twice.
- Fixed: Dungeons lists every dungeon, each once.

## 0.3.9

- Changed: updated Terms: in Recluta and Daeva, the Database, Gear Viewer, crafting helper and calculator are included once official game data is available. You will be asked to accept the Terms again.

## 0.3.8

- Removed: Database, Gear Viewer, Armory, Daevanion planner, Crafting, Calculators and Marketplace show "Official data coming" until official game data is available.
- Removed: the Character Builder keeps skills, description and comments; gear, stats, Gear Score and collections will return with official data, and the gear saved in your builds has been cleared.
- Removed: Build community lists only your own builds; community builds, favorites and the spawn points on the map are gone.
- Changed: Spacetime Rift and Shugo Festival show only the details confirmed by NCSOFT; the Rift portal stays open 15 minutes.

## 0.3.7

- Changed: Recluta, Daeva and the free trial work on 1 PC per account, Empyrean on 2; after moving to a plan with fewer PCs, the PCs registered first keep access.

## 0.3.6

- Fixed: the Supporter page no longer turns the window black when the admin panel lists users; if a page ever fails, it shows the error with a retry instead of a black window.

## 0.3.5

- New: Monsters found inside a dungeon show the world map with the dungeon entrance and a link to the dungeon (Found inside), and monsters of Verteron's Illusion Curtain layer are now on the Verteron map.

## 0.3.4

- New: Supporter plans on Patreon (Recluta 3 €, Daeva 7 €, Empyrean 15 € a month). The meter and most tabs stay free; Database, Fight report, Online logs and Rankings need Recluta, Party, Crafting and Calculators need Daeva. Locked tabs stay in the menu with a padlock and a blurred preview.
- New: 14-day free trial of everything, once per Discord account: sign in with Discord to start it.
- New: a plan works on up to 2 PCs per account (a PC frees its place after 30 days unused), and the free trial is one per person, tied to both the Discord account and the PC.
- New: Supporter page: your plan and where it comes from, link or unlink Patreon, and the plans side by side.
- New: Build community shows the community's builds, with class, tag, region and search filters; open any of them in the Character Builder and duplicate it to make it yours.
- New: NPC, monster and dungeon cards show a minimap of where they are, and quest cards show where the quest giver, the targets, the turn-in NPC and the dungeon are. Added the Poeta, Ishalgen, Eltnen and Morheim maps.
- Changed: "Your builds" lists only the builds you created or duplicated; "Liked" is now "Favorites" and is kept after a restart.
- Changed: maps load only the part you are looking at.

## 0.3.3

- New: NPCs and monsters in the database show their spawn points on the map (Show on map), for Verteron, Altgard and Reshanta.
- Changed: the main build is now per character, not per class: two characters of the same class keep separate gear. Until a character edits its own, it starts from the previous shared build.
- Changed: character cards in My characters show the Gear Score of the character's main build (owned / target, the same numbers as the Character Builder) instead of an always-empty CP; the top bar no longer shows it either.
- Fixed: a build opened from a character's card uses that character's Arcana and Daevanion, not the active character's.

## 0.3.2

- Fixed: in My characters the whole character card opens its build (before, only the name did, with no visual hint).
- Fixed: the meter follows the character you are actually playing, read from the game; making a character active in My characters no longer changes who the meter tracks.

## 0.3.1

- New: Before you start: the full Terms and conditions and Privacy policy (English, Italian, German, French, Spanish, Portuguese, Russian) must be accepted before PowerMeter reads any combat data. Existing users accept them once at the next launch.
- Changed: "Open widget" is now "Launch DPSMeter".
- Changed: meter modes are shown as BOSS, TRAIN, PVE, PVP, in this order, in the meter, History and Settings.
- Changed: clicking a character's name in My characters opens its build without changing the active character.
- Changed: the update window groups the release notes by type (new, changed, fixed) and is easier to read.
- Fixed: Gear Viewer listed most pieces twice (the same item exists once per faction); now each piece appears once.
- Fixed: the build header showed placeholder like and comment counts instead of the build's real likes.

## 0.3.0

- New: Online logs: the fights you uploaded, with link, visibility (public, unlisted, private) you can change, views, ranking position and delete.
- New: Class statistics: average DPS per class on each boss, most played classes and weekly trend, from the public logs uploaded by the community. The same fight uploaded by several party members counts once.
- New: Gear Viewer: every equipment piece with filters, search and sortable stats. Select items to Pin them at the top or Compare them side by side, with a green arrow on the best value and a red one on the worst.
- New: Armory: search characters by region, faction, server and class, see trending profiles, rankings and a character's full sheet (EU/NA as soon as they are available).
- New: Shugo Festival: live countdown to the next round, its minigames, upcoming rounds and a Festival Shop planner with the tokens you still need.
- New: Spacetime Rift: portal and rift countdowns, the 24-hour schedule and the route for your faction.
- New: Calculators: gear stats and Gear Score between two enhancement levels with soul imprint quality, primary stat bonuses, and Splendent odds for a recipe.
- New: Marketplace (replaces the Shopping list): item search and a watch list; prices, trends and market stats appear once a market data source for EU/NA exists.
- New: Crafting step by step: each step shows the exact item it uses, the Normal and Splendent outcomes and which one the next step needs; on the last tier choose between upgrading the normal piece and crafting until Splendent.
- Changed: Flow Map is replaced by Shugo Festival; Online logs and Class statistics explain what they are for.
- Fixed: wings, titles and pets in the database show the bonuses they give.

## 0.2.14

- New: PvE tab in the meter for mob farming. Damage adds up over every mob you hit, even after it dies, and resets after 5 minutes without hitting mobs, on a zone change or with Reset.
- New: Boss, PvE, Train and PvP are separate: each hit counts only in the tab of its target type. The widget always shows what it is recording (type and target name), and saved fights go into their tab, with a mode filter in Fight history.
- New: Healing received per player (own and from others) and Aggro (hits taken from mobs; Templar and Gladiator marked as TANK; an estimate, labelled as such, until mobs have hit anyone).
- New: Crafting: every craftable item with weapons first, the upgrade chain from the first tier to the last, the recipe tree, and the materials for the quantity you choose with Have and Missing, saved.
- Changed: damage is shown in full everywhere (widget, details window, dashboard meter and report), no more K/M rounding.
- Fixed: the meter no longer stops counting when a mob moves (it was taken for a player), and the Boss tab only shows bosses.
- Fixed: locking the widget no longer empties the player list; Build and Lobby stay visible when locked.
- Fixed: the widget shows the icons of the saved build, even after creating or renaming it.
- Fixed: Upload in the widget uploads the fight that just ended, asks you to sign in with Discord if needed and says when a training fight can't be uploaded.

## 0.2.13

- New: characters have a faction (Elyos or Asmodian). Choose it when you add a character, or on the card of an existing one; it shows on Home and in the Character Builder.
- New: the fight report shows your saved fights: attempts on the same boss, overview, skills, DPS chart, timeline, damage taken, healing and Compare. Clicking a fight in Fight history or on Home opens it in the report.
- New: Export in the fight report saves the whole fight, so it can be loaded back from Fight history → Upload → From file.
- New: Party analysis shows the players, skills and opening rotations of your last fight.
- Changed: all sample data is gone before launch. Pages with nothing to show yet (rankings, community builds, comments, news, activities, meter healing and aggro, widget lobby) show an empty state.
- Changed: Share only gives a real link, once the fight is uploaded from Fight history.
- Changed: settings that are not available yet are shown disabled and marked "Coming soon".
- Fixed: the gear of your main build saved in earlier versions is kept.

## 0.2.12

- New: Upload in Fight history opens a window to upload the selected fights or a file saved with Export, and lets you sign in with Discord from there.
- New: rename a build you created or cloned and save it; Edit and Delete buttons on your builds, with a confirmation window.
- New: the wings stats show the equipped wing's bonuses apart from the collection's.
- Changed: wings, titles and pets that give no stats are listed again, after the others, marked "No stats".
- Changed: Your builds only lists the builds you created or cloned.
- Fixed: Download Npcap starts the installer again (it now asks for administrator rights instead of failing silently).

## 0.2.11

- New: the Character Builder stats are real and live: class base stats, gear (Magicstones and every other socket), Daevanion, collections and titles. The Target view shows the change on each stat.
- New: Pantheon, Arcana and Genus Insight collections, with their stats in the builder.
- New: skills and quests in the database show the English card and, under it, the same card in your language (Italian is an unofficial translation).
- New: delete the builds you created or cloned; your builds and your Daevanion nodes are kept after a restart.
- New: new Windows icon.
- Changed: Gear Score is computed from (enhancement, breakthrough, Magicstones, Theostone, Arcana, Daevanion points).
- Changed: a build can only be cloned onto a character of the same class.
- Changed: one Back button: to the build from Missing pieces, to the Character Builder everywhere else.
- Fixed: Upload in Fight history uploads the selected fights.
- Fixed: equipped wings and titles give their bonuses; wings and titles with no stats are no longer listed; flight power is no longer inflated.
- Fixed: the gauntlet skin and the Brawler wings are hidden until the Brawler is out in EU/NA.

## 0.2.10

- New: Character Builder collections (skins, pets, wings, monolith, titles) with their real stat totals; a new character starts from 0. Genus Insight, Pantheon and Arcana are coming in a dedicated update.
- New: real item stats in the Character Builder (base, enhancement, breakthrough, soul imprint lines), real Magicstones, Theostones and Philosopher's Stones, and Gear Score from your pieces.
- New: from an item page, Add to build puts it in your owned gear and Add to target in your target gear.
- New: Compare and Export in the fight report; Export in Fight history.
- Changed: the off-hand slot is the Guard for every class; the Potential slider is gone; Combat Power is no longer shown with made-up numbers.
- Fixed: the build widget shows item icons.
- Fixed: Missing pieces counts every slot (bracelets too); Owned shows an empty build as empty; Back to build returns to the build you were working on.
- Fixed: healing, damage taken and targets bars in the fight report scale over the whole fight, and the attempt counter moves between attempts.
- Fixed: Build community portraits show the character's face.

## 0.2.9

- New: the whole game database is in the app (items, NPCs, quests, dungeons, skills, recipes, titles, achievements, pets, wings and more) with real details, links between entries and Ctrl+K search.
- New: PvP tab in the DPS Meter: damage dealt by you and your party to other players.
- New: Character Builder rebuilt: each slot only offers items of its type, working sliders and stat menus, real owned/target gear, missing pieces, Compare, Widget and Share (Discord).
- New: Build community shows 12 builds per page; Your builds and Liked work.
- Changed: the program file is now PowerMeter.exe.
- Changed: the character chip at the top is a plain button that opens My characters.
- Fixed: exporting characters saves the file to Downloads.
- Fixed: every Fight report tab (skill and buff timeline, damage taken, healing, targets) follows the selected range.
- Fixed: default gear and build lists follow your character's class.

## 0.2.8

- New: My characters works: add, import, export, duplicate and delete characters, and set the active one. Switching character updates the whole dashboard (builder, Skill Planner, Daevanion).
- New: the Daevanion Planner shows the real boards of your character's class.
- New: real item icons in the builder, item pages, search and home.
- New: interactive world map with real markers.
- New: choose tags when creating a new build.
- Changed: the DPS Meter tabs are now Boss, Train and PvP.
- Changed: only EU and NA are shown; the Brawler is hidden until it launches in the West.
- Fixed: switching DPS Meter tab no longer jumps back to Boss.
- Fixed: selecting a range in the fight report updates the statistics below it.
- Fixed: rankings tabs and filters and Build community page numbers work.

## 0.2.7

- Fixed: the release notes in the update window now appear in the language you chose for PowerMeter.

## 0.2.6

- Fixed: every meter theme now has its own colour (as shown in the theme menu); Obsidian and AION2 look right.
- New: the Daevanion Planner shows the real skill icon on skill (+1) nodes.
- New: the dashboard opens maximized; below 1200 px wide the sidebar collapses by itself and the Skill Planner switches to two columns, so nothing overflows down to 1024×600.
- New: build cards in Build community show the class portrait.

## 0.2.5

- Fixed: clicking the lock of a locked meter now really unlocks it (it turns red when you hover it).
- Fixed: in Build and Lobby mode the meter header no longer wraps to two lines when you hover it.
- Fixed: changing the meter theme applies right away.
- New: every meter theme is now a colour variant of the PowerMeter widget, with all its features (DPS/Build/Lobby, lock, update notice).
- New: real skill icons and names across the dashboard (report, party, builder).
- New: the Skill Planner lists the real skills of your class, with cooldown, cast time, cost, range and description where available.

## 0.2.4

- Fixed: changing "Meter layout" in the meter settings now applies right away instead of after a restart.
- Fixed: a locked meter can be unlocked with the mouse: hover the lock in its top-right corner and click it.
- New: locking the meter shows for a few seconds how to unlock it; "Open widget" in the dashboard also unlocks it.

## 0.2.3

- New: the meter shows an "Update available" strip; click it to see the release notes and update in one click.
- Fixed: the update notice now also appears while the dashboard stays open (checks every 30 minutes and when you switch back to it).

## 0.2.2

- New: the dashboard opens on every launch, next to the meter.

## 0.2.1

- Fixed: PowerMeter now starts from the installer's "Launch" checkbox and restarts by itself after an update (it asks for admin rights with the usual Windows prompt).

## 0.2.0

- New: Discord sign-in (Settings → Account) and one-click combat log upload with a shareable link.
- New: redesigned Account page with Discord profile photo and an explicit Save button.
- New: updates download and install inside the app, with live progress.
- Removed: leftover third-party donation links from the original meter.
