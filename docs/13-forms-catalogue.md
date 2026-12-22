# Forms catalogue — what members fill in

Generated 2026-12-21 from the seeded form definitions (`services/hiring-service/src/seed-data.ts`). Admins can change every form in Admin → Form builder, so the live site may differ.

**Order a member follows:** sign up → Master Profile (one form, must reach 100%, includes the talent categories) → visible to casting. Only while **Admin → Settings → Casting roles and registrations** is switched on (it is **off by default**) does it continue: choose a casting role → that role's registration form (with its media) → review → activation. The role forms below stay in the system but are not offered to members while it is off.

---

## 1. Sign-up

First name, last name, email, password, and the required consents (Terms of service, Privacy policy). Then an email verification code.

---

## 2. Master Profile (everyone fills this once)

Information that belongs to the person and is reused across every role registration.

**Step 1: About You** — The essentials casting teams look for first.

*Identity*

| Question | Type | Required | Notes |
|---|---|---|---|
| Legal first name | Short text | Yes |  |
| Legal last name | Short text | Yes |  |
| Professional / stage name | Short text | No | Shown to casting instead of your legal name, if provided. |
| Pronouns | Short text | No |  |
| Date of birth | Date | Yes | Used to calculate your age range. Your birth date itself is never shown to casting.. Visibility: private. Minimum age 18 |
| Gender | Dropdown | Yes | Options: Female, Male, Non-binary, Prefer to self-describe, Prefer not to say |
| How do you describe your gender? | Short text | No | Shown only when an earlier answer applies |

*Your category*

| Question | Type | Required | Notes |
|---|---|---|---|
| Categories | Talent categories | Yes | Choose the categories that describe your work. Options (Principals, Background, Kids, Stunts, Voice-Over, Special Skills, Models, Animal Wrangler, Infants) and single/multiple choice are set by the admin in Talent categories. |

*Contact*

| Question | Type | Required | Notes |
|---|---|---|---|
| Mobile number | Phone | Yes | Visibility: private |
| Contact email | Email | Yes | Visibility: private |
| Where are you based? | Location | Yes | City and province help us match you to productions nearby. |

*Appearance*

| Question | Type | Required | Notes |
|---|---|---|---|
| Height (cm) | Height | Yes |  |
| Build | Dropdown | No | Options: Slim, Athletic, Average, Muscular, Curvy, Large |
| Playing age range | Short text | No |  |
| Eye colour | Dropdown | No | Options: Brown, Dark brown, Hazel, Green, Blue, Grey, Other |
| Hair colour | Dropdown | No | Options: Black, Dark brown, Brown, Blonde, Red, Grey / silver, White, Bald / shaved, Other |

**Step 2: Experience & Skills** — Your craft, training and the skills you bring to set.

*Experience*

| Question | Type | Required | Notes |
|---|---|---|---|
| Experience level | Single choice | Yes | Options: New talent, Emerging (some credits), Experienced, Established professional |
| Union affiliation | Multiple choice | Yes | Options: ACTRA, ACTRA Apprentice, UBCP/ACTRA, UDA, SAG-AFTRA, Equity, Non-union |
| Professional bio | Long text | Yes | Two or three short paragraphs, written in the third person works best. |
| Selected credits | Long text | No |  |

*Skills & Languages*

| Question | Type | Required | Notes |
|---|---|---|---|
| Languages spoken fluently | Multiple choice | Yes | Options: English, French, Punjabi, Hindi, Urdu, Mandarin, Cantonese, Tagalog, Spanish, Arabic, Italian, Portuguese, Other |
| Other languages | Short text | No | Shown only when an earlier answer applies |
| Special skills | Tick box | No | Options: Driving (full G licence), Motorcycle licence, Swimming, Horse riding, Martial arts, Dance, Singing, Musical instrument, Accents & dialects, Team sports, Stage combat, Firearms safety training |
| Do you hold a valid passport? | yes_no | No |  |
| Willing to travel for work? | yes_no | No |  |

**Step 3: Portfolio** — Your photographs and reels are the heart of your casting profile.

*Photographs*

