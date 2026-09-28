/**
 * Initial platform configuration. After seeding, ALL of this is editable by
 * administrators in the Form Builder and Role Builder — nothing here is
 * hard-coded into the application.
 */
export interface SeedField {
  key: string; type: string; label: string; required?: boolean; description?: string; placeholder?: string;
  options?: string[] | { value: string; label: string }[]; validation?: Record<string, unknown>;
  media?: Record<string, unknown>; conditions?: unknown; visibility?: 'public' | 'private' | 'restricted';
  width?: 'full' | 'half' | 'third'; config?: Record<string, unknown>;
}
export interface SeedSection { title: string; description?: string; conditions?: unknown; fields: SeedField[] }
export interface SeedStep { title: string; description?: string; sections: SeedSection[] }
export interface SeedForm { name: string; kind: 'master_profile' | 'role_registration'; description?: string; steps: SeedStep[] }

/**
 * Temporary design imagery (Unsplash). Seeded into the image library as
 * PLACEHOLDERS: shown in development and staging only, never in production,
 * and flagged in Admin → Imagery & rights until replaced with client-owned or
 * properly licensed photography.
 */
const IMG = (id: string) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=1800&q=80`;
export const PLACEHOLDER_RIGHTS = {
  license_type: 'Unsplash License — temporary design placeholder',
  copyright_owner: 'Individual photographer via Unsplash',
  usage_restrictions: 'Design placeholder only. Unsplash provides no model or property releases. Replace with client-owned, commissioned or properly licensed photography before launch.',
};
/** The three homepage photographs (brief: few, meaningful, cinematic). */
export const SITE_PLACEHOLDERS: { key: string; title: string; url: string; alt: string }[] = [
  { key: 'home.hero', title: 'Homepage — portrait (placeholder)', url: IMG('photo-1517462964-21fdcec3f25b'), alt: 'Portrait of a performer in natural light' },
  { key: 'home.feature', title: 'Homepage — slate on set (placeholder)', url: IMG('photo-1515634928627-2a4e0dae3ddf'), alt: 'A clapperboard marks a take on a bright film set' },
  { key: 'home.closing', title: 'Homepage — soundstage (placeholder)', url: IMG('photo-1612544409025-e1f6a56c1152'), alt: 'A film crew working on a lit soundstage' },
];
export const PHOTOS = {
  soundstage: IMG('photo-1612544409025-e1f6a56c1152'),
  nightShoot: IMG('photo-1681137063068-081072cf04b4'),
  warehouseSet: IMG('photo-1632187981988-40f3cbaeef5e'),
  stageSet: IMG('photo-1558970439-add78fc68990'),
};

const PROVINCES = ['Alberta', 'British Columbia', 'Manitoba', 'New Brunswick', 'Newfoundland and Labrador', 'Nova Scotia', 'Ontario', 'Prince Edward Island', 'Quebec', 'Saskatchewan', 'Northwest Territories', 'Nunavut', 'Yukon'];
const IMAGE_RULES = { accept: ['jpg', 'jpeg', 'png', 'webp'], maxSizeMb: 15 };
const VIDEO_RULES = { accept: ['mp4', 'mov'], maxSizeMb: 500 };
const yes = (field: string) => ({ logic: 'all', rules: [{ field, op: 'is_true' }] });
const contains = (field: string, value: string) => ({ logic: 'all', rules: [{ field, op: 'contains', value }] });

export const MASTER_FORM: SeedForm = {
  name: 'Master Casting Profile',
  kind: 'master_profile',
  description: 'Information that belongs to the person and is reused across every role registration.',
  steps: [
    {
      title: 'About You',
      description: 'The essentials casting teams look for first.',
      sections: [
        {
          title: 'Identity',
          fields: [
            { key: 'first_name', type: 'short_text', label: 'Legal first name', required: true, width: 'half', validation: { maxLength: 80 } },
            { key: 'last_name', type: 'short_text', label: 'Legal last name', required: true, width: 'half', validation: { maxLength: 80 } },
            { key: 'stage_name', type: 'short_text', label: 'Professional / stage name', description: 'Shown to casting instead of your legal name, if provided.', width: 'half' },
            { key: 'pronouns', type: 'short_text', label: 'Pronouns', placeholder: 'e.g. she/her', width: 'half' },
            { key: 'date_of_birth', type: 'date', label: 'Date of birth', required: true, width: 'half', visibility: 'private', description: 'Used to calculate your age range. Your birth date itself is never shown to casting.', validation: { minAge: 18 } },
            { key: 'gender', type: 'dropdown', label: 'Gender', required: true, width: 'half', options: [{ value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }, { value: 'non_binary', label: 'Non-binary' }, { value: 'self_describe', label: 'Prefer to self-describe' }, { value: 'undisclosed', label: 'Prefer not to say' }] },
            { key: 'gender_description', type: 'short_text', label: 'How do you describe your gender?', width: 'half', conditions: { logic: 'all', rules: [{ field: 'gender', op: 'equals', value: 'self_describe' }] } },
          ],
        },
        {
          title: 'Contact',
          description: 'Private. Contact details are never shown to casting professionals — all contact goes through Canada Casting Studio.',
          fields: [
            { key: 'phone', type: 'phone', label: 'Mobile number', required: true, width: 'half', visibility: 'private', placeholder: '+1 416 555 0100' },
            { key: 'email', type: 'email', label: 'Contact email', required: true, width: 'half', visibility: 'private' },
            { key: 'location', type: 'location', label: 'Where are you based?', required: true, description: 'City and province help us match you to productions nearby.' },
          ],
        },
        {
          title: 'Appearance',
          fields: [
            { key: 'height', type: 'height', label: 'Height (cm)', required: true, width: 'third' },
            { key: 'build', type: 'dropdown', label: 'Build', width: 'third', options: ['Slim', 'Athletic', 'Average', 'Muscular', 'Curvy', 'Large'] },
            { key: 'playing_age', type: 'short_text', label: 'Playing age range', placeholder: 'e.g. 25–35', width: 'third' },
            { key: 'eye_colour', type: 'dropdown', label: 'Eye colour', width: 'half', options: ['Brown', 'Dark brown', 'Hazel', 'Green', 'Blue', 'Grey', 'Other'] },
            { key: 'hair_colour', type: 'dropdown', label: 'Hair colour', width: 'half', options: ['Black', 'Dark brown', 'Brown', 'Blonde', 'Red', 'Grey / silver', 'White', 'Bald / shaved', 'Other'] },
          ],
        },
      ],
    },
    {
      title: 'Experience & Skills',
      description: 'Your craft, training and the skills you bring to set.',
      sections: [
        {
          title: 'Experience',
          fields: [
            { key: 'experience_level', type: 'radio', label: 'Experience level', required: true, options: [{ value: 'new', label: 'New talent' }, { value: 'emerging', label: 'Emerging (some credits)' }, { value: 'experienced', label: 'Experienced' }, { value: 'professional', label: 'Established professional' }] },
            { key: 'union_status', type: 'multi_select', label: 'Union affiliation', required: true, options: ['ACTRA', 'ACTRA Apprentice', 'UBCP/ACTRA', 'UDA', 'SAG-AFTRA', 'Equity', 'Non-union'] },
            { key: 'bio', type: 'long_text', label: 'Professional bio', required: true, description: 'Two or three short paragraphs, written in the third person works best.', validation: { minLength: 60, maxLength: 1500 } },
            { key: 'credits', type: 'long_text', label: 'Selected credits', placeholder: 'Production — Role — Year', validation: { maxLength: 3000 } },
          ],
        },
        {
          title: 'Skills & Languages',
          fields: [
            { key: 'languages', type: 'multi_select', label: 'Languages spoken fluently', required: true, options: ['English', 'French', 'Punjabi', 'Hindi', 'Urdu', 'Mandarin', 'Cantonese', 'Tagalog', 'Spanish', 'Arabic', 'Italian', 'Portuguese', 'Other'] },
            { key: 'languages_other', type: 'short_text', label: 'Other languages', conditions: contains('languages', 'Other') },
            { key: 'special_skills', type: 'checkbox', label: 'Special skills', options: ['Driving (full G licence)', 'Motorcycle licence', 'Swimming', 'Horse riding', 'Martial arts', 'Dance', 'Singing', 'Musical instrument', 'Accents & dialects', 'Team sports', 'Stage combat', 'Firearms safety training'] },
            { key: 'has_passport', type: 'yes_no', label: 'Do you hold a valid passport?', width: 'half' },
            { key: 'willing_to_travel', type: 'yes_no', label: 'Willing to travel for work?', width: 'half' },
          ],
        },
      ],
    },
    {
      title: 'Portfolio',
      description: 'Your photographs and reels are the heart of your casting profile.',
      sections: [
        {
          title: 'Photographs',
          fields: [
            { key: 'headshot', type: 'image', label: 'Primary headshot', required: true, description: 'A recent, unretouched colour headshot. Plain background, natural light.', media: { ...IMAGE_RULES, maxFiles: 1 } },
            { key: 'portfolio_photos', type: 'images', label: 'Portfolio photographs', description: 'Up to 12 images: full-length, profile and character looks.', media: { ...IMAGE_RULES, maxFiles: 12 } },
          ],
        },
        {
          title: 'Showreel',
          fields: [
            { key: 'showreel', type: 'videos', label: 'Showreel', description: 'Up to 3 clips. MP4 or MOV, 500 MB each.', media: { ...VIDEO_RULES, maxFiles: 3 } },
            { key: 'showreel_link', type: 'url', label: 'Showreel link (IMDb, Vimeo…)', placeholder: 'https://' },
          ],
        },
        {
          title: 'Résumé',
          fields: [
            { key: 'resume', type: 'pdf', label: 'Acting résumé', visibility: 'private', description: 'PDF only. Shared with casting on request.', media: { accept: ['pdf'], maxSizeMb: 10, maxFiles: 1 } },
          ],
        },
      ],
    },
    {
      title: 'Verification & Consent',
      description: 'Private and protected. Identity documents are never shown to casting professionals.',
      sections: [
        {
          title: 'Eligibility to work',
          fields: [
            { key: 'work_eligibility', type: 'radio', label: 'Eligibility to work in Canada', required: true, visibility: 'private', options: [{ value: 'citizen', label: 'Canadian citizen' }, { value: 'pr', label: 'Permanent resident' }, { value: 'permit', label: 'Valid work permit' }, { value: 'other', label: 'Other' }] },
          ],
        },
        {
          title: 'Identity verification',
          description: 'Only our verification team can view this document. Every access is logged.',
          fields: [
            { key: 'government_id', type: 'documents', label: 'Government-issued photo ID', visibility: 'restricted', description: 'Passport, driver’s licence or PR card. JPG, PNG or PDF.', media: { accept: ['jpg', 'jpeg', 'png', 'pdf'], maxSizeMb: 10, maxFiles: 2 } },
          ],
        },
        {
          title: 'Consent',
          fields: [
            { key: 'casting_visibility_consent', type: 'consent', label: 'I consent to my casting-visible profile being shown to verified casting professionals for the roles I register for.', required: true, visibility: 'private', config: { documentType: 'casting_visibility' } },
            { key: 'signature', type: 'signature', label: 'Signature', required: true, visibility: 'private', description: 'Type your full legal name to sign.' },
          ],
        },
      ],
    },
  ],
};

const availabilityStep: SeedStep = {
  title: 'Availability',
  sections: [{
    title: 'When can you work?',
    fields: [
      { key: 'availability', type: 'radio', label: 'General availability', required: true, options: ['Full-time', 'Weekdays', 'Evenings & weekends', 'Flexible'] },
      { key: 'travel_regions', type: 'multi_select', label: 'Provinces you can work in', options: PROVINCES },
    ],
  }],
};

export interface SeedRole {
  slug: string; name: string; tagline: string; description: string; cover: string; feeCents: number; validity: [number, 'day' | 'month' | 'year'];
  requiresVerification?: boolean; requirements: string[]; form: SeedForm;
}

export const ROLES: SeedRole[] = [
  {
    slug: 'principal-actor', name: 'Principal Actor', tagline: 'Leading and speaking roles for film, series and commercials.',
    description: 'For performers pursuing principal and speaking roles. Casting directors review your reels, self-tapes and credits alongside your master profile.',
    cover: IMG('photo-1622977531769-69b95e953e35'), feeCents: 30000, validity: [12, 'month'],
    requirements: ['Acting reel or self-tape', 'Training and credits', 'Availability'],
    form: {
      name: 'Principal Actor Registration', kind: 'role_registration',
      steps: [
        { title: 'Acting Background', sections: [{ title: 'Training & credits', fields: [
          { key: 'years_acting', type: 'number', label: 'Years of acting experience', required: true, width: 'half', validation: { min: 0, max: 80 } },
          { key: 'training', type: 'long_text', label: 'Training', required: true, placeholder: 'Schools, programmes, coaches', validation: { maxLength: 2000 } },
          { key: 'notable_roles', type: 'long_text', label: 'Notable roles', validation: { maxLength: 2000 } },
          { key: 'accents', type: 'multi_select', label: 'Accents you can perform', options: ['General Canadian', 'General American', 'British RP', 'Irish', 'Scottish', 'Australian', 'Québécois', 'South Asian', 'Caribbean', 'Eastern European'] },
        ] }] },
        { title: 'Reels & Self-tapes', sections: [{ title: 'Your work on camera', fields: [
          { key: 'acting_reel', type: 'videos', label: 'Acting reel', required: true, media: { ...VIDEO_RULES, maxFiles: 2 } },
          { key: 'self_tape', type: 'video', label: 'Introduction self-tape', description: 'Slate: name, height, location, then a 60-second monologue.', media: { ...VIDEO_RULES, maxFiles: 1 } },
          { key: 'character_photos', type: 'images', label: 'Additional character photos', media: { ...IMAGE_RULES, maxFiles: 6 } },
        ] }] },
        availabilityStep,
      ],
    },
  },
  {
    slug: 'dancer', name: 'Dancer', tagline: 'Featured and ensemble dance for screen and stage.',
    description: 'From ensemble numbers to featured choreography. Tell us your styles and show us how you move.',
    cover: IMG('photo-1758529224553-25c4d24de9dd'), feeCents: 20000, validity: [6, 'month'],
    requirements: ['Dance styles', 'Dance videos', 'Certifications (optional)'],
    form: {
      name: 'Dancer Registration', kind: 'role_registration',
      steps: [
        { title: 'Dance Experience', sections: [{ title: 'Background', fields: [
          { key: 'dance_years', type: 'number', label: 'Years of training', required: true, width: 'half', validation: { min: 0, max: 80 } },
          { key: 'dance_level', type: 'radio', label: 'Level', required: true, options: ['Recreational', 'Pre-professional', 'Professional', 'Choreographer'] },
          { key: 'dance_credits', type: 'long_text', label: 'Performance credits', validation: { maxLength: 2000 } },
        ] }] },
        { title: 'Dance Styles', sections: [{ title: 'Styles', fields: [
          { key: 'dance_styles', type: 'multi_select', label: 'Styles you perform', required: true, validation: { minSelections: 1 }, options: ['Ballet', 'Contemporary', 'Jazz', 'Hip-hop', 'Breaking', 'Bhangra', 'Bharatanatyam', 'Kathak', 'Bollywood', 'Ballroom', 'Latin', 'Tap', 'Other'] },
          { key: 'dance_styles_other', type: 'short_text', label: 'Please specify your other style(s)', required: true, conditions: contains('dance_styles', 'Other') },
          { key: 'partnering', type: 'yes_no', label: 'Comfortable with partnering & lifts?' },
        ] }] },
        { title: 'Dance Videos', sections: [{ title: 'Show us how you move', fields: [
          { key: 'dance_videos', type: 'videos', label: 'Dance reel / clips', required: true, media: { ...VIDEO_RULES, maxFiles: 3 } },
          { key: 'dance_photos', type: 'images', label: 'Dance photographs', media: { ...IMAGE_RULES, maxFiles: 6 } },
        ] }] },
        { title: 'Certifications', sections: [{ title: 'Certifications', fields: [
          { key: 'dance_certifications', type: 'pdfs', label: 'Certificates (RAD, Cecchetti, etc.)', visibility: 'private', media: { accept: ['pdf'], maxSizeMb: 10, maxFiles: 5 } },
        ] }] },
      ],
    },
  },
  {
    slug: 'side-character', name: 'Side Character', tagline: 'Supporting and character roles with personality.',
    description: 'The friend, the rival, the shopkeeper who steals the scene. Character performers with range and presence.',
    cover: IMG('photo-1606143412458-acc5f86de897'), feeCents: 15000, validity: [12, 'month'],
    requirements: ['Character types', 'Character photos'],
    form: {
      name: 'Side Character Registration', kind: 'role_registration',
      steps: [
        { title: 'Character Work', sections: [{ title: 'Range', fields: [
          { key: 'character_types', type: 'multi_select', label: 'Character types you play', required: true, options: ['Comedic', 'Villain', 'Friend / sidekick', 'Parent', 'Professional (doctor, lawyer…)', 'Authority figure', 'Period', 'Quirky'] },
          { key: 'character_experience', type: 'long_text', label: 'Character work experience', validation: { maxLength: 2000 } },
        ] }] },
        { title: 'Character Looks', sections: [{ title: 'Photos & tape', fields: [
          { key: 'character_looks', type: 'images', label: 'Character looks', required: true, media: { ...IMAGE_RULES, maxFiles: 8 } },
          { key: 'character_tape', type: 'video', label: 'Character self-tape', media: { ...VIDEO_RULES, maxFiles: 1 } },
        ] }] },
      ],
    },
  },
  {
    slug: 'fighter', name: 'Fighter', tagline: 'Trained martial artists and fight performers.',
    description: 'For trained fighters and martial artists who can deliver safe, camera-ready fight performance.',
    cover: IMG('photo-1552072092-7f9b8d63efcb'), feeCents: 25000, validity: [12, 'month'],
    requirements: ['Disciplines & training', 'Certifications', 'Action videos'],
    form: {
      name: 'Fighter Registration', kind: 'role_registration',
      steps: [
        { title: 'Fighting Experience', sections: [{ title: 'Disciplines', fields: [
          { key: 'disciplines', type: 'multi_select', label: 'Disciplines', required: true, options: ['Boxing', 'Muay Thai', 'Brazilian Jiu-Jitsu', 'Karate', 'Kung Fu', 'Taekwondo', 'Kickboxing', 'Wrestling', 'MMA', 'Krav Maga', 'Kalaripayattu', 'Fencing'] },
          { key: 'years_training', type: 'number', label: 'Years of training', required: true, width: 'half', validation: { min: 0, max: 60 } },
          { key: 'competition_record', type: 'long_text', label: 'Competition record', validation: { maxLength: 2000 } },
        ] }] },
        { title: 'Training', sections: [{ title: 'Screen fighting', fields: [
          { key: 'stage_combat_trained', type: 'yes_no', label: 'Trained in stage / screen combat?', required: true },
          { key: 'stage_combat_details', type: 'long_text', label: 'Tell us about your screen-combat training', conditions: yes('stage_combat_trained') },
          { key: 'rank', type: 'short_text', label: 'Belt / rank', width: 'half' },
        ] }] },
        { title: 'Certifications', sections: [{ title: 'Certificates', fields: [
          { key: 'fight_certifications', type: 'pdfs', label: 'Certificates', visibility: 'private', media: { accept: ['pdf'], maxSizeMb: 10, maxFiles: 5 } },
        ] }] },
        { title: 'Action Videos', sections: [{ title: 'On camera', fields: [
          { key: 'action_videos', type: 'videos', label: 'Action / fight reel', required: true, media: { ...VIDEO_RULES, maxFiles: 3 } },
        ] }] },
      ],
    },
  },
  {
    slug: 'background-artist', name: 'Background Artist', tagline: 'The faces that make every scene real.',
    description: 'Background performers bring every world to life. Flexible availability and wardrobe go a long way.',
    cover: IMG('photo-1781460470077-0dbf06be67b1'), feeCents: 10000, validity: [12, 'month'],
    requirements: ['Availability', 'Wardrobe', 'Full-length photo'],
    form: {
      name: 'Background Artist Registration', kind: 'role_registration',
      steps: [
        { title: 'Availability', sections: [{ title: 'Schedule', fields: [
          { key: 'available_days', type: 'checkbox', label: 'Days you are usually available', required: true, options: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] },
          { key: 'notice', type: 'radio', label: 'Notice needed', required: true, options: ['Same day', '24 hours', '48 hours or more'] },
          { key: 'own_transport', type: 'yes_no', label: 'Do you have your own transport?' },
        ] }] },
        { title: 'Wardrobe & Photos', sections: [{ title: 'Wardrobe', fields: [
          { key: 'wardrobe', type: 'multi_select', label: 'Wardrobe you own', options: ['Business', 'Smart casual', 'Formal / evening', 'Uniform (medical)', 'Uniform (security)', 'Sportswear', 'Winter wear', 'Period'] },
          { key: 'full_length_photo', type: 'image', label: 'Full-length photo', required: true, media: { ...IMAGE_RULES, maxFiles: 1 } },
          { key: 'wardrobe_photos', type: 'images', label: 'Wardrobe photos', media: { ...IMAGE_RULES, maxFiles: 6 } },
        ] }] },
      ],
    },
  },
  {
    slug: 'senior-artist', name: 'Senior Artist', tagline: 'Experience, gravitas and a lifetime of character.',
    description: 'Seasoned performers bring depth no one else can. We welcome senior artists at every stage of their career.',
    cover: IMG('photo-1728932976150-7e81ef17e734'), feeCents: 15000, validity: [12, 'month'],
    requirements: ['Career highlights', 'Recent photos'],
    form: {
      name: 'Senior Artist Registration', kind: 'role_registration',
      steps: [
        { title: 'Career', sections: [{ title: 'Your career', fields: [
          { key: 'career_years', type: 'number', label: 'Years in the industry', required: true, width: 'half', validation: { min: 0, max: 80 } },
          { key: 'career_highlights', type: 'long_text', label: 'Career highlights', required: true, validation: { maxLength: 3000 } },
        ] }] },
        { title: 'On Set', sections: [{ title: 'Comfort on set', description: 'Private — helps productions prepare. Never shown on your casting profile.', fields: [
          { key: 'requires_assistance', type: 'yes_no', label: 'Would on-set assistance be helpful?', visibility: 'private' },
          { key: 'assistance_notes', type: 'long_text', label: 'Anything productions should know', visibility: 'private', conditions: yes('requires_assistance') },
        ] }] },
        { title: 'Portfolio', sections: [{ title: 'Photos & reel', fields: [
          { key: 'recent_photos', type: 'images', label: 'Recent photographs', required: true, media: { ...IMAGE_RULES, maxFiles: 6 } },
          { key: 'senior_reel', type: 'videos', label: 'Reel', media: { ...VIDEO_RULES, maxFiles: 2 } },
        ] }] },
      ],
    },
  },
  {
    slug: 'body-double', name: 'Body Double', tagline: 'Precise physical matches for principal talent.',
    description: 'Doubles and stand-ins matched to principal performers. Accurate measurements and reference photos are essential.',
    cover: IMG('photo-1565538534766-87c0206acfef'), feeCents: 17500, validity: [12, 'month'],
    requirements: ['Measurements', 'Front, side and back reference photos'],
    form: {
      name: 'Body Double Registration', kind: 'role_registration',
      steps: [
        { title: 'Measurements', sections: [{ title: 'Measurements', description: 'Shared with casting for matching purposes only.', fields: [
          { key: 'weight_kg', type: 'number', label: 'Weight (kg)', width: 'third', validation: { min: 20, max: 250 } },
          { key: 'chest_cm', type: 'number', label: 'Chest / bust (cm)', width: 'third' },
          { key: 'waist_cm', type: 'number', label: 'Waist (cm)', width: 'third' },
          { key: 'hips_cm', type: 'number', label: 'Hips (cm)', width: 'third' },
          { key: 'shoe_size', type: 'decimal', label: 'Shoe size (CA)', width: 'third' },
          { key: 'clothing_size', type: 'dropdown', label: 'Clothing size', width: 'third', options: ['XS', 'S', 'M', 'L', 'XL', 'XXL'] },
        ] }] },
        { title: 'Distinguishing Features', sections: [{ title: 'Features', fields: [
          { key: 'has_tattoos', type: 'yes_no', label: 'Visible tattoos?', required: true },
          { key: 'tattoo_details', type: 'long_text', label: 'Describe tattoos and their placement', conditions: yes('has_tattoos') },
        ] }] },
        { title: 'Reference Photos', sections: [{ title: 'Reference set', description: 'Neutral clothing, plain background, even lighting.', fields: [
          { key: 'front_photo', type: 'image', label: 'Front', required: true, width: 'third', media: { ...IMAGE_RULES, maxFiles: 1 } },
          { key: 'side_photo', type: 'image', label: 'Side', required: true, width: 'third', media: { ...IMAGE_RULES, maxFiles: 1 } },
          { key: 'back_photo', type: 'image', label: 'Back', required: true, width: 'third', media: { ...IMAGE_RULES, maxFiles: 1 } },
          { key: 'hands_photo', type: 'image', label: 'Hands (hand doubles)', media: { ...IMAGE_RULES, maxFiles: 1 } },
        ] }] },
      ],
    },
  },
  {
    slug: 'stunt-performer', name: 'Stunt Performer', tagline: 'Precision, safety and nerve under the lights.',
    description: 'Professional stunt performers. Registrations are verified by our team before activation for safety.',
    cover: IMG('photo-1548424190-a2c9ac440def'), feeCents: 27500, validity: [12, 'month'], requiresVerification: true,
    requirements: ['Stunt credits', 'Safety certifications', 'Stunt reel', 'Team verification'],
    form: {
      name: 'Stunt Performer Registration', kind: 'role_registration',
      steps: [
        { title: 'Stunt Experience', sections: [
          { title: 'Experience', fields: [
            { key: 'has_stunt_experience', type: 'yes_no', label: 'Do you have professional stunt experience?', required: true },
          ] },
          { title: 'Stunt credits', conditions: yes('has_stunt_experience'), fields: [
            { key: 'stunt_credits', type: 'long_text', label: 'Stunt credits', required: true, validation: { maxLength: 3000 } },
            { key: 'stunt_specialties', type: 'checkbox', label: 'Specialties', options: ['High falls', 'Fire burns', 'Precision driving', 'Wire work', 'Stair falls', 'Fight choreography', 'Water work', 'Horse work', 'Motorcycle'] },
          ] },
          { title: 'Training', conditions: { logic: 'all', rules: [{ field: 'has_stunt_experience', op: 'is_false' }] }, fields: [
            { key: 'stunt_training', type: 'long_text', label: 'Describe your stunt training so far', required: true },
          ] },
        ] },
        { title: 'Safety', sections: [{ title: 'Safety & insurance', fields: [
          { key: 'first_aid', type: 'yes_no', label: 'Current first-aid certification?', required: true, width: 'half' },
          { key: 'insured', type: 'yes_no', label: 'Personal accident insurance?', width: 'half' },
          { key: 'safety_certs', type: 'pdfs', label: 'Safety certificates', visibility: 'private', media: { accept: ['pdf'], maxSizeMb: 10, maxFiles: 5 } },
        ] }] },
        { title: 'Stunt Reel', sections: [{ title: 'Reel', fields: [
          { key: 'stunt_reel', type: 'videos', label: 'Stunt reel', required: true, media: { ...VIDEO_RULES, maxFiles: 3 } },
        ] }] },
      ],
    },
  },
];

export const REQUIREMENTS = [
  { title: 'Lead — Detective Anya Roy', production: 'Northern Light (Feature Film)', productionType: 'Feature film', role: 'principal-actor', city: 'Toronto', province: 'Ontario', ageMin: 28, ageMax: 40, genders: ['female'], skills: ['Accents & dialects'], compensation: 'ACTRA scale', shootDays: [60, 95], deadlineDays: 21, cover: PHOTOS.nightShoot,
    description: 'A sharp, restless homicide detective returns to her hometown on the north shore of Lake Superior. We are looking for grounded, intelligent performers with strong screen presence.', shootDetails: '35 shoot days on location in Thunder Bay and Toronto studio.' },
  { title: 'Featured Dancers — Monsoon Wedding Sequence', production: 'Saffron Skies (Series)', productionType: 'Television series', role: 'dancer', city: 'Vancouver', province: 'British Columbia', ageMin: 20, ageMax: 35, genders: [], skills: ['Bhangra', 'Bollywood'], compensation: '$450/day', shootDays: [30, 34], deadlineDays: 12, cover: PHOTOS.stageSet,
    description: 'Eight featured dancers for a large-scale wedding number. Bollywood and Bhangra technique essential; contemporary a plus.', shootDetails: '3 rehearsal days, 2 shoot days. Choreographer-led.' },
  { title: 'Fight Performers — Rooftop Sequence', production: 'Iron Harbour (Feature Film)', productionType: 'Feature film', role: 'fighter', city: 'Montréal', province: 'Quebec', ageMin: 22, ageMax: 45, genders: [], skills: ['Kickboxing', 'MMA'], compensation: 'Negotiable', shootDays: [45, 52], deadlineDays: 18, cover: PHOTOS.warehouseSet,
    description: 'Trained fighters for a choreographed rooftop sequence. Screen-combat experience strongly preferred.', shootDetails: 'Night shoots. Stunt coordinator on set throughout.' },
  { title: 'Background — 1970s Market Street', production: 'The Last Ferry (Limited Series)', productionType: 'Limited series', role: 'background-artist', city: 'Halifax', province: 'Nova Scotia', ageMin: 18, ageMax: 80, genders: [], skills: [], compensation: '$220/day + wardrobe allowance', shootDays: [20, 22], deadlineDays: 9, cover: PHOTOS.soundstage,
    description: 'Period background for a bustling harbour market. Natural hair colours preferred; period haircuts provided.', shootDetails: '2 days, 12-hour calls.' },
];

export function toOptions(o?: string[] | { value: string; label: string }[]) {
  if (!o) return undefined;
  return o.map((x) => (typeof x === 'string' ? { value: x, label: x } : x));
}
