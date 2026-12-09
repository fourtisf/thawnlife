# Store and legal compliance

Status of HANDOFF §6 and of what Apple, Google and the launch countries ask of THAWLINE, with the
answers to give in App Store Connect and Play Console. "Server" items are in the repository and
tested; "client" items are scheduled in M8 part 3 (see `docs/progress/M8.md`); "ops" items are
done once, by a person, outside the code.

Not legal advice: have a lawyer for the launch countries review the policy texts
(`infra/www/legal`) and the answers below before the first public release.

## Checklist

| Requirement                                                   | Server                                                         | Client                                                                                                     | Ops                                                    |
| ------------------------------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Digital goods only through IAP (Apple 3.1.1, Play Payments)   | Done (M7): receipts validated, refunds revoke                  | Done (M7 part 3): store sheet only, Restore button                                                         | Create the products (DEPLOY §5.2)                      |
| Random item odds shown before spending                        | Odds from content                                              | Done: recruit, Lucky Wheel, ice fishing                                                                    | –                                                      |
| Account deletion in the app (Apple 5.1.1(v), Play)            | Done: `/account/delete`                                        | Done (M8 part 3): Settings → Account → Delete account, typed word                                          | –                                                      |
| Account deletion without the app (Play)                       | Done: admin delete for web and email requests                  | –                                                                                                          | Publish `/delete-account` (DEPLOY §5.8)                |
| Sign in with Apple when Google sign-in is offered (Apple 4.8) | Done: Apple and Google id tokens                               | Done (M8 part 3): Apple + Google on iOS, Google on Android; link from a guest, restore on the start screen | Apple: enable the capability; Google: OAuth client ids |
| Revoke Apple tokens on deletion (Apple deletion guidance)     | Done (M8 part 2): code exchange, sealed token, revoke (below)  | Done (M8 part 3): sent on link and sign-in                                                                 | Sign in with Apple key in `.env`                       |
| User-generated content (Apple 1.2, Play UGC)                  | Done: word filter, reports, blocks, admin queue, chat delete   | Done (M8 part 3): ⋯ on chat lines, members, alliances; Report on map cities; blocks in Settings            | Review the report queue every day                      |
| Terms accepted before posting (Play UGC)                      | –                                                              | Done (M8 part 3): start screen links Terms and Privacy                                                     | –                                                      |
| Privacy policy URL, in the app and the listings               | –                                                              | Done (M8 part 3): Settings → Account → Legal and support                                                   | Publish `/privacy`, enter it in both consoles          |
| App Privacy labels / Data safety form                         | –                                                              | –                                                                                                          | Answers below                                          |
| Age rating questionnaires                                     | –                                                              | –                                                                                                          | Answers below                                          |
| Push prompt only after the tutorial; quiet hours              | Done (M7): quiet 22–08 local, daily cap, categories            | Done (M7 part 3): asked once after the tutorial                                                            | –                                                      |
| Indonesia: PSE registration                                   | –                                                              | –                                                                                                          | **Before** the Indonesian launch (below)               |
| Local currency pricing                                        | Prices from the store; VIP points from the reference USD price | Store-formatted prices                                                                                     | Price points below                                     |
| Encryption export                                             | HTTPS only                                                     | `ITSAppUsesNonExemptEncryption = NO` in `Info.plist`                                                       | Answer "standard encryption only" in App Store Connect |
| Target SDK levels                                             | –                                                              | Done (M8 part 3): API 36, checked in CI (below)                                                            | –                                                      |

## In-app purchases and random items

- Every paid item is an App Store / Google Play product, granted by the server only after it
  validates the receipt (`/iap/validate`). Refunds and revocations come in by server notification
  and take the items back. There is no web shop, no link to outside payment, and no reward for
  watching ads (the game shows no ads).
- `thawline.starter`, `thawline.builder`, `thawline.fund` and the six outfit bundles
  (`thawline.bundle_phoenix`, `_winterking`, `_stormcaller`, `_frostempress`, `_sunforge`,
  `_shadowfang`) are non-consumable; the client has a **Restore
  purchases** button (Apple asks for one when there are non-consumables). The Monthly Card and the
  Frost Pass are consumables that grant 30 days or one season: no auto-renewing subscription, so
  no subscription terms are needed. If they become subscriptions, add the price, period and
  cancellation text next to the buy button and in the listing.
- Odds are shown before anything is spent:
  - Hero recruit (gems): SSR 5%, SR 35%, R 60%, the banner hero 70% of SSRs, an SSR guaranteed
    within 50 recruits. Shown under the recruit buttons.
  - Lucky Wheel (one free spin a day, then 50 gems, at most 30 a day): every segment's chance is
    shown in the wheel screen.
  - Ice fishing (bait from play or gems): the catch odds for the hut level are shown before casting.