| Question | Type | Required | Notes |
|---|---|---|---|
| Primary headshot | Photo | Yes | A recent, unretouched colour headshot. Plain background, natural light.. Accepts jpg/jpeg/png/webp, up to 1 file(s), 15 MB each |
| Portfolio photographs | Photos | No | Up to 12 images: full-length, profile and character looks.. Accepts jpg/jpeg/png/webp, up to 12 file(s), 15 MB each |

*Showreel*

| Question | Type | Required | Notes |
|---|---|---|---|
| Showreel | Videos | No | Up to 3 clips. MP4 or MOV, 500 MB each.. Accepts mp4/mov, up to 3 file(s), 500 MB each |
| Showreel link (IMDb, Vimeo…) | Web link | No |  |

*Résumé*

| Question | Type | Required | Notes |
|---|---|---|---|
| Acting résumé | PDF | No | PDF only. Shared with casting on request.. Visibility: private. Accepts pdf, up to 1 file(s), 10 MB each |

**Step 4: Verification & Consent** — Private and protected. Identity documents are never shown to casting professionals.

*Eligibility to work*

| Question | Type | Required | Notes |
|---|---|---|---|
| Eligibility to work in Canada | Single choice | Yes | Options: Canadian citizen, Permanent resident, Valid work permit, Other. Visibility: private |

*Identity verification*

| Question | Type | Required | Notes |
|---|---|---|---|
| Government-issued photo ID | Documents | No | Passport, driver’s licence or PR card. JPG, PNG or PDF.. Visibility: restricted. Accepts jpg/jpeg/png/pdf, up to 2 file(s), 10 MB each |

*Consent*

| Question | Type | Required | Notes |
|---|---|---|---|
| I consent to my casting-visible profile being shown to verified casting professionals for the roles I register for. | Consent | Yes | Visibility: private |
| Signature | Signature | Yes | Type your full legal name to sign.. Visibility: private |


---

## 3. Casting role registration forms (one per role)

### Principal Actor

*Leading and speaking roles for film, series and commercials.*

Requirements: Acting reel or self-tape; Training and credits; Availability

**Step 1: Acting Background**

*Training & credits*

| Question | Type | Required | Notes |
|---|---|---|---|
| Years of acting experience | Number | Yes |  |
| Training | Long text | Yes |  |
| Notable roles | Long text | No |  |
| Accents you can perform | Multiple choice | No | Options: General Canadian, General American, British RP, Irish, Scottish, Australian, Québécois, South Asian, Caribbean, Eastern European |

**Step 2: Reels & Self-tapes**

*Your work on camera*

| Question | Type | Required | Notes |
|---|---|---|---|
| Acting reel | Videos | Yes | Accepts mp4/mov, up to 2 file(s), 500 MB each |
| Introduction self-tape | Video | No | Slate: name, height, location, then a 60-second monologue.. Accepts mp4/mov, up to 1 file(s), 500 MB each |
| Additional character photos | Photos | No | Accepts jpg/jpeg/png/webp, up to 6 file(s), 15 MB each |

**Step 3: Availability**

*When can you work?*

| Question | Type | Required | Notes |
|---|---|---|---|
| General availability | Single choice | Yes | Options: Full-time, Weekdays, Evenings & weekends, Flexible |
| Provinces you can work in | Multiple choice | No | Options: Alberta, British Columbia, Manitoba, New Brunswick, Newfoundland and Labrador, Nova Scotia, Ontario, Prince Edward Island, Quebec, Saskatchewan, Northwest Territories, Nunavut, Yukon |


### Dancer

*Featured and ensemble dance for screen and stage.*

Requirements: Dance styles; Dance videos; Certifications (optional)

**Step 1: Dance Experience**

*Background*

| Question | Type | Required | Notes |
|---|---|---|---|
| Years of training | Number | Yes |  |
| Level | Single choice | Yes | Options: Recreational, Pre-professional, Professional, Choreographer |
| Performance credits | Long text | No |  |

**Step 2: Dance Styles**

*Styles*

