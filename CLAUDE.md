# CLAUDE.md

**Fake Google + Peek**: en falsk Google-forside (web) som tilskueren søger på, og magikerens egne værktøjer: peek (se søgningen live) og inject (send et ord, så tilskuerens side springer til ægte Google). Dansk UI. Se README.md.

Basis og fælles regler: https://github.com/Thyxo/Thyxo (guides/magi.md, guides/webapps.md, guides/iphone-apps.md).

## Byg og udgiv

- Web: statisk, ingen build. Lokalt: `python3 -m http.server 8000`. Push til `main` udgiver på Vercel (https://soeg.vercel.app).
- iOS (Peek): `cd ios && xcodegen generate`. Test: `swiftc ios/Peek/Model/*.swift ios/Tests/main.swift -o /tmp/t && /tmp/t`. CI (`.github/workflows/ios.yml`, kun ved ændringer i `ios/**`) bygger IPA → Release → `sidestore/apps.json`. **Hent `main` før du pusher** (CI committer selv). Hæv `MARKETING_VERSION` i `ios/project.yml` ved større ændringer.
- SideStore-source: `https://raw.githubusercontent.com/Thyxo/FakeGoogle/main/sidestore/apps.json`

## Arkitektur

- `index.html` – den falske Google-side. Sender `google`/`googleLive`, lytter efter `inject` (SSE + polling-fallback + tjek ved `visibilitychange`) og laver `location.replace` til ægte Google. Søgetyper: faner, `?m=`, hold 600 ms på logoet.
- `send.html` + `presets.js` + `list.html` – web-sender (THUMP, hurtig-liste, swipe-pad, preset-editor).
- `peek.html` – web-peek.
- `dashboard/` – relæ-dashboard (soeg.vercel.app/dashboard/, PIN 2700 som SHA-256 af `relae:2700` i `dash.js`). iOS-mørkt som de andre magi-apps (grupperede rækker, 29×29 ikoner, ark nedefra, ingen "AI-stil"). Overblik = flow i tre kolonner: Sender → Relæet → Modtager. Midten er relæets "bokse" (`CHANNELS`: Tekst, Inject, Kommando, Indstillinger, Tastatur klar, Kode, Sang; hver med felter, faste afsendere/modtagere og en forklaring). Grøn linje = der er sendt noget de sidste 10 sek. (ind fra den der skrev sidst); en prik løber afsender → boks → modtagere ved hver ny log-linje. Tryk på en boks = ark med forklaring. Sort bar-fix fra Thyxo/guides/webapps.md: `--app-h` måles i `dash.js`, kun `main#scroller` scroller, alle faste lag bruger `height: var(--app-h)`; diagnose-linje nederst i Indstillinger. Tryk på en enhed = ark med status og dens testknapper (tastatur, Fake Google, ur/Peek, Hypnotisk lyd/musik). Faner: Overblik · Log (live + historik i localStorage) · Rum · Indstillinger. Show-tjek, alarm ved udfald, PWA (`sw.js` scope `/dashboard/`, hæv `VERSION`). Læser relæets `/status` og `/status/:rum`; alle kald har `?c=dashboard`. Enheder genkendes på relæets `who` (User-Agent: `Keyboard`, `SecretKeys`, `SecretKeysWatch`, `Peek`, `browser-ios`).
- `config.js` – relay, rum, inject, defaultMode, ntfy, Discord.
- `ios/Peek/Model/` – ren Swift (kun Foundation): `SSEParser`, `RelayState` + `EventDiff`, `SwipeDecoder`, `Presets`, `InjectID`. Testes i `ios/Tests/main.swift`.
- `ios/Peek/App/` – `AppState` (indstillinger i UserDefaults, peek/inject-logik), `RelayClient` (URLSession.bytes, backoff), `Haptics`, `Speech`, `Notifier`.
- `ios/Peek/Views/` – faner Peek · Send · Swipe · Indstillinger, preset-editor.

## Relay-kontrakt (delt med Mosaik, Bio, Noter+ m.fl.)

`POST {relay}/r/{rum}` (JSON som text/plain, top-level felter merges, `null` sletter) · `GET {relay}/r/{rum}` · `GET {relay}/r/{rum}/events` (SSE, `{rev, state}`, state sendes ved connect).
Relæet har også `GET /status`, `GET /status/{rum}` (lyttere, hvem der er set, log; kilden ligger i NoterPlus/relay/server.ts) og `DELETE /r/{rum}`.
Felter: `google {q,at,via}`, `googleLive {q,at,done?}`, `inject {id,q,mode?,at}`, `injectAck {id,at}`. **Ændr aldrig eksisterende felter – tilføj kun.**

## Hemmelig styring

- index.html: hold 600 ms på Google-logoet → web → billeder → maps → YouTube (2 px streg blinker under logoet).
- Swipe-pad (web og app): dobbelttryk øverst til venstre (80×80) lukker. Peek "Skjul" lukkes på samme måde.

## Nemme at ødelægge

- `index.html` skal se ud præcis som i dag: ingen synlige nye elementer for tilskueren. Brug `location.replace`, aldrig `href =`.
- Inject må kun fyre, hvis det er nyt: `at > loadedAt` eller et andet id end det, der lå i rummet ved første state. Håndterede id'er gemmes i sessionStorage (`fg_inj_done`), så bfcache/tilbage ikke fyrer igen.
- SSE i Swift: `URLSession.bytes(...).lines` springer tomme linjer over, og de er dispatch-signalet. Derfor læses byte for byte.
- `EventDiff`: søgnings-haptik kun når `google.at` er ændret og nyere end appstart, så reconnect ikke giver dobbelt-haptik.
- Swipe-koder (kort, planeter, 20-liste) er ens i `presets.js` og `Presets.swift`. Ret begge.
- Ikonet genereres ikke. `icons/icon-512.png` og `AppIcon.appiconset/icon-1024.png` leveres af ejeren.