- Gems are bought with money and spent on random items, so both stores' "random items purchasable"
  questions are answered **yes** (below).

## Account deletion

- In the game: Settings → Account → **Delete account**, typed confirmation (`DELETE`, or `HAPUS`
  in Indonesian), then `POST /account/delete`, which deletes at once and signs the device out; a
  last screen confirms it and START A NEW CITY begins again with a new device id.
- Without the app: `https://play.<domain>/delete-account` explains the in-game steps and takes
  email requests. Support checks the requester owns the account (player id from Settings, store
  receipt, or the linked Apple or Google account), then deletes it on the admin player page
  (**Delete account**, audited with the request reference). Answer within 30 days.
- What goes and what stays is listed on the page and in `docs/API.md` (Account): the account, the
  city and everything it owns, sign-ins, purchases, pushes, reports and blocks, alliance chat lines;
  analytics events lose the player id. Backups age out in 14 days (`BACKUP_KEEP_DAYS`, also off-box).
- **Apple token revocation.** Apple asks apps that offer Sign in with Apple to revoke the user's
  tokens on deletion (`https://appleid.apple.com/auth/revoke`). The server does it (M8 part 2):
  `/auth/apple` and `/auth/link` take the `authorizationCode` the native button returns, exchange it
  for a refresh token (client secret signed with the Sign in with Apple key), and keep it sealed
  with AES-256-GCM (`TOKEN_ENC_KEY`). `deletePlayer` revokes it first, from the app or from the
  admin page (whose answer and audit row say whether Apple accepted). A failed exchange never blocks
  sign-in, and a failed revoke never blocks deletion. `.env`: `APPLE_TEAM_ID`,
  `APPLE_SIGNIN_KEY_ID`, `APPLE_SIGNIN_KEY`, `TOKEN_ENC_KEY` (DEPLOY §5.2). Left for the client
  (part 3): send the code from the native button.

## Sign-in

- Guests play on one device. Creating an account with email + password (any platform, the web
  included) or linking Apple or Google keeps the city across devices. The password is stored only
  as a scrypt hash; a wrong password and an unknown email get the same `bad_login` answer, and
  sign-in is rate-limited per IP (`AUTH_RATE_LIMIT_PER_MIN`). There is no reset email yet: a
  player who forgot the password writes to support with the player id.
- On iOS the game offers Google sign-in, so it must also offer Sign in with Apple (guideline 4.8),
  with the same prominence. The server already accepts both id tokens (`APPLE_CLIENT_IDS`,
  `GOOGLE_CLIENT_IDS`). It keeps only the provider's user id, never the email address, so the
  relay address of "Hide My Email" is never seen or needed.

## User-generated content

Chief names, alliance tags, names and descriptions, and alliance chat are written by players.
Apple 1.2 and Google's UGC policy ask for:

| Measure                         | How                                                                                                                                                                                        |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Filtering objectionable content | Word filter in English and Indonesian (`packages/content/src/moderation.ts`): names with listed words are refused; chat and descriptions are masked. Live ops extend it in admin → Config. |
| Reporting, with a timely answer | Report on a chief name, an alliance or a chat line (reasons: spam, abuse, hate, sexual, cheating, name, other). Reports go to admin → Reports; the pages promise review within 24 hours.   |
| Blocking abusive users          | Block hides the player's chat lines, past and future. Up to 100 blocks; Settings lists them for unblocking.                                                                                |
| Acting on reports               | Admin: delete the chat line (members' screens drop it at once), force a new name, ban (signs every device out), delete the account. Every action is audited.                               |
| Published contact               | `/support` and the listings' support URL and email.                                                                                                                                        |
| Terms accepted before posting   | The start screen says that playing accepts the Terms and the Privacy Policy, with links (M8 part 3).                                                                                       |

**Ops:** someone checks admin → Reports at least once a day during launch, oldest first, and
answers safety concerns sent to the support address the same day.

## Privacy

The facts behind both forms (they match `infra/www/legal/privacy.html`):

- No ads, no advertising id, no tracking across apps or sites, no third-party analytics or crash
  SDK, no location, contacts, photos, camera or microphone. App Tracking Transparency is not needed.
- Third parties: the server host, Apple and Google (sign-in, payments) and Firebase Cloud Messaging
  (push only). They act as service providers.
- Everything goes over TLS. Players can delete their account in the game or by email.

### App Store: App Privacy

"Data used to track you": **none**. Data linked to the user, not used for tracking:

| Category     | Data type             | What it is                                        | Purposes                     |
| ------------ | --------------------- | ------------------------------------------------- | ---------------------------- |
| Contact info | Email address         | Only if the player creates an email account       | App functionality            |
| Identifiers  | User ID               | Player id; Apple or Google user id when linked    | App functionality            |
| Identifiers  | Device ID             | The random install id the app creates; push token | App functionality            |
| Purchases    | Purchase history      | Products bought, store transaction ids, refunds   | App functionality, analytics |
| User content | Other user content    | Chief and alliance names, chat, reports           | App functionality            |
| Usage data   | Product interaction   | Gameplay analytics events                         | Analytics                    |
| Diagnostics  | Other diagnostic data | The client's `error` analytics event              | Analytics, app functionality |

Not collected: other contact info (the email address from Apple or Google is not stored), location,
health, financial info, contacts, browsing and search history, sensitive info.

Privacy manifest (`PrivacyInfo.xcprivacy`, M8 part 3): `NSPrivacyTracking` false, no tracking
domains, the collected types above, and a reason for every required-reason API the app and its
plugins use: `UserDefaults` takes `CA92.1` (Capacitor and the store plugin keep settings there).
It is in `apps/game/ios/App/App/PrivacyInfo.xcprivacy`; Capacitor, Firebase Messaging and the
plugins ship their own. Check them together in Xcode's privacy report before submitting.

### Google Play: Data safety

- Collects data: **yes**. Shares data: **no** (service providers are not sharing).
- Encrypted in transit: **yes**. Users can request deletion: **yes**, with the URL
  `https://play.<domain>/delete-account`.
- Data types, all **collected**, none optional unless noted:

| Data type                                   | What it is                              | Purposes                                           |
| ------------------------------------------- | --------------------------------------- | -------------------------------------------------- |
| Personal info → Email address (optional)    | Only for an email + password account    | App functionality, account management              |
| Personal info → User IDs                    | Player id; Apple or Google user id      | App functionality, account management              |
| Financial info → Purchase history           | Products bought, order ids, refunds     | App functionality, fraud prevention, analytics     |
| Messages → Other in-app messages            | Alliance chat                           | App functionality                                  |
| App activity → App interactions             | Gameplay analytics events               | Analytics                                          |
| App activity → Other user-generated content | Chief and alliance names, reports       | App functionality                                  |
| App info and performance → Diagnostics      | The client's `error` analytics event    | Analytics                                          |
| Device or other IDs                         | Install id, push token (optional: push) | App functionality, developer communications (push) |

## Age rating

Facts to answer from:

- **Violence:** fantasy combat between troops, beasts and raiders, drawn small on a map and in a
  battle scene, no blood or gore. Answer "infrequent / mild fantasy violence".
- **Gambling:** no real-money gambling, no casino games, no cash or transferable prizes. The Lucky
  Wheel is a prize wheel for in-game items, spun free once a day or for gems. Answer
  **simulated gambling: infrequent / mild**: a reviewer reads a prize wheel as gambling, and
  declaring it avoids a rejection or a later re-rating.
- **Purchases:** in-app purchases **including random items** (gems buy recruits and wheel spins).
- **Users interact:** yes, alliance chat (filtered, with report and block). No voice, no images, no
  sharing of location, no unrestricted web access.
- No sexual content, nudity, drugs, alcohol, tobacco, horror, crude humour or profanity (filtered).

Expected outcome: about 12+ on the App Store, Teen (ESRB) and PEGI 12 through IARC on Google Play,
with the "In-Game Purchases (Includes Random Items)" and "Users Interact" notices. Accept the
outcome each console computes; do not re-answer to lower it.

Google Play target audience: **13 and over** (13–15, 16–17, 18+). Choosing under-13 groups brings
in the Families policy (no chat with strangers, certified SDKs only), which the game does not meet.

## Indonesia

- **PSE registration.** Private electronic system operators (PSE Lingkup Privat) that serve users in
  Indonesia must register with Komdigi (formerly Kominfo) before offering the service: a local
  company through OSS (`oss.go.id`), a foreign one through the PSE portal. Unregistered services can be
  blocked (games and storefronts were blocked in 2022 until they registered). **Register before
  the Indonesian launch**; the soft-launch plan keeps Indonesia for phase B because of it.
- **Game classification.** Indonesia's game rating system (IGRS) asks publishers to classify games
  offered in Indonesia. Check the current rule with local counsel and register the classification
  together with the PSE.
- **Personal data.** The Personal Data Protection Law (UU No. 27/2022) applies; the privacy policy
  names it, offers access, correction and deletion, and gives a contact.
- **Tax.** Apple and Google collect and pay Indonesian VAT on in-app purchases.
- **Pricing.** Enter every product in US dollars (the shop's reference prices, cheapest $3.99)
  and let both stores derive local prices, Indonesia included; round the Indonesian and Philippine
  prices to local price points by hand:

| Product                                        | Store ids                                         | USD   |
| ---------------------------------------------- | ------------------------------------------------- | ----- |
| Welcome Pack                                   | `thawline.starter`                                | 3.99  |
| Handful of Gems (680; the id keeps "500")      | `thawline.gems500`                                | 3.99  |
| Coal Crate, Emergency Coal Crate (offer)       | `thawline.coal`, `thawline.offer_coal`            | 3.99  |
| Speed Bundle, Blizzard Survival Pack (offer)   | `thawline.speed`, `thawline.offer_storm`          | 3.99  |
| Hero Growth Pack (shop and offer)              | `thawline.growth`, `thawline.offer_hero`          | 3.99  |
| Daily Deal (M10, consumable)                   | `thawline.daily`                                  | 3.99  |
| Pouch of Gems (1,000)                          | `thawline.gems1000`                               | 4.99  |
| Second Builder (shop and offer)                | `thawline.builder`, `thawline.offer_builder`      | 4.99  |
| Monthly Card                                   | `thawline.monthly`                                | 4.99  |
| Gem Chest (offer)                              | `thawline.offer_gems`                             | 4.99  |
| War Chest (M10, consumable)                    | `thawline.warchest`                               | 4.99  |
| Chest of Gems (2,100)                          | `thawline.gems2100`                               | 9.99  |
| Frost Pass Premium                             | `thawline.pass`                                   | 9.99  |
| Growth Fund (M10, one-time)                    | `thawline.fund`                                   | 9.99  |
| Phoenix Bundle, Winter King Bundle (M10, once) | `thawline.bundle_phoenix`, `..._winterking`       | 9.99  |
| Storm Caller Bundle, Frost Empress Bundle      | `thawline.bundle_stormcaller`, `..._frostempress` | 9.99  |
| Sunforge Titan Bundle, Shadow Fang Bundle      | `thawline.bundle_sunforge`, `..._shadowfang`      | 9.99  |
| Big Chest of Gems (4,500)                      | `thawline.gems4500`                               | 19.99 |
| Vault of Gems (12,000)                         | `thawline.gems12000`                              | 49.99 |
| Royal Treasury (26,000)                        | `thawline.gems26000`                              | 99.99 |

The store's local price is what the player pays and what the apps show; the web shows the dollar
prices. VIP points use the reference price everywhere (1 point a US cent), so a purchase earns the
same points in every country.

## Philippines

- Data Privacy Act of 2012 (RA 10173): the privacy policy covers notice, purpose, retention and the
  rights to access, correct and delete. National Privacy Commission registration is generally for
  organizations with 250 or more employees or that process sensitive personal information of 1,000 or
  more people; the game holds no sensitive personal information. Confirm with counsel.
- No extra store requirements beyond the global ones.

## Platform levels

- **Google Play target API.** Play asks new apps and updates to target API 36 from 31 August 2026.
  The Android project (Capacitor 8, M8 part 3) has `compileSdkVersion` and `targetSdkVersion` 36
  in `android/variables.gradle`; a unit test and the Native CI job check it (`aapt2 dump badging`).
  When Play raises the level again, raise both there with the Android Gradle Plugin it needs.
- **Play Billing Library.** Use the version Play requires for new apps (the native IAP plugin
  pins it).
- **Xcode / iOS SDK.** App Store uploads must be built with the Xcode and SDK Apple currently
  requires (check App Store Connect's upload notice).
- **Android 13+ notifications.** The push permission is a runtime prompt (`POST_NOTIFICATIONS`); it
  is asked at the same moment as on iOS, after the tutorial.

## Publisher details (ops)

Set `LEGAL_EMAIL`, `LEGAL_COMPANY`, `LEGAL_ADDRESS`, `LEGAL_DATA_REGION` in `.env` and publish
(DEPLOY §5.8). The same details go in both consoles:

- App Store Connect: privacy policy URL `https://play.<domain>/privacy`, support URL
  `https://play.<domain>/support`, marketing URL optional.
- Play Console: privacy policy URL, account deletion URL `https://play.<domain>/delete-account`,
  support email, the developer address (shown publicly for monetized apps).
- If the game later ships in the EU: App Store "trader" status and the DSA contact details.
