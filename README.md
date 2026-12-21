# Fake Google (peek + inject)

En side der ligner Googles mobil-forside (mørkt tema). To retninger via relayet:

- **Peek** (tilskuer → magiker): tilskueren søger, ordet sendes til relayet, og de lander på den ægte Google.
- **Inject** (magiker → tilskuer): du sender et ord fra din telefon, og tilskuerens side springer selv til en ægte Google-søgning (web, billeder, Maps eller YouTube).

## Rum
Rummet er hemmeligheden. Brug et tilfældigt navn, fx `magi-x7k2`, ikke `magi`.
`/?r=magi-x7k2` – URL'en ryddes med det samme, så tilskueren ikke ser det.

## Peek
1. Åbn siden på tilskuerens telefon (`/?r=dit-rum`).
2. Tryk på søgefeltet, så det ligner "Spørg Google", og giv telefonen tilbage.
3. De skriver og trykker **Søg** → ordet sendes, og de lander på ægte Google.
4. Du ser ordet på `peek.html?r=dit-rum` (eller i Peek-appen / dine andre apps).

## Inject
1. Tilskuerens telefon: `/?r=dit-rum` (samme side som ovenfor, ingen synlige ændringer).
2. Din telefon: `send.html?r=dit-rum` (gem på hjemmeskærmen; rummet huskes).
3. Skriv et ord og tryk **THUMP**, tryk på et punkt i hurtig-listen, eller swipe i lommen.
4. Tilskuerens side springer til ægte Google på ordet. Du får "✓ Modtaget".

Telefonen må gerne være låst imens: når tilskueren låser op, henter siden det seneste inject og springer inden for ca. 1–2 s.
Et gammelt inject fra før siden blev åbnet fyrer aldrig.

### Søgetype
Prioritet: valgt i `send.html` → `?m=w|i|m|y` på tilskuer-URL'en → fanerne ALLE/BILLEDER → `defaultMode` i `config.js`.
- **Auto** i `send.html` = tilskuer-siden bestemmer.
- **Hemmeligt skift:** hold 600 ms på Google-logoet → web → billeder → maps → YouTube. En 2 px streg under logoet blinker 1 s (blå/grøn/gul/rød).
- Er ordet en URL (`https://…`), åbnes den direkte.

### Swipe i lommen (`send.html` → Swipe)
Vælg preset, tryk **Start**. Skærmen bliver helsort. Swipe op/højre/ned/venstre (U/R/D/L).
Efter **matching period** (standard 2 s) uden nye swipes slås sekvensen op og sendes. Ingen match = intet sendes, så nonsens-swipes + vent = fortryd.
**Luk:** dobbelttryk øverst til venstre. **Øve-tilstand** viser sekvens og match og sender ikke.

| Preset | Koder |
|---|---|
| Planeter | U Merkur · R Venus · D Jorden · L Mars · UU Jupiter · RR Saturn · DD Uranus · LL Neptun · UD Pluto |
| Kort (53) | 1. swipe = kulør: U spar, R hjerter, D klør, L ruder. Kun 1 swipe = konge. Værdi: U es, R 2, D 3, L 4, UU 5, UR 6, UD 7, UL 8, RU 9, RR 10, RD knægt, RL dame. DDD = joker. Fx klør 7 = D U D, spar dame = U R L |
| Byer (20) | Nummer 1–4, 11–44 med cifrene 1=U 2=R 3=D 4=L. Fx 12 Madrid = U R. Printbar liste: `list.html?preset=byer` |

Egne lister laves under **Presets** (kopiér en indbygget, eller "+ Ny", "20-liste…" ud fra 20 navne). Gemmes i browseren; eksport/import som JSON.

## Peek-appen (iPhone, SideStore)
Native app med ægte haptik: fanerne **Peek · Send · Swipe · Indstillinger**. Erstatter `peek.html`/`send.html` til shows.
Installér: SideStore → Sources → + → `https://raw.githubusercontent.com/Thyxo/FakeGoogle/main/sidestore/apps.json` → Peek.

| Hændelse | Haptik |
|---|---|
| Swipe registreret | let × 1 (kan slås fra) |
| Inject sendt | medium × 1 |
| Inject modtaget | medium × 2 |
| Ny søgning fra tilskuer | kraftig × 2 (300 ms) |
| Ingen match / fejl | fejl-mønster |

Valgfrit: oplæsning med dansk stemme (AirPod i øret), "stav ordet", lokal notifikation. Indstillinger viser en QR-kode til tilskuer-URL'en.

**Begrænsninger (iOS):** Haptik virker kun med appen i forgrunden. Hold Peek eller Swipe åben (skærmen slukker ikke) og brug **Skjul**/sort swipe-skærm. Når appen er i baggrunden eller telefonen låst, stopper netværket: brug ntfy-notifikationer (samme emne som `config.js → ntfy`). Ingen push (SideStore giver ikke det entitlement), ingen Apple Watch-app. SideStore-signeringen udløber efter 7 dage og fornyes af SideStore.

## Hvad sendes (felter i rummet)
`POST {relay}/r/{rum}` (JSON som `text/plain`, felter merges, `null` sletter) · `GET {relay}/r/{rum}` · `GET {relay}/r/{rum}/events` (SSE)
- `google: { q, at, via }` – tilskuerens endelige søgning
- `googleLive: { q, at, done? }` – live mens de skriver (kan slås fra i `config.js`)
- `inject: { id, q, mode?, at }` – sendt af magikeren. `mode`: `web|images|maps|youtube`, udeladt = tilskuer-siden bestemmer
- `injectAck: { id, at }` – tilskuer-siden har modtaget og springer

Valgfrit: ntfy-emne og Discord-webhook i `config.js`.

## Kendte begrænsninger
- **iPhone kan ikke vibrere fra Safari.** Slå ntfy til i `send.html` → ⚙, så vibrerer telefon/Apple Watch ved "✓ Modtaget". Peek-appen (iOS) giver ægte haptik.
- **YouTube:** iOS kan spørge "Åbn i YouTube?", hvis appen er installeret.
- **Låst skærm:** iOS fryser siden, mens telefonen er låst. Injectet fanges, når den låses op (ikke før).
- Discord-webhook i `config.js` er offentlig, hvis repoet er offentligt.

## Filer
- `index.html` – den falske Google-side (sender søgning, modtager inject)
- `send.html` – din sender: tekst, hurtig-liste, swipe-pad, presets, indstillinger
- `presets.js` – indbyggede presets + swipe-logik (deles af `send.html` og `list.html`)
- `list.html` – printbar nummereret liste (`?preset=byer`)
- `peek.html` – din peek-skærm (live via Server-Sent Events)
- `dashboard/` – relæ-dashboard: https://soeg.vercel.app/dashboard/ (kode på siden). Status for tastatur, app, ur, Fake Google og Peek, rum, log, test og show-tilstand. Kan føjes til hjemmeskærmen.
- `config.js` – relay, rum, inject, defaultMode, ntfy, Discord, avatar, historik
- `ios/` – Peek-appen (XcodeGen, SwiftUI). `sidestore/apps.json` opdateres af CI
