# Dynamic Form Engine

Every data-collection form is built by admins without code: the **Master Profile** and every **role registration form**. The engine is shared code (`packages/shared/src/form-engine`). The browser uses it for instant feedback; the services use it as the authority.

## Structure

```
Form (kind: master_profile | role_registration | custom)
 └─ Version (draft | published | archived)   ← one draft + one published at a time
     └─ Step            (wizard page: key, title, description, enabled, position)
         └─ Section     (group: title, description, enabled, conditions)
             └─ Field   (key, type, label, description, placeholder, required, default,
                         validation, options, media constraints, conditions,
                         visibility, width, config, enabled)
```

- **Field `key`** is the stable identifier stored in answers (`data[key]`). It is unique per version, lower_snake_case, at most 60 characters. It is generated from the label when omitted.
- **`visibility`** decides who can see an answer:

  | Visibility | Who sees it |
  |---|---|
  | `public` | Casting professionals see it |
  | `private` | Only the owner and admins |
  | `restricted` | Only the owner and admins; used for sensitive data such as ID and never shown in casting views |

- **`width`:** `full`, `half` or `third` (layout hint).

## Field types (35)

| Group | Types |
|---|---|
| Text | `short_text`, `long_text`, `rich_text` (WYSIWYG editor; stored as a safe markdown subset, see below) |
| Number | `number` (integer), `decimal`, `currency`, `height` (cm, 50–250) |
| Selection | `dropdown`, `radio` (single choice), `checkbox`, `multi_select` (multiple), `yes_no`, `talent_category` (value is a list of category slugs; the options and single/multiple rule come from Admin → Talent categories, not from the field) |
| Date/time | `date`, `time` (HH:MM), `datetime`, `date_range` |
| Contact | `email`, `phone`, `address` (line1, city, province, postalCode, country) |
| Media | `image`, `images`, `video`, `videos`, `pdf`, `pdfs`, `document`, `documents`, `media` (mixed) |
| Other | `url` (http/https), `rating` (1..`config.max`, default 5), `signature` (typed name or drawn PNG), `consent` (`{accepted: true}`), `location` (city, province, country) |
| Layout | `heading`, `note` (display only, no value) |

**Validation options** (`field.validation`):

| Applies to | Options |
|---|---|
| Text | `minLength`, `maxLength`, `pattern`, `patternMessage` |
| Numbers | `min`, `max`, `step` |
| Multi-choice | `minSelections`, `maxSelections` |
| Dates | `minDate`, `maxDate`, `minAge`, `maxAge` (age computed from the date) |

**Media constraints** (`field.media`): `accept` (extensions), `maxSizeMb`, `minFiles`, `maxFiles`. The defaults are:

| Media | Allowed | Max size |
|---|---|---|
| Images | jpg, jpeg, png, webp, heic | 25 MB |
| Video | mp4, mov, m4v, webm | 1 GB |
| PDF | pdf | 50 MB |
| Documents | pdf, doc, docx, txt, rtf, odt | 50 MB |

Multi-file fields allow up to 10 files by default. Media answers are **arrays of asset IDs**. On the server they are checked against media-service metadata: the owner must be the submitter; the category, extension and size must fit; and the status must not be failed, rejected, deleted or pending.

New types can be added in code with `registerFieldType()`. Each type defines `validate`, and optionally `isEmpty`, `hasOptions`, `display` and `media`.

## Conditional logic

Sections and fields can carry a condition group:

```json
{ "logic": "all" | "any", "rules": [ { "field": "has_stunt_experience", "op": "is_true" } ] }
```

- **Operators:**

  | Kind | Operators |
  |---|---|
  | Comparison | `equals`, `not_equals`, `in`, `not_in`, `contains`, `not_contains` (for multi-value answers) |
  | Numeric | `gt`, `gte`, `lt`, `lte` |
  | Empty / boolean | `is_empty`, `is_not_empty`, `is_true`, `is_false` |

  String comparison ignores case.
- **Context variables:** `$role` is the slug of the role being registered for, so one shared form can adapt per role.
- **Hidden means empty:** a field that is hidden is treated as empty, and its value is dropped on save. `visibleFields()` iterates until the visible set stabilises, so chains of dependent conditions resolve correctly.
- **Steps** have no conditions of their own. A step appears only when it contains at least one visible field (`visibleStepKeys()`).
- **Limits:** at most 20 rules per group.

## Validation and completion

- `validateSubmission(form, data, { mode, stepKey?, media?, context? })`:
  - `partial` mode (drafts) validates the values provided. Invalid input is kept so nothing the user typed is lost, and errors are returned per field.
  - `full` mode (submit) also enforces `required` on visible fields.
  - It returns `{ valid, errors, clean, mediaIds }`, where `clean` contains only known, visible, value-bearing fields.
- `completion(form, data, ctx)` is the percentage of visible required fields that have a value. It drives the progress rail and the Master Profile gate.
- `projectForViewer(form, data, 'owner' | 'admin' | 'casting')` removes non-public answers for casting viewers.