| Question | Type | Required | Notes |
|---|---|---|---|
| Styles you perform | Multiple choice | Yes | Options: Ballet, Contemporary, Jazz, Hip-hop, Breaking, Bhangra, Bharatanatyam, Kathak, Bollywood, Ballroom, Latin, Tap, Other |
| Please specify your other style(s) | Short text | Yes | Shown only when an earlier answer applies |
| Comfortable with partnering & lifts? | yes_no | No |  |

**Step 3: Dance Videos**

*Show us how you move*

| Question | Type | Required | Notes |
|---|---|---|---|
| Dance reel / clips | Videos | Yes | Accepts mp4/mov, up to 3 file(s), 500 MB each |
| Dance photographs | Photos | No | Accepts jpg/jpeg/png/webp, up to 6 file(s), 15 MB each |

**Step 4: Certifications**

*Certifications*

| Question | Type | Required | Notes |
|---|---|---|---|
| Certificates (RAD, Cecchetti, etc.) | PDFs | No | Visibility: private. Accepts pdf, up to 5 file(s), 10 MB each |


### Side Character

*Supporting and character roles with personality.*

Requirements: Character types; Character photos

**Step 1: Character Work**

*Range*

| Question | Type | Required | Notes |
|---|---|---|---|
| Character types you play | Multiple choice | Yes | Options: Comedic, Villain, Friend / sidekick, Parent, Professional (doctor, lawyer…), Authority figure, Period, Quirky |
| Character work experience | Long text | No |  |

**Step 2: Character Looks**

*Photos & tape*

| Question | Type | Required | Notes |
|---|---|---|---|
| Character looks | Photos | Yes | Accepts jpg/jpeg/png/webp, up to 8 file(s), 15 MB each |
| Character self-tape | Video | No | Accepts mp4/mov, up to 1 file(s), 500 MB each |


### Fighter

*Trained martial artists and fight performers.*

Requirements: Disciplines & training; Certifications; Action videos

**Step 1: Fighting Experience**

*Disciplines*

| Question | Type | Required | Notes |
|---|---|---|---|
| Disciplines | Multiple choice | Yes | Options: Boxing, Muay Thai, Brazilian Jiu-Jitsu, Karate, Kung Fu, Taekwondo, Kickboxing, Wrestling, MMA, Krav Maga, Kalaripayattu, Fencing |
| Years of training | Number | Yes |  |
| Competition record | Long text | No |  |

**Step 2: Training**

*Screen fighting*

| Question | Type | Required | Notes |
|---|---|---|---|
| Trained in stage / screen combat? | yes_no | Yes |  |
| Tell us about your screen-combat training | Long text | No | Shown only when an earlier answer applies |
| Belt / rank | Short text | No |  |

**Step 3: Certifications**

*Certificates*

| Question | Type | Required | Notes |
|---|---|---|---|
| Certificates | PDFs | No | Visibility: private. Accepts pdf, up to 5 file(s), 10 MB each |

**Step 4: Action Videos**

*On camera*

| Question | Type | Required | Notes |
|---|---|---|---|
| Action / fight reel | Videos | Yes | Accepts mp4/mov, up to 3 file(s), 500 MB each |


### Background Artist

*The faces that make every scene real.*

Requirements: Availability; Wardrobe; Full-length photo

**Step 1: Availability**

*Schedule*

| Question | Type | Required | Notes |
|---|---|---|---|
| Days you are usually available | Tick box | Yes | Options: Monday, Tuesday, Wednesday, Thursday, Friday, Saturday, Sunday |
| Notice needed | Single choice | Yes | Options: Same day, 24 hours, 48 hours or more |
| Do you have your own transport? | yes_no | No |  |

**Step 2: Wardrobe & Photos**

*Wardrobe*

| Question | Type | Required | Notes |
|---|---|---|---|
| Wardrobe you own | Multiple choice | No | Options: Business, Smart casual, Formal / evening, Uniform (medical), Uniform (security), Sportswear, Winter wear, Period |
| Full-length photo | Photo | Yes | Accepts jpg/jpeg/png/webp, up to 1 file(s), 15 MB each |
| Wardrobe photos | Photos | No | Accepts jpg/jpeg/png/webp, up to 6 file(s), 15 MB each |


