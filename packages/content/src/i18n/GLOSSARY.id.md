# Indonesian glossary

Rules for the Indonesian dictionaries (`id.*.ts`), so every screen says the same thing the same
way. The store texts (`docs/STORE.md`) follow it too. The voice is **professional game
Indonesian**, the way top mobile strategy and hero games are localized: formal but not stiff,
with the standard game terms Indonesian players already use.

## Voice

- Address the player as **Anda** (formal, capitalized), never "kamu" or "lu". Most sentences need no
  pronoun at all: "Tingkatkan Tungku ke Lv. 5", not "Kamu harus meningkatkan Tungku".
- Baku and concise: standard spelling (KBBI), no slang ("nih", "yuk", "dong", "aja", "gak"), no
  chatty asides. Neutral like a game UI: "Stamina tidak cukup", not "Yah, energimu habis!".
- One term per concept, everywhere (see the table). Common game terms stay in English when Indonesian
  games keep them: Hero, Skill, Ultimate, Stamina, EXP, Buff, Debuff, Stun, Cooldown, Boss, Stage,
  Rally, Top-up, VIP, Event, Pass, Banner, SSR / SR / R, HP, ATK, DEF, Lv.
- Buttons and tabs are short verbs or nouns in Title Case: "Bangun", "Tingkatkan", "Klaim",
  "Kumpulkan", "Atur Formasi". A key that is ALL CAPS in English stays ALL CAPS.
- Effects as numbers first, like the English: "ATK pasukan +10%", "Kecepatan bangun +15%".
- Keep every `{placeholder}` exactly as written, every `<b>…</b>` pair, and leading or trailing
  spaces and separators (`·`). Placeholders may move within the sentence.
- Numbers and times come from placeholders; do not add units the English does not have.
- Keyboard hints (`E`, `WASD`) stay as they are.
- Buttons, tags and HUD labels must not get much longer than the English.

## Names that stay in English

THAWLINE, hero names (Sera Emberveil, …), pet names (Snow Fox, Frost Owl, Ember Hound), skin names,
shop product and bundle names, Frost Pass, Frost Colossus, Hall of Chiefs, VIP, SSR / SR / R, Chief
(as a title: "Chief Lv.5"), the state number ("State 12"), alliance tags, the Chief skills BLAST and
HEAT UP.

## Terms

| English                | Indonesian               | Notes                                                                     |
| ---------------------- | ------------------------ | ------------------------------------------------------------------------- |
| alliance               | aliansi                  |                                                                           |
| alloy                  | paduan                   | the gear material                                                         |
| arena                  | Arena                    |                                                                           |
| bait                   | umpan                    |                                                                           |
| banner (recruit)       | banner                   | "hero banner": banner hero                                                |
| battle                 | pertempuran              | nav button: TEMPUR                                                        |
| beast                  | monster                  | "Beast Hunt": Berburu Monster                                             |
| blizzard               | badai salju              | short form "storm": badai                                                 |
| build / upgrade        | bangun / tingkatkan      |                                                                           |
| builder                | pekerja bangunan         | "Second Builder": Pekerja Kedua                                           |
| chapter (story)        | bab                      |                                                                           |
| chest                  | peti                     |                                                                           |
| claim                  | klaim                    |                                                                           |
| coal                   | batu bara                |                                                                           |
| daily tasks            | tugas harian             |                                                                           |
| expedition             | Ekspedisi                | the PvE stage mode; "Idle Rewards": Hadiah Idle                           |
| festival tokens        | token festival           | "Frost Festival": Festival Es                                             |
| first top-up           | top-up pertama           |                                                                           |
| frozen / thaw / thawed | beku / mencairkan / cair |                                                                           |
| furnace                | tungku                   |                                                                           |
| gather                 | kumpulkan                |                                                                           |
| gems                   | permata                  |                                                                           |
| gift                   | hadiah                   |                                                                           |
| heal / infirmary       | sembuhkan / Rumah Sakit  | wounded: terluka                                                          |
| heat / warm zone       | panas / zona hangat      | freezing: membeku                                                         |
| help (alliance)        | bantuan                  |                                                                           |
| hero                   | Hero                     | always "Hero", never "pahlawan"; "Hero Shards": Shard Hero                |
| hope                   | Harapan                  | capitalized, it is a city stat                                            |
| law                    | hukum                    |                                                                           |
| level                  | level (Lv.)              | keep "Lv."                                                                |
| Lucky Wheel            | Roda Keberuntungan       | spin: putar                                                               |
| mail                   | surat                    | nav button: SURAT                                                         |
| march                  | barisan / berbaris       | "send a march": kirim pasukan                                             |
| meat                   | daging                   |                                                                           |
| Monthly Card           | Kartu Bulanan            |                                                                           |
| offline                | luring                   | "while you were away": selama Anda pergi                                  |
| Peace Shield           | Perisai Damai            |                                                                           |
| pet / pet food         | hewan peliharaan / pakan | short: hewan                                                              |
| pity                   | jaminan                  | "SSR guaranteed within 50": SSR dijamin…                                  |
| power                  | kekuatan                 |                                                                           |
| quest                  | misi                     |                                                                           |
| raid / raiders         | serbuan / perampok       |                                                                           |
| rally                  | Rally                    | "join the rally": ikut Rally                                              |
| rank / rankings        | peringkat                |                                                                           |
| recruit                | rekrut                   |                                                                           |
| report (battle)        | laporan                  | "report a player": laporkan                                               |
| research               | riset                    |                                                                           |
| reward                 | hadiah                   |                                                                           |
| scout                  | intai / pengintai        |                                                                           |
| season                 | musim                    |                                                                           |
| shards                 | Shard                    | "Hero Shards": Shard Hero                                                 |
| shop                   | toko                     |                                                                           |
| speedup                | Percepatan               |                                                                           |
| state (server)         | state                    | "State 12"                                                                |
| survivor               | penyintas                |                                                                           |
| tech (alliance)        | teknologi                |                                                                           |
| tier (troops, pass)    | tingkat                  |                                                                           |
| EXP Tomes (hero EXP)   | Buku EXP                 |                                                                           |
| troops                 | pasukan                  | Shieldwall: Dinding Perisai; Lancers: Penombak; Crossbows: Pemanah Silang |
| valley                 | lembah                   |                                                                           |
| wood                   | kayu                     |                                                                           |
| world map              | peta dunia               |                                                                           |
| energy / stamina       | Stamina                  | battle cost                                                               |
| garrison               | Garnisun                 |                                                                           |
| reinforce              | kirim bala bantuan       | "Reinforcements": Bala Bantuan                                            |
| lineup / formation     | Formasi                  | "Edit Lineup": Atur Formasi                                               |
| squad power            | Kekuatan Skuad           |                                                                           |
| win rate               | Peluang Menang           |                                                                           |
| victory / defeat       | MENANG / KALAH           | headings: Kemenangan / Kekalahan                                          |
| duplicate              | duplikat                 |                                                                           |
| skin                   | skin                     | "Skin Collection": Koleksi Skin                                           |
| outfit (hero)          | kostum                   | "Hero Outfits": Kostum Hero                                               |
| collection             | Koleksi                  |                                                                           |
| disband (alliance)     | bubarkan                 |                                                                           |
| repel (raid)           | pukul mundur             |                                                                           |
| Heat Pylon             | Pilar Panas              |                                                                           |
| insufficient X         | X tidak cukup            |                                                                           |
| retry                  | Coba Lagi                |                                                                           |
| summon (gacha pull)    | panggil / rekrut         | "Recruit ×10": Rekrut ×10                                                 |
