# Changelog

## [1.0.47](https://github.com/zedensix/nuvio-web/compare/v1.0.46...v1.0.47) (2027-01-01)

### Bug Fixes

* **player:** show the year and missing episode names in the info overlay (#146) ([d03a403](https://github.com/zedensix/nuvio-web/commit/d03a40395c8ac7a0118601db112ec1244017d0a6))

## [1.0.46](https://github.com/zedensix/nuvio-web/compare/v1.0.45...v1.0.46) (2026-12-29)

### Bug Fixes

* **deps:** update dependency nodemailer to v10.6.11 (#134) ([f17bdfa](https://github.com/zedensix/nuvio-web/commit/f17bdfafe02fdd012f6ca71afbc7f7281334566d))
* **deps:** update dependency @sentry/browser to v11.29.0 (#135) ([da9dd40](https://github.com/zedensix/nuvio-web/commit/da9dd401caad698b67cf41f2169402d580c1f6e1))

## [1.0.45](https://github.com/zedensix/nuvio-web/compare/v1.0.44...v1.0.45) (2026-12-29)

### Features

* **player:** zoom to fill, automatic on videos with baked-in black bars ([5764310](https://github.com/zedensix/nuvio-web/commit/576431011e8e0ee6b957a1660969c8322ce7fea7))
* **admin:** stream the dashboard for real, keep the accent colour and add watch and library stats ([51f5ba8](https://github.com/zedensix/nuvio-web/commit/51f5ba8620a2d957682dd317b8f1cfb97f214ab9))

### Bug Fixes

* **admin:** keep the active tab readable with every accent colour (#141) ([920d8fd](https://github.com/zedensix/nuvio-web/commit/920d8fd2a07bedffb80b0172bc626ff1a570aef4))
* **player:** stop zoom at the black bars on screens wider than the video ([6521f49](https://github.com/zedensix/nuvio-web/commit/6521f49a559de5877b19aed3716e921b29b4e932))

## [1.0.44](https://github.com/zedensix/nuvio-web/compare/v1.0.43...v1.0.44) (2026-12-26)

### Features

* **desktop:** support mise run install on Linux ([c0a3569](https://github.com/zedensix/nuvio-web/commit/c0a35694b2f6c2217c635f9201c39cd1eb87fc9e))

### Bug Fixes

* **player:** lower the loader when playback resumes after a seek without an event ([c6e2814](https://github.com/zedensix/nuvio-web/commit/c6e2814d3919af1f50bfd44412e7f9a63a4664a1))

## [1.0.43](https://github.com/zedensix/nuvio-web/compare/v1.0.42...v1.0.43) (2026-12-23)

### Features

* **auth:** add NUVIO_DEFAULT_BACKEND boot seeding and first-admin bootstrap (#133) ([60d7252](https://github.com/zedensix/nuvio-web/commit/60d7252b73b6771dc04c58e3784c1e04be803e17))
* **watch:** support Stremio addon type "collection" folder hubs (#132) ([36f3d03](https://github.com/zedensix/nuvio-web/commit/36f3d0320a8c52d7c25e2ae03547c153b7a5ae19))
* **player:** add server-side ffmpeg transcode fallback for unsupported streams (#120) ([aec41ba](https://github.com/zedensix/nuvio-web/commit/aec41ba79587d62761b5b85a80a01252ae280075))
* **watch:** add person filmography pages, role labels, and TMDB integration (#121) ([f8f8183](https://github.com/zedensix/nuvio-web/commit/f8f8183f5a3859f8d42405ab3506dd7208e56d45))
* **profiles:** add PIN verification unlock for PIN-protected profiles (#119) ([cdba843](https://github.com/zedensix/nuvio-web/commit/cdba843f117b63c72b6d7a1e1cc6749b5c3f8270))

### Bug Fixes

* **ui:** handle the rejection when a page transition is skipped ([48833a0](https://github.com/zedensix/nuvio-web/commit/48833a06a2c6af7026824478d08187417782f24e))
* **ci:** match the backend suffix when cleaning up the collections spec's sign-in event ([b417bcd](https://github.com/zedensix/nuvio-web/commit/b417bcd3be2f747d2c9ac73562190cbc98bbdc57))
* **ci:** clean up the collections spec's sign-in event, install hadolint through mise and fix the stop hook ([cb5d787](https://github.com/zedensix/nuvio-web/commit/cb5d787166ee155f02fd8ca57fd709d4d72c5b18))
* **home:** stop rescanning watch history per poster and rendering the whole library ([4757fc9](https://github.com/zedensix/nuvio-web/commit/4757fc9b65fc80299cce01c8e44fc1888e9e479e))
* **player:** keep the same video element across episodes (#130) ([3dedded](https://github.com/zedensix/nuvio-web/commit/3deddedd620849fc67fb20b5871e5b14855465e3))
* **player:** keep fullscreen and PiP when advancing to the next episode (#129) ([ddda7e6](https://github.com/zedensix/nuvio-web/commit/ddda7e6ce14e9e8d35e2e0cca5ad179f7339c870))
* **deps:** update minor and patch updates (#125) ([7a527c0](https://github.com/zedensix/nuvio-web/commit/7a527c04cda1260834c6c29f8cc5168b51a7fb77))
* **discover:** preserve loaded pages and scroll position on back navigation (#118) ([f7844e5](https://github.com/zedensix/nuvio-web/commit/f7844e5858308f47cfc51d1ebbc60ef390b31496))
* **deps:** update dependency @sentry/browser to v11.28.0 (#71) ([d421e77](https://github.com/zedensix/nuvio-web/commit/d421e77b78abb4af8b04bedb5fdf4fc03954369b))
* **player:** stop the surround fold-down clipping in the audio fix (#114) ([01f7d5d](https://github.com/zedensix/nuvio-web/commit/01f7d5d7c23868fa2236737fd6ff313794b9bb5b))
* **collections:** keep the folder count readable on an accent pill (#117) ([42ecf7b](https://github.com/zedensix/nuvio-web/commit/42ecf7bd839f5f7e9130a92851ddeeabff145cc3))
* **watch:** trust the meta's season and episode over parsed episode ids (#111) ([c1e3094](https://github.com/zedensix/nuvio-web/commit/c1e3094d045a7fc72134d498f54af6a85a87461f))
* **player:** bump mediabunny to 1.66.8 to stop MKV audio drifting (#115) ([1391911](https://github.com/zedensix/nuvio-web/commit/13919110830bb242bd989380762d451d73948808))
* **watch:** collapse duplicate continue-watching entries for one show (#112) ([7b0a832](https://github.com/zedensix/nuvio-web/commit/7b0a83240cce9821aa2198957eea65c6f819fe5c))
* **downloads:** resume a download the OS froze instead of failing it (#113) ([d71cba8](https://github.com/zedensix/nuvio-web/commit/d71cba899d4bfa5da0d4f96c6b0b16cafa4cf6c2))
* **deps:** update dependencies, drop unused ones and port the adapter patch ([713d1c4](https://github.com/zedensix/nuvio-web/commit/713d1c48f984b413258b10b2aec3d3ba406b167f))
* **deps:** update dependency nodemailer to v10.6.4 (#106) ([02fbcd5](https://github.com/zedensix/nuvio-web/commit/02fbcd525e033b2c8cab82838d9eae3369b5b599))

### Documentation

* ORIGIN still overrides the request origin, leave it unset (#116) ([3dc9aae](https://github.com/zedensix/nuvio-web/commit/3dc9aae94b809eb58b546aa42db568c034fa7569))

## [1.0.42](https://github.com/zedensix/nuvio-web/compare/v1.0.41...v1.0.42) (2026-12-06)

### Features

* **shell:** link source code and flag unofficial client in footer (#104) ([20814f0](https://github.com/zedensix/nuvio-web/commit/20814f0d3b074794dc79c4f84a100cd34f57c27e))

### Bug Fixes

* **deps:** update minor and patch updates (#102) ([4f20d5b](https://github.com/zedensix/nuvio-web/commit/4f20d5bf55ae456954644ad6c9dd740cc4ad35d6))
* **ci:** tolerate the guest play() abort in the watch-party spec and retry the desktop server build on every OS ([b3be093](https://github.com/zedensix/nuvio-web/commit/b3be0932b1a75f8fa18d511fd8d05e57c44f2542))
* **deps:** update minor and patch updates (#88) ([4c88a76](https://github.com/zedensix/nuvio-web/commit/4c88a76ca415145fe378f8498e51e398a2206763))

## [1.0.41](https://github.com/zedensix/nuvio-web/compare/v1.0.40...v1.0.41) (2026-12-02)

### Features

* **player:** watch party with guests joining from a link ([988df60](https://github.com/zedensix/nuvio-web/commit/988df608b0b202d6ad4157681156ef55874ba871))

### Bug Fixes

* **nuvio:** drop the supporter wall endpoint Nuvio removed ([2ca8b6c](https://github.com/zedensix/nuvio-web/commit/2ca8b6c9b9321d4484a378afec91d33dd1a45136))

## [1.0.40](https://github.com/zedensix/nuvio-web/compare/v1.0.39...v1.0.40) (2026-11-29)

### Features

* **player:** edge-to-edge controls on a sideways phone, rotation follows the phone, clearer pull to refresh ([57f5978](https://github.com/zedensix/nuvio-web/commit/57f597839116e9c8a6a740de89fc5843b7acb3a8))

### Bug Fixes

* **pwa:** status bar follows the app's mode, mise installs Bun, deps and Chromium ([1c0d4cd](https://github.com/zedensix/nuvio-web/commit/1c0d4cd891acbb0b5f618de69e795de66f62ea05))
* **desktop:** keep the display awake while the in-window mpv plays ([b03c977](https://github.com/zedensix/nuvio-web/commit/b03c977c8a192eafc7312f159aebaae0c3b37d6e))
* **profiles:** close the edit and delete dialogs once a save redirects back ([cb33385](https://github.com/zedensix/nuvio-web/commit/cb33385057aaaa319c1b4fe5db674fb2ad747257))
* GoTrue session_not_found for revoked sessions, proofread fr/es/de copy, fill the ultrawide stat row ([7080d7b](https://github.com/zedensix/nuvio-web/commit/7080d7b1591f6af769ebe9065e5f9c160b91710b))

## [1.0.39](https://github.com/zedensix/nuvio-web/compare/v1.0.38...v1.0.39) (2026-11-24)

### Features

* **player:** up-next card with countdown setting, and pick a stream from an episode's menu ([1791df1](https://github.com/zedensix/nuvio-web/commit/1791df1b2bed779baf88ac1c8898e1e8c23791bc))

### Bug Fixes

* **player:** restore the minimized player and only fire the outro on play-through ([3ef4e7b](https://github.com/zedensix/nuvio-web/commit/3ef4e7bc353174cdfceef18c754c2eea4afdfcf5))
* **deps:** update minor and patch updates (#76) ([4528f1a](https://github.com/zedensix/nuvio-web/commit/4528f1a56e80a4bbbca669072f31293e49297d3f))

## [1.0.38](https://github.com/zedensix/nuvio-web/compare/v1.0.37...v1.0.38) (2026-11-19)

### Bug Fixes

* **admin:** stop calling window totals "per day" and leave marked-as-watched episodes out of play stats ([c576e38](https://github.com/zedensix/nuvio-web/commit/c576e38b1cdea48957aba9785a1f99d2de6d6ae4))

## [1.0.37](https://github.com/zedensix/nuvio-web/compare/v1.0.36...v1.0.37) (2026-11-19)

### Features

* **calendar:** month view and redesign, plus server cache for profiles, avatars, home layout, collections and TVmaze ([d8b37dd](https://github.com/zedensix/nuvio-web/commit/d8b37dd100205f88ca7a34548f8a872a0dc93483))
* optional Redis cache for addon answers, settings and last-played links, plus a loading state on profile pick ([834d54b](https://github.com/zedensix/nuvio-web/commit/834d54b99cc80d028fd13340b20dda5577e95336))

### Performance Improvements

* cache the layout's settings pulls per profile and load profiles and avatars in parallel ([bdb90f1](https://github.com/zedensix/nuvio-web/commit/bdb90f169bf068e34a61481440c21d6d058ea992))

## [1.0.36](https://github.com/zedensix/nuvio-web/compare/v1.0.35...v1.0.36) (2026-11-19)

### Features

* count watch history as watched, paginate history, stream home rows (#78) ([5652118](https://github.com/zedensix/nuvio-web/commit/56521182bb97b56fe4fdf19a775e4c947b6e87ad))

## [1.0.35](https://github.com/zedensix/nuvio-web/compare/v1.0.34...v1.0.35) (2026-11-17)

### Bug Fixes

* handle uncached streams ([4d91949](https://github.com/zedensix/nuvio-web/commit/4d919498cd81332b156dba19031cfc1315695be2))

## [1.0.34](https://github.com/zedensix/nuvio-web/compare/v1.0.33...v1.0.34) (2026-11-16)

### Bug Fixes

* **player:** carry the picked audio and subtitle languages to the next episode ([73c5e45](https://github.com/zedensix/nuvio-web/commit/73c5e45557d44de6d92698c6bc471f68cee2ce79))
*  switch remuxed audio in place ([7cf4e46](https://github.com/zedensix/nuvio-web/commit/7cf4e467ef3d0781cae9ba21d0c0077a791b2844))
* **player:** resume mpv at the saved position and fullscreen the app window under it ([5791e68](https://github.com/zedensix/nuvio-web/commit/5791e68184de82d53a0e1b7397c2e5236ca810ee))

## [1.0.33](https://github.com/zedensix/nuvio-web/compare/v1.0.32...v1.0.33) (2026-11-12)

### Features

* **desktop:** animated splash while the server starts, and install the app uncompressed ([c655ab8](https://github.com/zedensix/nuvio-web/commit/c655ab8bb9fccec7dc05f4521258f36b9c4a4cd7))
* **profiles:** use the main profile's addons on a profile set to share them, and mark the main profile in the picker ([fa132b4](https://github.com/zedensix/nuvio-web/commit/fa132b42ef1783164fa758a5c5808df0b5ff268b))
* **watch:** ask the addons past their caches from the fourth refresh of a video's sources ([3d70f88](https://github.com/zedensix/nuvio-web/commit/3d70f880f90e1fe3d08c8ad49d31c25a06d6f73e))
* **player:** show only the loader until a source is known to play here or in mpv ([c0ff99a](https://github.com/zedensix/nuvio-web/commit/c0ff99a7e4c272b15cf4864c5e8cffdc9bf5a6aa))
* **server:** log data and remote requests that take over a second ([8465b85](https://github.com/zedensix/nuvio-web/commit/8465b8555cd0154fb0c466bfbaf0992443a15b9b))
* **desktop:** add mise run install to build the app from source into /Applications, unquarantined ([1f0006e](https://github.com/zedensix/nuvio-web/commit/1f0006e7337f1c7dd8b4ad20b011394cf9fca57a))
* **desktop:** check for updates every six hours and offer a downloaded one from the app menu ([c43786f](https://github.com/zedensix/nuvio-web/commit/c43786fb5effba5cb289797b7a557c4b8844128c))
* **desktop:** hand mpv the addon's proxyHeaders and subtitles, and give the in-window mpv the player's volume, boost, audio, subtitle and skip intro controls ([35df79c](https://github.com/zedensix/nuvio-web/commit/35df79c1aaae41a324720f101f38b3a3589ad814))
* **downloads:** send the addon's proxyHeaders with a download and let the desktop app pick its downloads folder ([f785878](https://github.com/zedensix/nuvio-web/commit/f785878caf6d8f9b06844dc878671eb0e7d87e16))
* **backend:** password reset, email confirmation and account deletion on the built-in backend, and a grace window for a lost refresh ([3ad6225](https://github.com/zedensix/nuvio-web/commit/3ad62259972401e62fb5330d74a1721b373091c3))
* **desktop:** download to the videos folder named like a media library, reuse a video's last source and mark it in the drawer ([2d6179f](https://github.com/zedensix/nuvio-web/commit/2d6179f924579774f142963a52f9d063b4ba06eb))

### Bug Fixes

* docs & refs (oro to zn6) ([fe3f0c9](https://github.com/zedensix/nuvio-web/commit/fe3f0c9c027ef5cbffdd9445becd725badf79e5f))
* **desktop:** only update to a newer release, so a build from source isn't replaced by the one it was built past ([c01836e](https://github.com/zedensix/nuvio-web/commit/c01836ee46c04333bc07a2b09d0e8c33b46560d4))
* **desktop:** never block the shell on mpv's core, so the in-window controls act at once ([989f274](https://github.com/zedensix/nuvio-web/commit/989f274cd506b5c56fdebb559e7e16156100ba5a))
* **watch:** stop episode hovers from resolving streams that filled the browser's connections and stalled the click ([2d7f60d](https://github.com/zedensix/nuvio-web/commit/2d7f60d8dae3f3c34965aefe432043d8a1c7ef98))
* **player:** keep the volume boost working in the desktop app and keep a 7.1 track's center when boosted ([dea5ea9](https://github.com/zedensix/nuvio-web/commit/dea5ea9918d216b2bbd8ec9a7dceb1f12090dcc9))
* **calendar:** stay under TVmaze's 20 calls per 10 seconds instead of collecting 429s ([894cf09](https://github.com/zedensix/nuvio-web/commit/894cf0932cb10b3f99feeed096550209af24f179))
* **server:** drop credential headers when an addon request redirects to another host ([ea30b58](https://github.com/zedensix/nuvio-web/commit/ea30b5840cf8f6c01980ca596c98e65035935835))

### Documentation

* **todo:** update the plan with what landed and what's left to try ([dc7dbc2](https://github.com/zedensix/nuvio-web/commit/dc7dbc2b029dd95c51e630cdd92263b2c1a03a84))

## [1.0.32](https://github.com/zedensix/nuvio-web/compare/v1.0.31...v1.0.32) (2026-11-08)

### Features

* **shell:** offer the web app or the desktop app from Install app, with this computer's installer ([5d2a0b3](https://github.com/zedensix/nuvio-web/commit/5d2a0b359e3d6d9924682299bbebf3d98251ecc1))

## [1.0.31](https://github.com/zedensix/nuvio-web/compare/v1.0.30...v1.0.31) (2026-11-07)

### Bug Fixes

* **desktop:** retry the server build once on Windows when Bun can't resolve adapter-bun.js ([2f81e59](https://github.com/zedensix/nuvio-web/commit/2f81e5972f06eadc53418baf175e9327c4c50d7b))

## [1.0.30](https://github.com/zedensix/nuvio-web/compare/v1.0.29...v1.0.30) (2026-11-07)

### Features

* **ui:** poster-wall sign-in, one-accent admin, HTML admin emails, working dialog animations and checkbox states ([c7a52fd](https://github.com/zedensix/nuvio-web/commit/c7a52fd2c3e60319150aacd8c0ae8b93aa276eda))
* **desktop:** play sources the web view can't decode in a bundled, hardware-decoded mpv (#58) ([3f58401](https://github.com/zedensix/nuvio-web/commit/3f5840177f9fb4b180b8674d0cb412cef131b157))

### Bug Fixes

* build the macOS DMG with an explicit size and let addons and backends reach the LAN (#65) ([787af1c](https://github.com/zedensix/nuvio-web/commit/787af1ca3309ef762164077fb25368805096a70b))
* **auth:** sign-in works over plain-HTTP LAN, shows where it signs in, and logs why it fails ([70a6488](https://github.com/zedensix/nuvio-web/commit/70a648837124aab08717277b1a9ddb7821e4bdb1))

## [1.0.29](https://github.com/zedensix/nuvio-web/compare/v1.0.28...v1.0.29) (2026-11-05)

### Features

* **server:** graceful shutdown that lets background syncs finish ([cf25501](https://github.com/zedensix/nuvio-web/commit/cf255019d45a309785e6ca0b92f068859426cd5c))
* **backend:** built-in Nuvio-compatible backend without Supabase ([9dbbe15](https://github.com/zedensix/nuvio-web/commit/9dbbe15e23bf7d0f56d89be8babd8f48c4fc8be7))
* **admin:** tabs, anonymous stats, notifications and SMTP ([963b6c9](https://github.com/zedensix/nuvio-web/commit/963b6c9e9f823fd3d113b0bd9a05e003c7d153a6))
* **auth:** sign in through a custom Nuvio-compatible backend ([b68d8f6](https://github.com/zedensix/nuvio-web/commit/b68d8f693587bf17a9f79ef95d40a0bedfd103c7))
* **profiles:** remember the selected profile in this browser ([d7ca305](https://github.com/zedensix/nuvio-web/commit/d7ca3057bba8cbd65877c62e11b280b1b7688355))
* **addons:** paginated browse page, addon details and type labels ([87786fa](https://github.com/zedensix/nuvio-web/commit/87786fab16fe6455463e12f590bfc9e9a0815495))
* **calendar:** upcoming episodes page and new-episode badges ([29a6472](https://github.com/zedensix/nuvio-web/commit/29a6472e250077432e6572fddd8c99356d881e58))
* **player:** media session, shortcuts, MKV subtitles and an ultrawide frame ([bfe7813](https://github.com/zedensix/nuvio-web/commit/bfe7813761a26e6ce5e790471d3c9fb50352214a))
* **logger:** aligned access lines with response times ([10166d5](https://github.com/zedensix/nuvio-web/commit/10166d57964f21bebcacf7a497a0ad227f6735c8))
* **i18n:** add the strings for the new screens ([2d40595](https://github.com/zedensix/nuvio-web/commit/2d4059589ce322de3cae32878de281336ff3dffb))

### Bug Fixes

* **auth:** link forgot password directly to reset page (#57) ([5c3bbba](https://github.com/zedensix/nuvio-web/commit/5c3bbba78e9045edd0c8b007ea91ea8415d8caa5))
* **admin:** sign out official API sessions when the default backend changes ([7ca5314](https://github.com/zedensix/nuvio-web/commit/7ca531432fbc527a61de24fafb0ffe8c499d757e))
* **server:** accept any URL the browser is on, plain HTTP included ([f4a6e2b](https://github.com/zedensix/nuvio-web/commit/f4a6e2bbebcb1cb848ba799ba418bef19f846a62))
* **docker:** drop the build-time origin, read the scheme from PROTOCOL_HEADER ([7e97a73](https://github.com/zedensix/nuvio-web/commit/7e97a73eea2f174b4baa54e6e54975fddc6d18d5))
* **downloads:** bound the fan-out and validate stored files ([9214796](https://github.com/zedensix/nuvio-web/commit/9214796aecacda53524f96db9aaecd5a6455a35c))
* **sync:** stop losing queued writes and scope data per account ([d16dfcd](https://github.com/zedensix/nuvio-web/commit/d16dfcdf72c836e15e9f4f3e96400b0d485aede6))
* **security:** harden fetches, profile data and response headers ([33170c4](https://github.com/zedensix/nuvio-web/commit/33170c4ff7d48fad249d6c586387836b678319ca))

### Documentation

* backends, admin, player, sync and security changes ([3b0439c](https://github.com/zedensix/nuvio-web/commit/3b0439c8811daff3bde5fc499249fbfbb025171c))

## [1.0.28](https://github.com/zedensix/nuvio-web/compare/v1.0.27...v1.0.28) (2026-10-29)

### Features

* **errors:** report client errors to Sentry ([1e69497](https://github.com/zedensix/nuvio-web/commit/1e694974e5ffc1b31cf4a95449da44df9d6fa0f7))

### Bug Fixes

* **addons:** dedupe every addon list rendered with keys ([73b40a3](https://github.com/zedensix/nuvio-web/commit/73b40a325bdfbd3b5cebaa0172105b023af8d7f8))

## [1.0.27](https://github.com/zedensix/nuvio-web/compare/v1.0.26...v1.0.27) (2026-10-29)

### Bug Fixes

* **addons:** drop duplicate episode ids from a meta (#50) ([bdbe662](https://github.com/zedensix/nuvio-web/commit/bdbe662ab25aa1430c6199522f3b7d755e7d34c5))

## [1.0.26](https://github.com/zedensix/nuvio-web/compare/v1.0.25...v1.0.26) (2026-10-29)

### Features

* **player:** name audio languages, open subtitles as a dropdown (#48) ([004f70d](https://github.com/zedensix/nuvio-web/commit/004f70d9e64a030f00146b0f87af5285126f7cce))

## [1.0.25](https://github.com/zedensix/nuvio-web/compare/v1.0.24...v1.0.25) (2026-10-23)

### Code Refactoring

* **settings,account:** one route per section under a shared layout ([7154431](https://github.com/zedensix/nuvio-web/commit/71544319345bdb3ee9d9adfb5902b3a87d2f1e3c))

## [1.0.24](https://github.com/zedensix/nuvio-web/compare/v1.0.23...v1.0.24) (2026-10-22)

### Features

* **ui:** one filter drawer everywhere, search replaces discover and the command palette ([d95a272](https://github.com/zedensix/nuvio-web/commit/d95a2728384ae1131ef95123e8082b02eaa993ca))
* **mobile:** app-style settings, account, sheets and player pickers, meta browser cache ([5ba5279](https://github.com/zedensix/nuvio-web/commit/5ba5279e2dcd855a38e000160613479498c2d61e))
* **player:** touch gestures on phones and tablets (#45) ([3811591](https://github.com/zedensix/nuvio-web/commit/38115910452ade403943cda01831dd1b9a34a5ed))

### Documentation

* refresh screenshots, add phone showcase, rewrite architecture around data flow ([1bec7d6](https://github.com/zedensix/nuvio-web/commit/1bec7d66f1b799101d946adeb53998c79c51c397))

### Code Refactoring

* **settings:** drop the redundant account card from the phone list ([a1f41dc](https://github.com/zedensix/nuvio-web/commit/a1f41dc588e693699470a08b6cd6df0c5175af53))

## [1.0.23](https://github.com/zedensix/nuvio-web/compare/v1.0.22...v1.0.23) (2026-10-21)

### Features

* **mobile:** app-style mobile experience, touch player, theme fix (#42) ([8479e69](https://github.com/zedensix/nuvio-web/commit/8479e691e87b4296e5e484c65c929acc7616e503))

### Documentation

* **changelog:** list #39 under 1.0.22 ([a7c613c](https://github.com/zedensix/nuvio-web/commit/a7c613c7cc879bf5299d793c40c380f4bcbdac6d))

## [1.0.22](https://github.com/zedensix/nuvio-web/compare/v1.0.21...v1.0.22) (2026-10-20)

### Features

* **player:** send a User-Agent to TheIntroDB (#38) ([6bc2a40](https://github.com/zedensix/nuvio-web/commit/6bc2a4041047f7180fb2084e510dee6563166ed0))

### Bug Fixes

* name every continue-watching card, tooltip the player's icon buttons (#39) ([4654aa4](https://github.com/zedensix/nuvio-web/commit/4654aa433091749e1da0e4b26fd5f5060f493a46))

## [1.0.21](https://github.com/zedensix/nuvio-web/compare/v1.0.20...v1.0.21) (2026-10-18)

### Bug Fixes

* **player:** move TheIntroDB client to API v4 ([536dfb8](https://github.com/zedensix/nuvio-web/commit/536dfb86c782079e9266d9dc1d68fb69326b3fef))

## [1.0.20](https://github.com/zedensix/nuvio-web/compare/v1.0.19...v1.0.20) (2026-10-15)

### Bug Fixes

* **player:** keep the center channel when downmixing, honour original audio, read stz2 and edit lists ([9011d5a](https://github.com/zedensix/nuvio-web/commit/9011d5a5f7c8f1ba65cc3d02b98e76f2968c08c8))

## [1.0.19](https://github.com/zedensix/nuvio-web/compare/v1.0.18...v1.0.19) (2026-10-13)

### Features

* **detail:** random episode button for series (#33) ([f115c84](https://github.com/zedensix/nuvio-web/commit/f115c8489a57a36d1af37dbfd1efaa6c98ae075c))

## [1.0.18](https://github.com/zedensix/nuvio-web/compare/v1.0.17...v1.0.18) (2026-10-05)

### Features

* fork e2e tests ([354d943](https://github.com/zedensix/nuvio-web/commit/354d9433aa829fa500431d9fa746ca7144680d14))
* sveltekit3 stable (#21) ([810404e](https://github.com/zedensix/nuvio-web/commit/810404e849965939adfbf70f177d6e33f4e34155))

### Bug Fixes

* **transcoding:** audio selection for direct files without native track support (#22) ([2b589c1](https://github.com/zedensix/nuvio-web/commit/2b589c100ec34a706b6b451c1ac269e03fc90b35))

## [1.0.17](https://github.com/zedensix/nuvio-web/compare/v1.0.16...v1.0.17) (2026-10-02)

### Bug Fixes

* data-shape crash (#19) ([d68d3d9](https://github.com/zedensix/nuvio-web/commit/d68d3d9b1eef1286e420088a40339fea9642ca8b))

## [1.0.16](https://github.com/zedensix/nuvio-web/compare/v1.0.15...v1.0.16) (2026-09-30)

### Features

* **player:** in-browser audio transmux, per-icon menus, reload-proof URL state, preferred audio language ([987de70](https://github.com/zedensix/nuvio-web/commit/987de70374c5262c4e9f6b0a26c95282c57217e9))

### Bug Fixes

* handle 429 on nuvio api ([2c21117](https://github.com/zedensix/nuvio-web/commit/2c211173fcee2ab1cba51965d585342b34e48e55))

## [1.0.15](https://github.com/zedensix/nuvio-web/compare/v1.0.14...v1.0.15) (2026-09-24)

### Features

* prettier ui & volume boost ([90efc84](https://github.com/zedensix/nuvio-web/commit/90efc842444fd6dae270e60912600eba2e6c45ca))
* showcase ([0143443](https://github.com/zedensix/nuvio-web/commit/0143443097b9efa28db98454d2ccce605259bba3))
* showcase ([25f820e](https://github.com/zedensix/nuvio-web/commit/25f820eb1d4cb113dea7559ce0317d59381be785))

### Bug Fixes

* docs images location ([002811b](https://github.com/zedensix/nuvio-web/commit/002811b43d03abd2b0c13cb1b02c038362fce43d))
* showcase ([693a6a2](https://github.com/zedensix/nuvio-web/commit/693a6a2d51b51e974167484bcc6a94d7d5921892))
* prek ([555b244](https://github.com/zedensix/nuvio-web/commit/555b244b71863a979c8890213dacd433774c8ced))
* remove gallery ([6aea28e](https://github.com/zedensix/nuvio-web/commit/6aea28e09fdfe2660ad8b5086c12d00a5959cc39))

## [1.0.14](https://github.com/zedensix/nuvio-web/compare/v1.0.13...v1.0.14) (2026-09-23)

### ⚠ BREAKING CHANGES

* everyone is signed out once. Sessions live in the data
directory: mount a volume on /app/data.

* perf(addons): stop waiting on slow addons, skip wrong-title metas

- getMeta returns at the first provider in registry order instead of
  waiting for every one, and skips a meta whose IMDb / TMDB / Kitsu id
  contradicts the requested title (the remake-instead-of-original case)
- Manifest fan-out goes through pooledMap
- Load failures are reason codes (timed out, HTTP status, invalid,
  blocked, unreachable) instead of raw upstream messages
- Drop the dead getStreams / homeRows / searchCatalogs remote queries

* fix(playback): consistent progress, reliable resume, working episode links

- Progress matches across URL ids, episode-derived ids and
  season/episode, so the detail page, CTA and player agree with the
  homepage; "mark unwatched" clears the player's rows too
- playOrder drops unnumbered and duplicate episodes, fixing
  "Continue S1E1" while on E2
- Resume seeds from local progress and re-seeks when the position
  arrives late; finished episodes start from the beginning; saves no
  longer wait for the meta
- The playback handoff no longer writes $state inside a $derived
- The header shows "S1E2 · name" instead of the release filename
- Episode cards are links; hls.js loads only for HLS sources; streamed()
  resets on a new path only
- Detail progress streams from the load; titleProgress and
  playbackContext are gone

* feat(sync)!: own user-data store with Nuvio mirroring and live updates

Library, watch progress and history live in this instance's SQLite per
user and profile, and are served from there. NuvioSync mirrors both ways
in the background: every 5 minutes for active users, immediately on
sign-in and app open, newer change wins, failed pushes back off. Nuvio
being down never blocks the web app.

Open tabs get every change over SSE (/api/events); the sync store
applies it in order, catches up on a gap, and relaxes its poll from
90 s to 10 min while connected.

- The sync store persists and broadcasts only what changed, with a
  batched markManyWatched
- Stats read the local store; deleting a profile's data clears it here
  after Nuvio
- docs/sync.md documents source of truth, cadence and conflicts

BREAKING CHANGE: user data lives in the data directory: mount and back
up /app/data. Browsers rebuild their local cache once.

* feat(i18n): translate the app into French, Spanish and German

paraglide-js with English as the base locale and fr / es / de
translations of every UI string, toasts, aria labels, page titles and
the server messages that reach the UI. The locale comes from a cookie,
then the language the server rendered, then the browser; a switch sits
in Settings → Appearance. Dates, numbers and language names follow the
active locale.

- Registry and download failures carry codes the UI translates, so
  cached or worker-made errors aren't stuck in one language
- A parity test fails on any missing or mismatched message

* docs: required data volume, i18n and sync conventions

README and the install guide mount /app/data. CLAUDE.md records that
this server is the source of truth for user data, that only
NUVIO_TOKENS refreshes Nuvio tokens, and that UI copy goes through
paraglide. TODO.md tracks what's left.

* chore: docs ([0afe2c4](https://github.com/zedensix/nuvio-web/commit/0afe2c41a50a2dcf1201fa09abd58e58ef08cd7d))

### Features

* own backend with live sync, i18n, and security hardening (#14) ([0afe2c4](https://github.com/zedensix/nuvio-web/commit/0afe2c41a50a2dcf1201fa09abd58e58ef08cd7d))

### Bug Fixes

* remove forkpreloads ([78b7b4a](https://github.com/zedensix/nuvio-web/commit/78b7b4a16aee6b14e25d2ab96135818a652bd28f))

## [1.0.13](https://github.com/zedensix/nuvio-web/compare/v1.0.12...v1.0.13) (2026-09-21)

### Features

* smarter precommit + pinact ([7a8b4c9](https://github.com/zedensix/nuvio-web/commit/7a8b4c99dad1a8f57939d8b8c20ad149bef29a02))

## [1.0.12](https://github.com/zedensix/nuvio-web/compare/v1.0.11...v1.0.12) (2026-09-18)

### Features

* offline page ([3076344](https://github.com/zedensix/nuvio-web/commit/30763443ad81ff11b7016711a8aa963ffcd0d7a0))

## [1.0.11](https://github.com/zedensix/nuvio-web/compare/v1.0.10...v1.0.11) (2026-09-17)

### Features

* docs ([9c03049](https://github.com/zedensix/nuvio-web/commit/9c03049b7a61728479a25451ff1e19ab91f62072))
* docs trigger flow ([126eedb](https://github.com/zedensix/nuvio-web/commit/126eedbb9fcd0fd520b59a0ec6d49e218cc3ac93))

## [1.0.10](https://github.com/zedensix/nuvio-web/compare/v1.0.9...v1.0.10) (2026-09-17)

### Bug Fixes

* claude settings ([865f2b8](https://github.com/zedensix/nuvio-web/commit/865f2b8235203f100d45f8041b94c70d2c8e9ed3))

## [1.0.9](https://github.com/zedensix/nuvio-web/compare/v1.0.8...v1.0.9) (2026-09-08)

### Bug Fixes

* streams drawer ([#10](https://github.com/zedensix/nuvio-web/issues/10)) ([1acfeed](https://github.com/zedensix/nuvio-web/commit/1acfeedb16f0ab95e8c926340d4148f9082da353))

## [1.0.8](https://github.com/zedensix/nuvio-web/compare/v1.0.7...v1.0.8) (2026-09-03)

### Features

* admin page ([ad787be](https://github.com/zedensix/nuvio-web/commit/ad787be9e2e3044c37f2598ab4dac7f4de1ca3ca))

## [1.0.7](https://github.com/zedensix/nuvio-web/compare/v1.0.6...v1.0.7) (2026-09-03)

### Bug Fixes

* nuvio contract checks ([fcacd96](https://github.com/zedensix/nuvio-web/commit/fcacd96bfa12198f25b9a5d60d26774c4b4de6de))

## [1.0.6](https://github.com/zedensix/nuvio-web/compare/v1.0.5...v1.0.6) (2026-09-03)

### Features

- api spec automation
  ([ed8dd4b](https://github.com/zedensix/nuvio-web/commit/ed8dd4bab07915d66285da36f4395cfb951b48bd))

### Bug Fixes

- discover page navigation
  ([7dc63eb](https://github.com/zedensix/nuvio-web/commit/7dc63eb1e35b33c622bd84200b5d96526e97e7d1))

## [1.0.5](https://github.com/zedensix/nuvio-web/compare/v1.0.4...v1.0.5) (2026-09-02)

## [1.0.4](https://github.com/zedensix/nuvio-web/compare/v1.0.3...v1.0.4) (2026-09-02)

### Bug Fixes

- docs
  ([6ccb9eb](https://github.com/zedensix/nuvio-web/commit/6ccb9eb12dffd914758c400bfddb9475757e7d4f))
- e2E
  ([f521f86](https://github.com/zedensix/nuvio-web/commit/f521f86a42e6a2242cd67f079846d1520d576410))
- performance & media reconciliation
  ([c721a61](https://github.com/zedensix/nuvio-web/commit/c721a6149ac703b099c4afdca9521ede3f044ba5))
- tests & readme
  ([562d2cb](https://github.com/zedensix/nuvio-web/commit/562d2cbd0c1da2db9415a244b06d73db11d7a830))

## [1.0.3](https://github.com/zedensix/nuvio-web/compare/v1.0.2...v1.0.3) (2026-09-02)

### Features

- multi-tab broadcast channel (sync)
  ([789d27c](https://github.com/zedensix/nuvio-web/commit/789d27cae0263502604b96f46f1940749d6efa05))

### Bug Fixes

- test coverage
  ([b7ddc38](https://github.com/zedensix/nuvio-web/commit/b7ddc381f04dc504359ac3a42ee932d0d4f010c5))

## [1.0.2](https://github.com/zedensix/nuvio-web/compare/v1.0.1...v1.0.2) (2026-09-02)

### Bug Fixes

- ui consistencyt
  ([0f663b8](https://github.com/zedensix/nuvio-web/commit/0f663b80dee37193de67608c2e63c18cebc06c26))

## [1.0.1](https://github.com/zedensix/nuvio-web/compare/v1.0.0...v1.0.1) (2026-09-02)

### Features

- settings & account tabs
  ([48c5326](https://github.com/zedensix/nuvio-web/commit/48c53263010993cfc4a2500f9c33096c164f1982))

## 1.0.0 (2026-09-02)

### Features

- playwright showcase screenshots
  ([#1](https://github.com/zedensix/nuvio-web/issues/1))
  ([b1b9696](https://github.com/zedensix/nuvio-web/commit/b1b969665cebf7bef567d1a60861a40016e909f1))
- add @semantic-release/github plugin, RELEASE_TOKEN for protected-branch push
  ([#4](https://github.com/zedensix/nuvio-web/issues/4))
  ([11122df](https://github.com/zedensix/nuvio-web/commit/11122df0acb4b0cb29426d063f663358bca60aa2))
- addons page
  ([65d2858](https://github.com/zedensix/nuvio-web/commit/65d2858dc0d02fc126142f9ad95d81477bc6e187))
- auth & lint
  ([fd4fdea](https://github.com/zedensix/nuvio-web/commit/fd4fdea9ce1bc01c18b94a647957601bdb421bc2))
- better media cards, smarter episode drawer, better player ui/ux
  ([373cc6e](https://github.com/zedensix/nuvio-web/commit/373cc6ed30e093c524d49cffba73efedad38f673))
- better player, streams and docs
  ([08fa7ca](https://github.com/zedensix/nuvio-web/commit/08fa7caf545014f1589032d6799d1e42fcebec08))
- client-side codec detection, subtitle conversion, remote-fn tests
  ([e1e4b6d](https://github.com/zedensix/nuvio-web/commit/e1e4b6de15eacf6e04e5f98baef86912c3a39b4f))
- components
  ([ea2e86c](https://github.com/zedensix/nuvio-web/commit/ea2e86cdc376efaec7c72c3a1bb42d3db2920e04))
- context menus, security fixes, toasts, ctas
  ([86f8273](https://github.com/zedensix/nuvio-web/commit/86f8273ebc3f1761b30202d96a5ea2e7e0d0d252))
- detect silent media
  ([0c5be24](https://github.com/zedensix/nuvio-web/commit/0c5be2428943773eebdc878b544bd4e1b83630c2))
- discover & homepage
  ([244257d](https://github.com/zedensix/nuvio-web/commit/244257dda5bcab96f17fc852a723a42b14cd4d58))
- dockerfile
  ([e2b5a1f](https://github.com/zedensix/nuvio-web/commit/e2b5a1ff033d190db217f477912d3562352ca421))
- logger & release system
  ([#2](https://github.com/zedensix/nuvio-web/issues/2))
  ([cfeff7a](https://github.com/zedensix/nuvio-web/commit/cfeff7aa3663549673808f808bc8ebb2ab4c0fbf))
- media info button in player
  ([b86460b](https://github.com/zedensix/nuvio-web/commit/b86460b25c0ba2caad41e175ec433827a150a912))
- node types
  ([f6e90e6](https://github.com/zedensix/nuvio-web/commit/f6e90e60192556c245a5063a3532350dec7631c4))
- page struct
  ([912280c](https://github.com/zedensix/nuvio-web/commit/912280c552b7b7aed5220b72318204b5ff0fffc6))
- page title, branding & better media info
  ([eea11ff](https://github.com/zedensix/nuvio-web/commit/eea11ffa263b97d865a73e0c0a7076fe85d6f306))
- player loading, continue watching
  ([b0909c7](https://github.com/zedensix/nuvio-web/commit/b0909c775874287e524537f9bd1bd0fb0e0f1422))
- player scaffold
  ([0e7e9fb](https://github.com/zedensix/nuvio-web/commit/0e7e9fbce1297d1b4f86346fa06e53ec3e7488b4))
- prettier carousel, subtitle settings, library sorting, auth branding, search
  auto-run on type (with debounce), episode navigation within player
  ([ca341c7](https://github.com/zedensix/nuvio-web/commit/ca341c7f5063c2cd101cf9a31b95975b0ed8f8b6))
- query cache
  ([220b168](https://github.com/zedensix/nuvio-web/commit/220b168da72cbdda113c4b7069f3ee7469abf880))
- sexier ui
  ([de12d4e](https://github.com/zedensix/nuvio-web/commit/de12d4e9dc56cfd8a5b2991fd402bd75c8c170f6))
- skip intro/outro
  ([fe013d6](https://github.com/zedensix/nuvio-web/commit/fe013d6ffcb1a05cfc002eb2e19ce403565baaff))
- stricter rules
  ([1be8ba7](https://github.com/zedensix/nuvio-web/commit/1be8ba70d773f01feb7aaa92b895fc196eb4d664))
- sv base
  ([130263d](https://github.com/zedensix/nuvio-web/commit/130263d7114742888b4117609f1f420952a4690e))
- sveltekit 3 candidate
  ([3ed7610](https://github.com/zedensix/nuvio-web/commit/3ed761085c3ea46e7c42b56a27b11ef223fe9248))
- sync
  ([14a41a0](https://github.com/zedensix/nuvio-web/commit/14a41a0711e0a3f4bb795bedf1c471abd0b7cfd0))
- synced ui settings
  ([11e63cf](https://github.com/zedensix/nuvio-web/commit/11e63cf1fc63704cda13646a5c93a24bdaa79b69))
- todo & svelte smol upgrade
  ([2916fdc](https://github.com/zedensix/nuvio-web/commit/2916fdc56a7a01bcecedff5fcbb29b9f37b7f501))
- ui enhancements, quality settings, playback error handling, stats page,
  license, disclaimer
  ([845c100](https://github.com/zedensix/nuvio-web/commit/845c1004c2eb6cfbdafb2b3c6c758c6310845e98))

### Bug Fixes

- animations
  ([17ba0f0](https://github.com/zedensix/nuvio-web/commit/17ba0f00975fcc418bf3a839b79c769d703640d9))
- cast, series watched, search suggestions
  ([9f2d854](https://github.com/zedensix/nuvio-web/commit/9f2d854554b289649cb3361856a480234a9e2808))
- code quality
  ([6d068e3](https://github.com/zedensix/nuvio-web/commit/6d068e39815cd8bf8d8f9e7f38a6c13b261a31f7))
- lint
  ([19e7281](https://github.com/zedensix/nuvio-web/commit/19e72810c50025b5410f28746af3e45dbfe3fe8b))
- missing semantic release dep
  ([70ce0bc](https://github.com/zedensix/nuvio-web/commit/70ce0bc58defc081d44897fe999cef59eb80efd6))
- navigation
  ([022773f](https://github.com/zedensix/nuvio-web/commit/022773f07fb678e293e70c6d8e9b582079efd4ea))
- page loads
  ([420ce0a](https://github.com/zedensix/nuvio-web/commit/420ce0ae5ef8506c1ce499fd95d05bdd1814f629))
- perf & some browser errors
  ([0d2870d](https://github.com/zedensix/nuvio-web/commit/0d2870d5415f8997a62b07a5961477966d491045))
- player ui
  ([2bd2002](https://github.com/zedensix/nuvio-web/commit/2bd200221a6ed77b678cea86cb5a3d8f12621cbe))
- poster loading
  ([a85d875](https://github.com/zedensix/nuvio-web/commit/a85d8752ccd5ad403a0d5c4ebb0df2f4a2af8780))
- profile switcher
  ([7d81524](https://github.com/zedensix/nuvio-web/commit/7d81524b580ffdb5c85ac87e643c503d57cdeee4))
- release conf
  ([6a398b2](https://github.com/zedensix/nuvio-web/commit/6a398b28dd33155a70d6f1bd988b3b300a4a6d09))
- stream filtering
  ([675a1f9](https://github.com/zedensix/nuvio-web/commit/675a1f9eecfcf2e51f3565b8fbd0437893d771f9))
- ui
  ([481b6d0](https://github.com/zedensix/nuvio-web/commit/481b6d0f6a12edfd73898ed4a4a8058f3cd6b71b))
- video decode false positives, switch toggle, test coverage
  ([89aabb0](https://github.com/zedensix/nuvio-web/commit/89aabb031fa8c372a254a789670e2f4d9ed2b55f))
- watch history design, subtitle appearange, library sync store, links
  ([42d3e71](https://github.com/zedensix/nuvio-web/commit/42d3e71ab87ed49a62f030871daaa1ad123591fc))
- watch progress
  ([5f5bf4e](https://github.com/zedensix/nuvio-web/commit/5f5bf4ed4a71a997988cb624ddafb9b1fc949840))