### Senior Artist

*Experience, gravitas and a lifetime of character.*

Requirements: Career highlights; Recent photos

**Step 1: Career**

*Your career*

| Question | Type | Required | Notes |
|---|---|---|---|
| Years in the industry | Number | Yes |  |
| Career highlights | Long text | Yes |  |

**Step 2: On Set**

*Comfort on set*

| Question | Type | Required | Notes |
|---|---|---|---|
| Would on-set assistance be helpful? | yes_no | No | Visibility: private |
| Anything productions should know | Long text | No | Visibility: private. Shown only when an earlier answer applies |

**Step 3: Portfolio**

*Photos & reel*

| Question | Type | Required | Notes |
|---|---|---|---|
| Recent photographs | Photos | Yes | Accepts jpg/jpeg/png/webp, up to 6 file(s), 15 MB each |
| Reel | Videos | No | Accepts mp4/mov, up to 2 file(s), 500 MB each |


### Body Double

*Precise physical matches for principal talent.*

Requirements: Measurements; Front, side and back reference photos

**Step 1: Measurements**

*Measurements*

| Question | Type | Required | Notes |
|---|---|---|---|
| Weight (kg) | Number | No |  |
| Chest / bust (cm) | Number | No |  |
| Waist (cm) | Number | No |  |
| Hips (cm) | Number | No |  |
| Shoe size (CA) | decimal | No |  |
| Clothing size | Dropdown | No | Options: XS, S, M, L, XL, XXL |

**Step 2: Distinguishing Features**

*Features*

| Question | Type | Required | Notes |
|---|---|---|---|
| Visible tattoos? | yes_no | Yes |  |
| Describe tattoos and their placement | Long text | No | Shown only when an earlier answer applies |

**Step 3: Reference Photos**

*Reference set*

| Question | Type | Required | Notes |
|---|---|---|---|
| Front | Photo | Yes | Accepts jpg/jpeg/png/webp, up to 1 file(s), 15 MB each |
| Side | Photo | Yes | Accepts jpg/jpeg/png/webp, up to 1 file(s), 15 MB each |
| Back | Photo | Yes | Accepts jpg/jpeg/png/webp, up to 1 file(s), 15 MB each |
| Hands (hand doubles) | Photo | No | Accepts jpg/jpeg/png/webp, up to 1 file(s), 15 MB each |


### Stunt Performer

*Precision, safety and nerve under the lights.*

Requirements: Stunt credits; Safety certifications; Stunt reel; Team verification

**Step 1: Stunt Experience**

*Experience*

| Question | Type | Required | Notes |
|---|---|---|---|
| Do you have professional stunt experience? | yes_no | Yes |  |

*Stunt credits*

| Question | Type | Required | Notes |
|---|---|---|---|
| Stunt credits | Long text | Yes |  |
| Specialties | Tick box | No | Options: High falls, Fire burns, Precision driving, Wire work, Stair falls, Fight choreography, Water work, Horse work, Motorcycle |

*Training*

| Question | Type | Required | Notes |
|---|---|---|---|
| Describe your stunt training so far | Long text | Yes |  |

**Step 2: Safety**

*Safety & insurance*

| Question | Type | Required | Notes |
|---|---|---|---|
| Current first-aid certification? | yes_no | Yes |  |
| Personal accident insurance? | yes_no | No |  |
| Safety certificates | PDFs | No | Visibility: private. Accepts pdf, up to 5 file(s), 10 MB each |

**Step 3: Stunt Reel**

*Reel*

| Question | Type | Required | Notes |
|---|---|---|---|
| Stunt reel | Videos | Yes | Accepts mp4/mov, up to 3 file(s), 500 MB each |


---

## 4. Other things a member fills in

- **Member profile (Home):** roles (Actor, Crew or their own role with a description).
- **Portfolio:** upload images, videos and reels.
- **Settings & privacy:** change password, email preferences, privacy requests (export or delete data), consent withdrawal.
- **Messages:** replies to casting teams.
