# Credits

Sound effects and music in Bombernova are recordings from [Freesound](https://freesound.org) and
[OpenGameArt](https://opengameart.org), all released under **CC0 1.0 (public domain)**. Credit is given anyway. Sound
effects are trimmed, faded, normalised and converted to mono 22 kHz WAV; music is the Freesound HQ MP3 preview, unchanged.
The level-type tracks (`musicIce` to `musicToxic`, picked from the musicPool set) are cleaned up, cut to loop
seamlessly (an intro plays once), loudness-matched to `musicLevel` and re-encoded as gapless 192 kbps MP3
(`scripts/audio/level_music.py`).

Edited further by hand (dev/sfx-candidates numbers in src/assets/chosen.json): `bossDeath-1.wav` is two recordings
mixed together (both credited); `beamHum-1.wav` keeps only the hum's harmonics (background static removed) as a seamless
loop; `teleport-1.wav` is the author's dry upload of the picked sound (no reverb); the music files are re-cut to
seamless loops (fade-in / fade-out removed), loudness-matched (`musicBoss3.mp3` also peak-limited) and re-encoded as gapless 160 kbps MP3;
`musicBoss2.mp3` and `musicBoss3.mp3` come from the musicBoss candidate set (redone on 2026-12-16 at 44.1 kHz and 192 kbps,
matched to `musicBoss.mp3`'s loudness, `scripts/audio/level_music.py`); `footstep-3.wav` is from an earlier candidate
set ("old#6"); `conveyor-1.wav` is 3.5 dB quieter than the other clips; the three `playerDeath` clips are levelled to the
same loudness and played together; `bombPlace-3.wav` is turned down to sit a little under the other two; `explode-2.wav` is cut
to the length of `explode-1.wav`. `playerDeathCrash-2.wav` mixes two recordings (both credited); `playerDeathShutdown-2.wav`
and `-3.wav` are time-compressed (pitch kept) to the length of `-1.wav`; these five and `playerDeathBurn-1.wav` are levelled to the `playerDeath` clips
(`scripts/audio/death_sounds.py`).
The boss move clips (`boss*-1.wav`) are cut, pitched and levelled from their recording (`scripts/audio/match_sfx.py`);
one recorded in `src/assets/chosen.json` as e.g. "1 pitch -30%" also has that pitch or speed change (`dev/soundShape.ts`):
`bossHaulerChargeAim-1.wav` is 30% lower, its length kept. A recipe naming another set ("bossHaulerCharge#8") is that
set's candidate; one naming "current" is the game's own clip credited on its row, at the pitch the move played it;
"reversed" is played backwards; "1+2 every 0.1667 s x6" (`bossFlickerNova-1.wav`) mixes the two recordings in turn,
six times in a second (`scripts/use-sound.mjs`).

This file is rewritten by `node scripts/use-sound.mjs <id> <n>` (pick candidates at /dev/preview.html in the dev server).
Only the table below is kept between runs.

## In the game (`src/assets/`)

| Id | File | Source | Author | Licence |
|---|---|---|---|---|
| `bombPlace` | `sfx/bombPlace-1.wav` | [Loud Thud](https://freesound.org/people/SnowblindSoundDepot/sounds/464896/) | SnowblindSoundDepot | CC0 |
| `bombPlace` | `sfx/bombPlace-2.wav` | [thud.wav](https://freesound.org/people/OtisJames/sounds/215162/) | OtisJames | CC0 |
| `bombPlace` | `sfx/bombPlace-3.wav` | [Setting Down a Keg](https://freesound.org/people/zembacraftworks/sounds/427394/) | zembacraftworks | CC0 |
| `fuse` | `sfx/fuse-1.wav` | [Cigarette Sizzle](https://freesound.org/people/RealSquink/sounds/787406/) | RealSquink | CC0 |
| `explode` | `sfx/explode-1.wav` | [Retro Small Bomb Explosion](https://freesound.org/people/modusmogulus/sounds/792520/) | modusmogulus | CC0 |
| `explode` | `sfx/explode-2.wav` | [Pipe Bomb](https://freesound.org/people/modusmogulus/sounds/737321/) | modusmogulus | CC0 |
| `explodeBig` | `sfx/explodeBig-1.wav` | [Explosion](https://freesound.org/people/tgerginov/sounds/665092/) | tgerginov | CC0 |
| `brickBreak` | `sfx/brickBreak-1.wav` | [Rock destroy](https://freesound.org/people/Bertsz/sounds/524312/) | Bertsz (cut as in Brick Rush) | CC0 |
| `gold` | `sfx/gold-1.wav` | [Real Coin Drop](https://freesound.org/people/Rocotilos/sounds/343462/) | Rocotilos | CC0 |
| `portalReveal` | `sfx/portalReveal-1.wav` | [Sparkle Burst](https://freesound.org/people/Qvantor/sounds/880771/) | Qvantor | CC0 |
| `portalOpen` | `sfx/portalOpen-1.wav` | [Rising Activate 04.wav](https://freesound.org/people/ironcross32/sounds/582686/) | ironcross32 | CC0 |
| `levelWin` | `sfx/levelWin-1.wav` | [Win Jingle](https://freesound.org/people/Qvantor/sounds/878610/) | Qvantor | CC0 |
| `levelLose` | `sfx/levelLose-1.wav` | [Arcade Game Over](https://freesound.org/people/Poligonstudio/sounds/412168/) | Poligonstudio | CC0 |
| `playerHurt` | `sfx/playerHurt-1.wav` | [Retro, Hit.wav](https://freesound.org/people/LilMati/sounds/523769/) | LilMati | CC0 |
| `playerHurt` | `sfx/playerHurt-2.wav` | [Tennis smash](https://freesound.org/people/gprosser/sounds/412863/) | gprosser | CC0 |
| `playerHurt` | `sfx/playerHurt-3.wav` | [Retro Hit Sound](https://freesound.org/people/BrickDeveloper171/sounds/610280/) | BrickDeveloper171 | CC0 |
| `playerDeath` | `sfx/playerDeath-1.wav` | [snd_metal_smash.wav](https://freesound.org/people/gristi/sounds/562198/) | gristi | CC0 |
| `playerDeath` | `sfx/playerDeath-2.wav` | [metallic crash.wav](https://freesound.org/people/BehanSean/sounds/422438/) | BehanSean | CC0 |
| `playerDeath` | `sfx/playerDeath-3.wav` | [Metal Hit](https://freesound.org/people/NachtmahrTV/sounds/556708/) | NachtmahrTV | CC0 |
| `playerDeathCrash` | `sfx/playerDeathCrash-1.wav` | [Casse_porte_metallique-finale](https://freesound.org/people/w_ortiz/sounds/712810/) | w_ortiz | CC0 |
| `playerDeathCrash` | `sfx/playerDeathCrash-2.wav` | [Destruction_Metal_Pole](https://freesound.org/people/1noxaj/sounds/586114/) | 1noxaj | CC0 |
| `playerDeathCrash` | `sfx/playerDeathCrash-2.wav` | [MetalDrop.wav](https://freesound.org/people/nickronk123/sounds/489767/) | nickronk123 | CC0 |
| `playerDeathShutdown` | `sfx/playerDeathShutdown-1.wav` | [MnG - Power Down.wav](https://freesound.org/people/SergeyIonov/sounds/467405/) | SergeyIonov | CC0 |
| `playerDeathShutdown` | `sfx/playerDeathShutdown-2.wav` | [Cutting Power](https://freesound.org/people/swag1773/sounds/636578/) | swag1773 | CC0 |
| `playerDeathShutdown` | `sfx/playerDeathShutdown-3.wav` | [No battery](https://freesound.org/people/DAN2008/sounds/710280/) | DAN2008 | CC0 |
| `playerDeathBurn` | `sfx/playerDeathBurn-1.wav` | [INCINERATE](https://freesound.org/people/magnuswaker/sounds/697738/) | magnuswaker | CC0 |
| `robotHurt` | `sfx/robotHurt-1.wav` | [flame burst ignite bbq barbecue.flac](https://freesound.org/people/kyles/sounds/637533/) | kyles | CC0 |
| `robotHurt` | `sfx/robotHurt-2.wav` | [Flame Burst](https://freesound.org/people/magnuswaker/sounds/592572/) | magnuswaker | CC0 |
| `robotHurt` | `sfx/robotHurt-3.wav` | [Combust.wav](https://freesound.org/people/GrimGrum/sounds/412558/) | GrimGrum | CC0 |
| `robotDeath` | `sfx/robotDeath-1.wav` | [Metal_Crash.wav](https://freesound.org/people/Feedbackdesignz/sounds/245714/) | Feedbackdesignz | CC0 |
| `robotDeath` | `sfx/robotDeath-2.wav` | [Car Crash (with Glass)](https://freesound.org/people/magnuswaker/sounds/592388/) | magnuswaker | CC0 |
| `robotDeath` | `sfx/robotDeath-3.wav` | [Droid falls over (messy).mp3](https://freesound.org/people/J.R.Mythical/sounds/589621/) | J.R.Mythical | CC0 |
| `robotAttack` | `sfx/robotAttack-1.wav` | [Clank Car Crash Collision](https://freesound.org/people/qubodup/sounds/151624/) | qubodup | CC0 |
| `robotSwing` | `sfx/robotSwing-1.wav` | [Servo 8](https://freesound.org/people/JoontheFloof/sounds/740246/) | JoontheFloof | CC0 |
| `robotSwing` | `sfx/robotSwing-2.wav` | [MOTRSrvo_Robotic Servo Short Arm Movement](https://freesound.org/people/harrisonlace/sounds/875419/) | harrisonlace | CC0 |
| `robotSwing` | `sfx/robotSwing-3.wav` | [Robotic Swish.wav](https://freesound.org/people/michael_grinnell/sounds/512477/) | michael_grinnell | CC0 |
| `laserCharge` | `sfx/laserCharge-1.wav` | [Laser Charge Up (Stronger)](https://freesound.org/people/magnuswaker/sounds/592573/) | magnuswaker | CC0 |
| `laserCharge` | `sfx/laserCharge-2.wav` | [Laser Charge Up](https://freesound.org/people/magnuswaker/sounds/588242/) | magnuswaker | CC0 |
| `laserFire` | `sfx/laserFire-1.wav` | [laser shot](https://freesound.org/people/JoMungus/sounds/538721/) | JoMungus | CC0 |
| `laserFire` | `sfx/laserFire-2.wav` | [Laser short 2.wav](https://freesound.org/people/Defunct3/sounds/77088/) | Defunct3 | CC0 |
| `chargerRev` | `sfx/chargerRev-1.wav` | [Machine Charge.wav](https://freesound.org/people/Glitchedtones/sounds/375925/) | Glitchedtones | CC0 |
| `chargerDash` | `sfx/chargerDash-1.wav` | [Missile Blast 3](https://freesound.org/people/magnuswaker/sounds/540068/) | magnuswaker | CC0 |
| `phantomPhase` | `sfx/phantomPhase-1.wav` | [zoom up 1 (quicker delay).wav](https://freesound.org/people/MichellePamelaLyons/sounds/135517/) | MichellePamelaLyons | CC0 |
| `splitterSplit` | `sfx/splitterSplit-1.wav` | [Stainless steel clatter.wav](https://freesound.org/people/EntoClash/sounds/569286/) | EntoClash | CC0 |
| `kick` | `sfx/kick-1.wav` | [Kick - Heavy Electro.wav](https://freesound.org/people/TechGeekMusic/sounds/353397/) | TechGeekMusic | CC0 |
| `bombBump` | `sfx/bombBump-1.wav` | [Thump.mp3](https://freesound.org/people/mpuffenbarger/sounds/683031/) | mpuffenbarger | CC0 |
| `remoteClick` | `sfx/remoteClick-1.wav` | [Button press.wav](https://freesound.org/people/ZvinbergsA/sounds/273143/) | ZvinbergsA | CC0 |
| `wallPass` | `sfx/wallPass-1.wav` | [Whoosh Sci-Fi Resonant](https://freesound.org/people/Qvantor/sounds/877982/) | Qvantor | CC0 |
| `teleport` | `sfx/teleport-1.wav` | [fweeng](https://freesound.org/people/Fupicat/sounds/607209/) | Fupicat | CC0 |
| `slime` | `sfx/slime-1.wav` | [splat.ogg](https://freesound.org/people/gprosser/sounds/360942/) | gprosser | CC0 |
| `quantum` | `sfx/quantum-1.wav` | [Laser Charge Up](https://freesound.org/people/magnuswaker/sounds/588242/) | magnuswaker | CC0 |
| `beamHum` | `sfx/beamHum-1.wav` | [AC-buzz 01](https://freesound.org/people/unfa/sounds/222680/) | unfa | CC0 |
| `conveyor` | `sfx/conveyor-1.wav` | [Conveyor belt](https://freesound.org/people/TiesWijnen/sounds/478247/) | TiesWijnen | CC0 |
| `oxygenAlarm` | `sfx/oxygenAlarm-1.wav` | [Beep warning](https://freesound.org/people/SamsterBirdies/sounds/467882/) | SamsterBirdies | CC0 |
| `bubbles` | `sfx/bubbles-1.wav` | [Bubbles](https://freesound.org/people/hotpin7/sounds/840042/) | hotpin7 | CC0 |
| `asteroidWarn` | `sfx/asteroidWarn-1.wav` | [Falling Bomb.wav](https://freesound.org/people/Daleonfire/sounds/506313/) | Daleonfire | CC0 |
| `trainWarn` | `sfx/trainWarn-1.wav` | [Train Horn 57 (Pitch Change).mp3](https://freesound.org/people/FunWithSound/sounds/591857/) | FunWithSound | CC0 |
| `trainPass` | `sfx/trainPass-1.wav` | [Train Passing By 11 Fast Smooth Quiet Aerodynamic.mp3](https://freesound.org/people/FunWithSound/sounds/591880/) | FunWithSound | CC0 |
| `toxic` | `sfx/toxic-1.wav` | [Acid Bubbling.wav](https://freesound.org/people/spookymodem/sounds/202094/) | spookymodem | CC0 |
| `bossRoar` | `sfx/bossRoar-1.wav` | [Neurobass 1_2.wav](https://freesound.org/people/Wax_vibe/sounds/554553/) | Wax_vibe | CC0 |
| `bossShot` | `sfx/bossShot-1.wav` | [Heavy blaster shot 05](https://freesound.org/people/xkeril/sounds/702000/) | xkeril | CC0 |
| `bossShot` | `sfx/bossShot-2.wav` | [RailGun_Fire1](https://freesound.org/people/BaggoNotes/sounds/785380/) | BaggoNotes | CC0 |
| `bossShot` | `sfx/bossShot-3.wav` | [enhanced blaster.wav](https://freesound.org/people/MikeE63/sounds/466834/) | MikeE63 | CC0 |
| `bossStomp` | `sfx/bossStomp-1.wav` | [Dubstep Kick 2](https://freesound.org/people/CAT-FOX_ALEX/sounds/881108/) | CAT-FOX_ALEX | CC0 |
| `bossDeath` | `sfx/bossDeath-1.wav` | [robotGoBang.mp3](https://freesound.org/people/deleteCookies/sounds/376008/) | deleteCookies | CC0 |
| `bossDeath` | `sfx/bossDeath-1.wav` | [cannon_boom7.wav](https://freesound.org/people/ReadeOnly/sounds/186951/) | ReadeOnly | CC0 |
| `powerup` | `sfx/powerup-1.wav` | [Spacey 1up/Power up](https://freesound.org/people/GameAudio/sounds/220173/) | GameAudio | CC0 |
| `uiClick` | `sfx/uiClick-1.wav` | [UI_Click.wav](https://freesound.org/people/finix473/sounds/546974/) | finix473 | CC0 |
| `uiBuy` | `sfx/uiBuy-1.wav` | [cash register chching](https://freesound.org/people/disman/sounds/728224/) | disman | CC0 |
| `uiError` | `sfx/uiError-1.wav` | [acess denied buzz](https://freesound.org/people/Jacco18/sounds/419023/) | Jacco18 | CC0 |
| `footstep` | `sfx/footstep-1.wav` | [Metal Hit](https://freesound.org/people/alegemaate/sounds/364706/) | alegemaate | CC0 |
| `footstep` | `sfx/footstep-2.wav` | [Metal Tap](https://freesound.org/people/Alteration/sounds/191489/) | Alteration | CC0 |
| `footstep` | `sfx/footstep-3.wav` | [FootstepsOnMetal-07.wav](https://freesound.org/people/elgronbo/sounds/144103/) | elgronbo | CC0 |
| `bossGearheadHookThrow` | `sfx/bossGearheadHookThrow-1.wav` | [whoosh_short_01.wav](https://freesound.org/people/balolo/sounds/647525/) | balolo | CC0 |
| `bossGearheadHooked` | `sfx/bossGearheadHooked-1.wav` | [LATCH (Metallic)](https://freesound.org/people/C3Sabertooth/sounds/480869/) | C3Sabertooth | CC0 |
| `bossHaulerWalls` | `sfx/bossHaulerWalls-1.wav` | [traditional stamp.wav](https://freesound.org/people/I.fekry/sounds/470710/) | I.fekry | CC0 |
| `bossHaulerChargeAim` | `sfx/bossHaulerChargeAim-1.wav` | [sound (18).wav](https://freesound.org/people/bgomez010/sounds/616555/) | bgomez010 | CC0 |
| `bossHaulerCharge` | `sfx/bossHaulerCharge-1.wav` | [road construction heavy equipment.wav](https://freesound.org/people/cognito%20perceptu/sounds/560942/) | cognito perceptu | CC0 |
| `bossHaulerSmash` | `sfx/bossHaulerSmash-1.wav` | [PLASMA IMPACT TWO](https://freesound.org/people/johnjohnfm/sounds/804682/) | johnjohnfm | CC0 |
| `bossWeaverWarpWarn` | `sfx/bossWeaverWarpWarn-1.wav` | [Powerup 07.wav](https://freesound.org/people/LilMati/sounds/523649/) | LilMati | CC0 |
| `bossWeaverWarp` | `sfx/bossWeaverWarp-1.wav` | [BLASTER 2.wav](https://freesound.org/people/tutarap/sounds/366007/) | tutarap | CC0 |
| `bossWeaverNova` | `sfx/bossWeaverNova-1.wav` | [VàoHốĐen](https://freesound.org/people/SieuAmThanh/sounds/552003/) | SieuAmThanh | CC0 |
| `bossWeaverNovaBack` | `sfx/bossWeaverNovaBack-1.wav` | [Whoosh Sci-Fi Resonant](https://freesound.org/people/Qvantor/sounds/877982/) | Qvantor | CC0 |
| `bossFlickerPhase` | `sfx/bossFlickerPhase-1.wav` | [Whoosh Sci-Fi Resonant](https://freesound.org/people/Qvantor/sounds/877982/) | Qvantor | CC0 |
| `bossFlickerBolt` | `sfx/bossFlickerBolt-1.wav` | [Beam 8](https://freesound.org/people/SieuAmThanh/sounds/477162/) | SieuAmThanh | CC0 |
| `bossFlickerBoltStick` | `sfx/bossFlickerBoltStick-1.wav` | [Sci-fi Explodsion Design Raw Material 1](https://freesound.org/people/CAT-FOX_ALEX/sounds/864029/) | CAT-FOX_ALEX | CC0 |
| `bossFlickerRecall` | `sfx/bossFlickerRecall-1.wav` | [Laser Charge Up](https://freesound.org/people/magnuswaker/sounds/588242/) | magnuswaker | CC0 |
| `bossFlickerNova` | `sfx/bossFlickerNova-1.wav` | [Laser two.wav](https://freesound.org/people/Defunct3/sounds/77085/) | Defunct3 | CC0 |
| `bossFlickerNova` | `sfx/bossFlickerNova-1.wav` | [Laser short.wav](https://freesound.org/people/Defunct3/sounds/77087/) | Defunct3 | CC0 |
| `bossPrismCageWarn` | `sfx/bossPrismCageWarn-1.wav` | [Railgun Shot](https://freesound.org/people/Qvantor/sounds/881261/) | Qvantor | CC0 |
| `bossPrismCageEnd` | `sfx/bossPrismCageEnd-1.wav` | [Cutting Power](https://freesound.org/people/swag1773/sounds/636578/) | swag1773 | CC0 |
| `bossLeviathanCharge` | `sfx/bossLeviathanCharge-1.wav` | [G45-13-Submarine Torpedo Fire.wav](https://freesound.org/people/craigsmith/sounds/438715/) | craigsmith | CC0 |
| `bossLeviathanHorns` | `sfx/bossLeviathanHorns-1.wav` | [LightRingingClang.mp3](https://freesound.org/people/wilhellboy/sounds/351372/) | wilhellboy | CC0 |
| `bossLeviathanSmash` | `sfx/bossLeviathanSmash-1.wav` | [Kik Serum kroNeuro.wav](https://freesound.org/people/mmGhost/sounds/506804/) | mmGhost | CC0 |
| `bossLeviathanStun` | `sfx/bossLeviathanStun-1.wav` | [Stone.ogg](https://freesound.org/people/egomassive/sounds/536803/) | egomassive | CC0 |
| `bossMeteorBig3` | `sfx/bossMeteorBig3-1.wav` | [Falling Bomb.wav](https://freesound.org/people/Daleonfire/sounds/506313/) | Daleonfire | CC0 |
| `bossLocomotorTracks` | `sfx/bossLocomotorTracks-1.wav` | [Dubstep Kick 2](https://freesound.org/people/CAT-FOX_ALEX/sounds/881108/) | CAT-FOX_ALEX | CC0 |
| `bossLocomotorCharge` | `sfx/bossLocomotorCharge-1.wav` | [Long-haul train passing by very fast.wav](https://freesound.org/people/dersinnsspace/sounds/417660/) | dersinnsspace | CC0 |
| `bossLocomotorCharge` | `sfx/bossLocomotorCharge-1.wav` | [Train Horn 57 (Pitch Change).mp3](https://freesound.org/people/FunWithSound/sounds/591857/) | FunWithSound | CC0 |
| `bossLocomotorSmash` | `sfx/bossLocomotorSmash-1.wav` | [Kik Serum kroNeuro.wav](https://freesound.org/people/mmGhost/sounds/506804/) | mmGhost | CC0 |
| `bossSludgeGoo` | `sfx/bossSludgeGoo-1.wav` | [Impact 3.wav](https://freesound.org/people/JarredGibb/sounds/217290/) | JarredGibb | CC0 |
| `bossSludgeGooHit` | `sfx/bossSludgeGooHit-1.wav` | [Wet Splat 1.mp3](https://freesound.org/people/nebulasnails/sounds/495118/) | nebulasnails | CC0 |
| `bossSludgeGooHit` | `sfx/bossSludgeGooHit-2.wav` | [Wet Splat 2.mp3](https://freesound.org/people/nebulasnails/sounds/495117/) | nebulasnails | CC0 |
| `bossInfernoKick` | `sfx/bossInfernoKick-1.wav` | [Kick_Drum_Hard_#2.wav](https://freesound.org/people/Renovatio871/sounds/191292/) | Renovatio871 | CC0 |
| `bossHydraCharge` | `sfx/bossHydraCharge-1.wav` | [G15-18-Bulldozer Driving.wav](https://freesound.org/people/craigsmith/sounds/438113/) | craigsmith | CC0 |
| `bossHydraSmash` | `sfx/bossHydraSmash-1.wav` | [G15-18-Bulldozer Driving.wav](https://freesound.org/people/craigsmith/sounds/438113/) | craigsmith | CC0 |
| `bossHydraHookThrow` | `sfx/bossHydraHookThrow-1.wav` | [G15-18-Bulldozer Driving.wav](https://freesound.org/people/craigsmith/sounds/438113/) | craigsmith | CC0 |
| `bossHydraHooked` | `sfx/bossHydraHooked-1.wav` | [LATCH (Metallic)](https://freesound.org/people/C3Sabertooth/sounds/480869/) | C3Sabertooth | CC0 |
| `bossHydraLift` | `sfx/bossHydraLift-1.wav` | [Servo 8](https://freesound.org/people/JoontheFloof/sounds/740246/) | JoontheFloof | CC0 |
| `bossHydraLift` | `sfx/bossHydraLift-2.wav` | [MOTRSrvo_Robotic Servo Short Arm Movement](https://freesound.org/people/harrisonlace/sounds/875419/) | harrisonlace | CC0 |
| `bossHydraSplit` | `sfx/bossHydraSplit-1.wav` | [Sound Design Elements-Robot mechanism-020](https://freesound.org/people/AudioPapkin/sounds/813079/) | AudioPapkin | CC0 |
| `bossHiveArms` | `sfx/bossHiveArms-1.wav` | [explosion.2.wav](https://freesound.org/people/alienbomb/sounds/39069/) | alienbomb | CC0 |
| `bossHiveRelease` | `sfx/bossHiveRelease-1.wav` | [SCI-FI_DOOR_2](https://freesound.org/people/alexo400/sounds/543654/) | alexo400 | CC0 |
| `bossHiveTrench` | `sfx/bossHiveTrench-1.wav` | [Smashed/demolished brick wall crumbling/caving in](https://freesound.org/people/Squirrel_404/sounds/829103/) | Squirrel_404 | CC0 |
| `bossSolarNovaWarn` | `sfx/bossSolarNovaWarn-1.wav` | [fire-whoosh.wav](https://freesound.org/people/hnhnh/sounds/244926/) | hnhnh | CC0 |
| `bossSolarNova` | `sfx/bossSolarNova-1.wav` | [Deep hit explosion](https://freesound.org/people/tgerginov/sounds/665094/) | tgerginov | CC0 |
| `bossSolarFlare` | `sfx/bossSolarFlare-1.wav` | [Scifi Riser Tension](https://freesound.org/people/DustyWind/sounds/691006/) | DustyWind | CC0 |
| `bossSolarYellow` | `sfx/bossSolarYellow-1.wav` | [Laser Charge Up (Stronger)](https://freesound.org/people/magnuswaker/sounds/592573/) | magnuswaker | CC0 |
| `bossSolarHeal` | `sfx/bossSolarHeal-1.wav` | [Raygun Zap 2.mp3](https://freesound.org/people/belanhud/sounds/537918/) | belanhud | CC0 |
| `bossReaperTpOut` | `sfx/bossReaperTpOut-1.wav` | [Powerup 07.wav](https://freesound.org/people/LilMati/sounds/523649/) | LilMati | CC0 |
| `bossReaperTpIn` | `sfx/bossReaperTpIn-1.wav` | [BLASTER 2.wav](https://freesound.org/people/tutarap/sounds/366007/) | tutarap | CC0 |
| `bossReaperReap` | `sfx/bossReaperReap-1.wav` | [lightsaber3.mp3](https://freesound.org/people/gyzhor/sounds/47125/) | gyzhor | CC0 |
| `bossReaperChaos` | `sfx/bossReaperChaos-1.wav` | [Alien Blaster](https://freesound.org/people/Qvantor/sounds/881262/) | Qvantor | CC0 |
| `bossReaperBehind` | `sfx/bossReaperBehind-1.wav` | [Whoosh Deep Heavy](https://freesound.org/people/Qvantor/sounds/877977/) | Qvantor | CC0 |
| `bossReaperRealm` | `sfx/bossReaperRealm-1.wav` | [Cinematic Synth Explosion (Magic).wav](https://freesound.org/people/Skrecky/sounds/678901/) | Skrecky | CC0 |
| `bossReaperRealmEnd` | `sfx/bossReaperRealmEnd-1.wav` | [Teleport Beam](https://freesound.org/people/magnuswaker/sounds/588605/) | magnuswaker | CC0 |
| `bossReaperStun` | `sfx/bossReaperStun-1.wav` | [ESE - WHOOSH - EPIC - Sonic Punch.wav](https://freesound.org/people/EpicSoundEffects/sounds/475887/) | EpicSoundEffects | CC0 |
| `bossOmegaLift` | `sfx/bossOmegaLift-1.wav` | [Servo 8](https://freesound.org/people/JoontheFloof/sounds/740246/) | JoontheFloof | CC0 |
| `bossOmegaLift` | `sfx/bossOmegaLift-2.wav` | [MOTRSrvo_Robotic Servo Short Arm Movement](https://freesound.org/people/harrisonlace/sounds/875419/) | harrisonlace | CC0 |
| `bossOmegaFootfall` | `sfx/bossOmegaFootfall-1.wav` | [Kik Serum kroNeuro.wav](https://freesound.org/people/mmGhost/sounds/506804/) | mmGhost | CC0 |
| `bossOmegaLaser` | `sfx/bossOmegaLaser-1.wav` | [Sci-fi Engine Startup](https://freesound.org/people/JapanYoshiTheGamer/sounds/361250/) | JapanYoshiTheGamer | CC0 |
| `bossOmegaLaser` | `sfx/bossOmegaLaser-2.wav` | [Science fiction effect 15.wav](https://freesound.org/people/AudioPapkin/sounds/441014/) | AudioPapkin | CC0 |
| `bossOmegaLaser` | `sfx/bossOmegaLaser-3.wav` | [Starship rail gun charge.mp3](https://freesound.org/people/LPHypeR/sounds/577604/) | LPHypeR | CC0 |
| `bossOmegaReach` | `sfx/bossOmegaReach-1.wav` | [whoosh_short_01.wav](https://freesound.org/people/balolo/sounds/647525/) | balolo | CC0 |
| `bossOmegaGrab` | `sfx/bossOmegaGrab-1.wav` | [LATCH (Metallic)](https://freesound.org/people/C3Sabertooth/sounds/480869/) | C3Sabertooth | CC0 |
| `bossOmegaImmune` | `sfx/bossOmegaImmune-1.wav` | [Thump.mp3](https://freesound.org/people/mpuffenbarger/sounds/683031/) | mpuffenbarger | CC0 |
| `bossOmegaImmune` | `sfx/bossOmegaImmune-2.wav` | [Metal hit](https://freesound.org/people/Zoidoi1709/sounds/785692/) | Zoidoi1709 | CC0 |
| `bossOmegaImmune` | `sfx/bossOmegaImmune-3.wav` | [GolpeCaida.wav](https://freesound.org/people/AsalmarGamer/sounds/514768/) | AsalmarGamer | CC0 |
| `bossOmegaPartBreak` | `sfx/bossOmegaPartBreak-1.wav` | [Collision](https://freesound.org/people/qubodup/sounds/812593/) | qubodup | CC0 |
| `bossOmegaPartBreak` | `sfx/bossOmegaPartBreak-2.wav` | [car crash short 1](https://freesound.org/people/Logicogonist/sounds/807438/) | Logicogonist | CC0 |
| `bossOmegaNuke` | `sfx/bossOmegaNuke-1.wav` | [falling whistle swish 1.wav](https://freesound.org/people/blukotek/sounds/268914/) | blukotek | CC0 |
| `bossOmegaNukeHit` | `sfx/bossOmegaNukeHit-1.wav` | [Explosion](https://freesound.org/people/tgerginov/sounds/665092/) | tgerginov | CC0 |
| `bossOmegaNukeHit` | `sfx/bossOmegaNukeHit-2.wav` | [ESE - WHOOSH - EPIC - Sonic Kick.wav](https://freesound.org/people/EpicSoundEffects/sounds/475888/) | EpicSoundEffects | CC0 |
| `bossDeathBlow` | `sfx/bossDeathBlow-1.wav` | [ESE - WHOOSH - EPIC - Sonic Kick.wav](https://freesound.org/people/EpicSoundEffects/sounds/475888/) | EpicSoundEffects | CC0 |
| `bossDeathBlast` | `sfx/bossDeathBlast-1.wav` | [Explosion](https://freesound.org/people/tgerginov/sounds/665092/) | tgerginov | CC0 |
| `bossDeathBlast` | `sfx/bossDeathBlast-2.wav` | [ESE - WHOOSH - EPIC - Sonic Kick.wav](https://freesound.org/people/EpicSoundEffects/sounds/475888/) | EpicSoundEffects | CC0 |
| `bossDeathBlast` | `sfx/bossDeathBlast-3.wav` | [ESE - WHOOSH - EPIC - Sonic Kick.wav](https://freesound.org/people/EpicSoundEffects/sounds/475888/) | EpicSoundEffects | CC0 |
| `musicMenu` | `music/musicMenu.mp3` | [Synthwave.wav](https://freesound.org/people/Wax_vibe/sounds/550337/) | Wax_vibe | CC0 |
| `musicLevel` | `music/musicLevel.mp3` | [Circuit Synthwave Alt](https://freesound.org/people/Doctor_Dreamchip/sounds/460358/) | Doctor_Dreamchip | CC0 |
| `musicIce` | `music/musicIce.mp3` | [Synth ambient theme](https://freesound.org/people/Projecteur/sounds/745933/) | Projecteur | CC0 |
| `musicConveyor` | `music/musicConveyor.mp3` | [The Gears of Progress](https://opengameart.org/content/the-gears-of-progress) | section31 | CC0 |
| `musicTeleport` | `music/musicTeleport.mp3` | [Synth Wave by Alex](https://opengameart.org/content/synth-wave-by-alex) | Pro Sensory | CC0 |
| `musicQuantum` | `music/musicQuantum.mp3` | [Cyberpunk Moonlight Sonata](https://opengameart.org/content/cyberpunk-moonlight-sonata) | Joth | CC0 |
| `musicLaser` | `music/musicLaser.mp3` | [Space City](https://opengameart.org/content/space-city) | MintoDog | CC0 |
| `musicWater` | `music/musicWater.mp3` | [Underwater Theme](https://opengameart.org/content/underwater-theme) | CleytonKauffman | CC0 |
| `musicAsteroid` | `music/musicAsteroid.mp3` | [Long Road](https://opengameart.org/content/long-road) | oglsdl | CC0 |
| `musicTrain` | `music/musicTrain.mp3` | [Midnight Drive](https://opengameart.org/content/midnight-drive) | congusbongus | CC0 |
| `musicToxic` | `music/musicToxic.mp3` | [Night Prowler](https://opengameart.org/content/night-prowler) | section31 | CC0 |
| `musicBoss` | `music/musicBoss.mp3` | [Darksynth Theme](https://freesound.org/people/Projecteur/sounds/745926/) | Projecteur | CC0 |
| `musicBoss2` | `music/musicBoss2.mp3` | [New York Cyberpunk - Synth Analogue Drums Bass Dance Retro Atmo Ambience Pad Drone Cinematic Action Music Surround.wav](https://freesound.org/people/szegvari/sounds/611305/) | szegvari | CC0 |
| `musicBoss3` | `music/musicBoss3.mp3` | [epic game music by kris klavenes 3 mins.mp3](https://freesound.org/people/klavo1985/sounds/395435/) | klavo1985 | CC0 |