## Versioning and publishing

```mermaid
stateDiagram-v2
  [*] --> draft: create form / "Edit" a published form (copies it)
  draft --> published: Publish (lint passes) — snapshot frozen
  published --> archived: a newer version is published / unpublish
  archived --> draft: Restore (copied into a new draft)
  draft --> [*]: Discard draft
```

- **Users only ever see the published version.** Edits in the builder are saved to the draft straight away, but reach users only after **Publish**. While a draft is open, the builder pins a notice to the bottom of the screen: "Draft version N is not live yet… users still see version M until you publish". It has Preview and Publish buttons, and names any issues that must be fixed first.
- **Only the draft can be edited.** Any step, section or field mutation against a published or archived version returns **409**.
- **Publishing** runs `lintSnapshot()` and refuses to publish (422, with a `problems` list) when:
  - there are no enabled steps;
  - an enabled step has no enabled fields;
  - an option type has no options;
  - a type is unknown;
  - a condition refers to an unknown field, or a field depends on itself.

  After it passes, the whole tree is stored as an immutable `snapshot` JSONB and the previously published version is archived.
- **Existing answers are never broken:**
  - Registrations pin `form_version_id`.
  - A registration in `draft` status follows the latest published version.
  - Once submitted, a registration keeps the version it was completed against.
  - The Master Profile always validates against the current published master form. Its completion is recomputed on save, so new required fields lower the percentage until they are answered.
- **Restore** copies any older version into a new draft; nothing is overwritten.
- **Archiving a form** is refused while any non-archived role uses it.
- **One Master Profile form:** only one non-archived `master_profile` form may exist.

## Rich text

`rich_text` answers are stored as a small markdown subset, **never HTML**. The subset:
- `**bold**`, `*italic*`, `[text](https://…)`;
- `- ` bullets and `1. ` numbered items;
- a blank line for a new paragraph;
- `\x` for a literal character.

Tools in `packages/shared/src/form-engine/rich-text.ts`:
- `richTextToHtml` escapes everything first, then adds only those tags, and allows only `http(s)` and `mailto` links. Its output is therefore safe to insert as HTML.
- `richTextToPlain` gives the visible text. Length validation (`minLength`/`maxLength`) and `isEmpty` use it.

The web editor (`apps/web/src/forms/RichTextEditor.tsx`) is WYSIWYG: a toolbar over a contentEditable area. Pasting inserts plain text only, and `serialize()` converts the edited DOM back to the stored format.

## Admin form builder (web)

`/admin/forms` → `/admin/forms/:id` (`apps/web/src/pages/admin/FormBuilder.tsx`, `Inspector.tsx`):

- **Left:** a step list plus a palette of field types grouped as in the table above.
- **Centre:** sections and fields of the selected step. Steps, sections and fields can be added, duplicated, deleted, and enabled or disabled.
- **Reordering and moving:**
  - **drag and drop** fields within a section, into another section, or onto a step in the left rail;
  - drag sections by their header, and steps in the rail;
  - the up/down buttons remain for keyboard users.

  (Native drag doesn't work on touch screens.)
- **Right:** an **inspector** for the selected item. It saves automatically (debounced PATCH) and covers:
  - label, key, help text, placeholder, required, width, visibility, and the **section** the field belongs to (moves it to another section or step);
  - validation, options (including "Edit as list", one per line), media constraints;
  - conditions, edited visually: field + operator + value, all/any.
- **Preview** runs the real wizard against the draft.
- **Publish** takes optional release notes, and stays disabled while lint problems are listed.
- **Version history** offers "Restore as draft" and "Discard draft".
- **Defaults:** new document-type fields default to `private` visibility, and every other type to `public`.

## Where forms are used

| Form | Filled in | Validated by | Stored in |
|---|---|---|---|
| Master Profile (`kind = master_profile`) | `/studio/profile` wizard | account-service (`validateProfile`) | `ccs_account.profiles.data` |
| Role registration (`role_registration`, attached to a role via `roles.form_id`) | `/studio/registrations/:id` wizard | hiring-service (`$role` context) | `ccs_hiring.registrations.data` |

The role's public **requirements page** (`GET /hiring/roles/:slug/requirements`) lists the media fields of the role form, so talent know what to prepare before starting.

### Talent category field

`talent_category` stores `string[]` (always a list, even in single mode). The Master Profile seed includes it as the required question "Categories" in the "Your category" section of step 1. Existing installs get it once at hiring-service start-up (`ensureTalentCategoryField`): it is published as a new Master Profile version, guarded by the setting `migration.talentCategoryField` so it is not added back if an admin later removes it. If the form has an unpublished draft at that moment, it is skipped (logged) and retried on the next start. The account service checks the slugs on save and copies them to `profiles.talent_categories` for search. Because the question is required, members who joined earlier see their Master Profile below 100% until they choose a category.
