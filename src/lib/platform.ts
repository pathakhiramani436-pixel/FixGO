export type UserLevelName =
  | 'Beginner'
  | 'Skilled'
  | 'Expert'
  | 'Advanced Contributor'
  | 'Community Champion';

export function computeUserLevel(xpPoints: number): {
  level: UserLevelName;
  xp: number;
  currentMinXp: number;
  nextThreshold: number | null;
  progressPercent: number;
} {
  const xp = Math.max(0, Math.floor(xpPoints || 0));
  if (xp >= 5000) {
    return {
      level: 'Community Champion',
      xp,
      currentMinXp: 5000,
      nextThreshold: null,
      progressPercent: 100,
    };
  }
  if (xp >= 2500) {
    return {
      level: 'Advanced Contributor',
      xp,
      currentMinXp: 2500,
      nextThreshold: 5000,
      progressPercent: Math.round(((xp - 2500) / 2500) * 100),
    };
  }
  if (xp >= 1000) {
    return {
      level: 'Expert',
      xp,
      currentMinXp: 1000,
      nextThreshold: 2500,
      progressPercent: Math.round(((xp - 1000) / 1500) * 100),
    };
  }
  if (xp >= 250) {
    return {
      level: 'Skilled',
      xp,
      currentMinXp: 250,
      nextThreshold: 1000,
      progressPercent: Math.round(((xp - 250) / 750) * 100),
    };
  }
  return {
    level: 'Beginner',
    xp,
    currentMinXp: 0,
    nextThreshold: 250,
    progressPercent: Math.round((xp / 250) * 100),
  };
}

export function getTodayDateKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function getIsoWeekKey(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr.slice(0, 7);
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function computeUpdatedStreak(params: {
  lastActivityDate: string | null | undefined;
  todayDate: string;
  currentStreak: number;
  longestStreak: number;
}): {
  currentStreak: number;
  longestStreak: number;
  lastActivityDate: string;
  streakIncremented: boolean;
} {
  const { lastActivityDate, todayDate, currentStreak, longestStreak } = params;
  if (lastActivityDate === todayDate) {
    return {
      currentStreak: Math.max(1, currentStreak),
      longestStreak: Math.max(1, currentStreak, longestStreak),
      lastActivityDate: todayDate,
      streakIncremented: false,
    };
  }

  let nextStreak = 1;
  if (lastActivityDate) {
    const prev = new Date(`${lastActivityDate}T00:00:00Z`).getTime();
    const curr = new Date(`${todayDate}T00:00:00Z`).getTime();
    const diffDays = Math.round((curr - prev) / 86400000);
    if (diffDays === 1) {
      nextStreak = currentStreak + 1;
    }
  }

  return {
    currentStreak: nextStreak,
    longestStreak: Math.max(longestStreak, nextStreak),
    lastActivityDate: todayDate,
    streakIncremented: true,
  };
}

export function checkWarrantyStatus(
  expiryDate: string,
  todayDate = getTodayDateKey()
): { status: 'expired' | 'expiring_soon' | 'active'; daysRemaining: number } {
  const expMs = new Date(`${expiryDate}T00:00:00Z`).getTime();
  const todayMs = new Date(`${todayDate}T00:00:00Z`).getTime();
  if (Number.isNaN(expMs) || Number.isNaN(todayMs)) {
    return { status: 'active', daysRemaining: 365 };
  }
  const daysRemaining = Math.ceil((expMs - todayMs) / 86400000);
  if (daysRemaining < 0) return { status: 'expired', daysRemaining };
  if (daysRemaining <= 30) return { status: 'expiring_soon', daysRemaining };
  return { status: 'active', daysRemaining };
}

export interface DailyChallengeItem {
  key: string;
  title: string;
  description: string;
  category: string;
  xpReward: number;
  safetyNote: string;
}

export interface DailyQuizItem {
  key: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  xpReward: number;
}

export interface DailyTipItem {
  key: string;
  title: string;
  tip: string;
  category: string;
  xpReward: number;
}

export interface WeeklyMissionItem {
  key: string;
  title: string;
  description: string;
  targetCount: number;
  xpReward: number;
}

const DAILY_JUGAAD_CHALLENGES: DailyChallengeItem[] = [
  {
    key: 'jugaad_aerator_clean',
    title: 'Tap Aerator Descale Check',
    description: 'Unscrew one kitchen or bathroom faucet aerator tip, rinse grit from the mesh, and soak in vinegar for 15 minutes if calcified.',
    category: 'Plumbing & Pipes',
    xpReward: 40,
    safetyNote: 'Use a cloth wrap under pliers so chrome plating is not scratched.',
  },
  {
    key: 'jugaad_ac_filter_wash',
    title: 'AC Return Filter Dust Sweep',
    description: 'Switch off the AC isolator, lift the indoor unit front cover, vacuum or rinse the mesh dust filters, and let dry completely before refitting.',
    category: 'AC & Cooling',
    xpReward: 45,
    safetyNote: 'Always isolate power at the wall switch before opening the front flap. Never touch cooling fins.',
  },
  {
    key: 'jugaad_fridge_gasket',
    title: 'Refrigerator Door Seal Paper Test',
    description: 'Close a strip of paper in the refrigerator door seal and tug gently. If it slides out effortlessly, clean the rubber gasket with mild soapy water.',
    category: 'Home Appliances',
    xpReward: 35,
    safetyNote: 'Do not use harsh solvents or sharp scrapers on magnetic gaskets.',
  },
  {
    key: 'jugaad_hinge_tighten',
    title: 'Cabinet & Door Hinge Alignment',
    description: 'Inspect squeaking or sagging cupboard hinges around your kitchen and tighten loose mounting screws evenly.',
    category: 'Carpentry & Woodwork',
    xpReward: 35,
    safetyNote: 'Avoid over-torquing particleboard screws; add a wooden toothpick + glue if stripped.',
  },
  {
    key: 'jugaad_washer_trap',
    title: 'Washing Machine Coin-Trap Flush',
    description: 'Place a shallow tray under the lower front drain flap, open the pump filter slowly, clear lint/coins, and reseal tight.',
    category: 'Home Appliances',
    xpReward: 45,
    safetyNote: 'Unplug the washer and wait until drum water is cool before opening the trap.',
  },
  {
    key: 'jugaad_rcd_test',
    title: 'Distribution Board RCCB Test Button Check',
    description: 'Press the monthly "T" test button on your main RCCB/ELCB breaker to confirm earth-leakage trip protection works cleanly.',
    category: 'Electrical & Wiring',
    xpReward: 40,
    safetyNote: 'If it fails to trip or will not reset, call a verified electrician immediately — never bypass a breaker.',
  },
  {
    key: 'jugaad_router_vent',
    title: 'Router & UPS Dust Ventilation Check',
    description: 'Check airflow clearance around your Wi-Fi router and home inverter/UPS vents and dust vents with a dry brush.',
    category: 'Electronics & Tech',
    xpReward: 35,
    safetyNote: 'Never spray liquid cleaner onto powered electronics or inverter terminals.',
  },
];

const DAILY_TIPS: DailyTipItem[] = [
  {
    key: 'tip_water_valve_tag',
    title: 'Label Emergency Shutoff Valves',
    tip: 'Tag your main water stopcock, bathroom angle valves, and gas shutoff clearly so anyone at home can close them in 10 seconds during a leak.',
    category: 'Plumbing & Pipes',
    xpReward: 20,
  },
  {
    key: 'tip_surge_strip',
    title: 'Avoid Daisy-Chaining High-Load Strips',
    tip: 'Heaters, irons, kettles, and microwaves should plug directly into rated 16A wall sockets—never into multi-plug adapters or thin extension cords.',
    category: 'Electrical & Wiring',
    xpReward: 20,
  },
  {
    key: 'tip_ro_membrane',
    title: 'Track Pre-Filter Changes on Water Purifiers',
    tip: 'Replacing the external sediment candle every 4–6 months prevents premature clogging of the expensive RO membrane and booster pump.',
    category: 'Home Appliances',
    xpReward: 20,
  },
  {
    key: 'tip_coil_clearance',
    title: 'Keep 10 cm Clearance Behind Refrigerators',
    tip: 'Dusty or boxed-in condenser coils force compressor motors to overheat and run longer, raising power bills and shortening compressor life.',
    category: 'AC & Cooling',
    xpReward: 20,
  },
  {
    key: 'tip_silicone_caulk',
    title: 'Reseal Wet-Zone Sink Edges Early',
    tip: 'Cracked silicone around bathroom basins lets moisture seep into wooden vanity cabinets, causing hidden swelling and mould.',
    category: 'Painting & Masonry',
    xpReward: 20,
  },
];

const DAILY_QUIZZES: DailyQuizItem[] = [
  {
    key: 'quiz_breaker_trip',
    question: 'A 16A kitchen circuit breaker trips immediately every time you plug in one specific toaster. What is the safest first step?',
    options: [
      'Unplug the toaster and test whether the breaker stays on without it',
      'Replace the 16A breaker with a 32A breaker',
      'Tape the breaker switch in the ON position',
      'Open the toaster heating element while plugged in',
    ],
    correctIndex: 0,
    explanation: 'Isolating the suspect appliance safely confirms whether the fault is inside the appliance cord/element or the fixed wall circuit.',
    xpReward: 30,
  },
  {
    key: 'quiz_gas_smell',
    question: 'If you smell LPG/natural gas indoors, what should you NEVER do?',
    options: [
      'Open windows and doors wide for ventilation',
      'Turn off the cylinder regulator or main gas valve',
      'Flip electrical light switches or exhaust fans ON or OFF',
      'Step outside and call a qualified gas technician',
    ],
    correctIndex: 2,
    explanation: 'Flipping any light switch, fan, or doorbell can create a micro-spark inside the switch housing and ignite accumulated gas.',
    xpReward: 30,
  },
  {
    key: 'quiz_ptfe_tape',
    question: 'Which direction should PTFE (Teflon) plumber tape be wrapped around male pipe threads?',
    options: [
      'Randomly back and forth over the opening',
      'Clockwise when facing the pipe end so tightening does not unravel it',
      'Counter-clockwise against the threads',
      'Inside the rubber washer face',
    ],
    correctIndex: 1,
    explanation: 'Wrapping clockwise (looking at the end of the male thread) ensures screwing the fitting clockwise pulls the tape tighter instead of bunching it up.',
    xpReward: 30,
  },
  {
    key: 'quiz_ac_ice',
    question: 'You notice frost/ice forming on your split AC indoor coils and weak airflow. What is the safe DIY check first?',
    options: [
      'Cut the copper refrigerant line to relieve pressure',
      'Turn AC off (fan-only mode to thaw) and clean clogged air filters',
      'Scrape the aluminum fins with a screwdriver',
      'Pour hot water directly over the indoor PCB',
    ],
    correctIndex: 1,
    explanation: 'Restricted airflow from dirty filters frequently causes coil icing. If ice returns with clean filters, a verified HVAC Fixer should check refrigerant pressure.',
    xpReward: 30,
  },
  {
    key: 'quiz_washer_balance',
    question: 'A washing machine walks violently across the floor during spin cycle. What is the most common preventable cause?',
    options: [
      'Unbalanced laundry load or unlevel adjustable feet',
      'Too much cold water pressure',
      'Using liquid detergent instead of powder',
      'Wrong Wi-Fi frequency',
    ],
    correctIndex: 0,
    explanation: 'A single heavy rug or uneven floor legs throw the drum off-axis at high RPM. Level the feet and redistribute bulky items evenly.',
    xpReward: 30,
  },
];

export const WEEKLY_MISSIONS: WeeklyMissionItem[] = [
  {
    key: 'weekly_community_helper',
    title: 'Neighbourhood Helper',
    description: 'Publish a helpful solution, I Fixed It! story, or constructive reply in Community.',
    targetCount: 1,
    xpReward: 75,
  },
  {
    key: 'weekly_home_passport',
    title: 'Home Care Custodian',
    description: 'Log or complete a maintenance task / appliance record inside My Home.',
    targetCount: 1,
    xpReward: 60,
  },
  {
    key: 'weekly_academy_learner',
    title: 'Safety-First Learner',
    description: 'Pass a Jugaad Academy lesson quiz to sharpen DIY & safety judgement.',
    targetCount: 1,
    xpReward: 80,
  },
];

function dayHash(dateStr: string): number {
  let hash = 0;
  for (let i = 0; i < dateStr.length; i++) {
    hash = (hash * 31 + dateStr.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function getDailyScheduleForDate(dateStr = getTodayDateKey()) {
  const h = dayHash(dateStr);
  const challenge = DAILY_JUGAAD_CHALLENGES[h % DAILY_JUGAAD_CHALLENGES.length];
  const tip = DAILY_TIPS[(h + 2) % DAILY_TIPS.length];
  const quiz = DAILY_QUIZZES[(h + 1) % DAILY_QUIZZES.length];
  const dailyTask = {
    key: `task_${dateStr}`,
    title: '5-Minute Tool & Safety Audit',
    description: 'Inspect one extension cord or plumbing under-sink trap for heat marks, fraying, or slow drips.',
    xpReward: 25,
  };
  return {
    activityDate: dateStr,
    weekKey: getIsoWeekKey(dateStr),
    challenge,
    tip,
    quiz,
    dailyTask,
    weeklyMissions: WEEKLY_MISSIONS,
  };
}

export interface AcademyLesson {
  slug: string;
  title: string;
  category: string;
  durationMinutes: number;
  difficulty: 'Beginner' | 'Intermediate';
  summary: string;
  safeDiyScope: string[];
  callProBoundary: string[];
  steps: string[];
  quiz: {
    question: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  }[];
  xpReward: number;
}

export const ACADEMY_LESSONS: AcademyLesson[] = [
  {
    slug: 'essential-home-toolkit',
    title: 'Essential Home Toolkit & Safe Handling',
    category: 'General Handyman',
    durationMinutes: 5,
    difficulty: 'Beginner',
    summary: 'Learn the 7 core tools that solve 80% of safe household adjustments without damaging fasteners or finishes.',
    safeDiyScope: [
      'Tightening furniture, cabinet hinges, door latches, and curtain brackets',
      'Measuring clearances and checking level on wall mounts',
      'Shutting off angle valves and inspecting non-pressurized traps',
    ],
    callProBoundary: [
      'Drilling into unknown walls where concealed wiring or plumbing lines run',
      'Structural anchors for heavy geysers or overhead loft frames',
    ],
    steps: [
      'Match screwdriver tip size snugly (PH1 vs PH2) before turning to prevent cam-out stripping.',
      'Wrap masking tape or a soft rag around pliers jaws before gripping chrome plumbing nuts.',
      'Wear impact-rated safety glasses whenever drilling, hammering, or prying rusted clips.',
    ],
    quiz: [
      {
        question: 'Why should you match screwdriver bit size tightly before applying torque?',
        options: [
          'To prevent cam-out that strips the screw head',
          'To increase electrical voltage',
          'To make screws magnetic',
        ],
        correctIndex: 0,
        explanation: 'An undersized bit slips out of the cross slot under force and ruins the screw head.',
      },
      {
        question: 'What protects chrome tap fittings when turning with adjustable pliers?',
        options: [
          'Heating the pipe with a flame',
          'Wrapping a soft rag or masking tape around the jaws',
          'Oiling the handle only',
        ],
        correctIndex: 1,
        explanation: 'Soft jaw padding prevents hardened steel teeth from gouging decorative chrome plating.',
      },
    ],
    xpReward: 60,
  },
  {
    slug: 'plumbing-drip-prevention',
    title: 'Stopping Sink Drips & Clearing Trap Clogs Safely',
    category: 'Plumbing & Pipes',
    durationMinutes: 6,
    difficulty: 'Beginner',
    summary: 'Distinguish simple aerator/P-trap cleanouts from hidden wall-pipe leaks and chemical drain hazards.',
    safeDiyScope: [
      'Cleaning faucet aerators and showerheads with diluted vinegar',
      'Emptying under-sink P-trap cleanouts with a bucket underneath',
      'Replacing accessible rubber washers after closing the angle valve',
    ],
    callProBoundary: [
      'Damp patches inside walls, main riser leaks, or hot-water geyser relief valve failures',
      'Mixing chemical drain cleaners (never mix acid and bleach cleaners!)',
    ],
    steps: [
      'Locate and turn the local angle valve clockwise until finger-tight before opening any tap or trap.',
      'Place a shallow bowl and towel under the P-trap before unscrewing slip-joint nuts by hand.',
      'Check O-rings for cracks and reassemble hand-tight plus a gentle quarter turn.',
    ],
    quiz: [
      {
        question: 'What is the very first step before disassembling a dripping tap cartridge?',
        options: [
          'Close the supply angle valve and relieve residual water pressure',
          'Pour boiling water down the drain',
          'Pull the main electrical meter fuse',
        ],
        correctIndex: 0,
        explanation: 'Closing the supply valve prevents pressurized water from flooding your kitchen or bathroom.',
      },
      {
        question: 'Why should chemical drain cleaners NEVER be mixed together?',
        options: [
          'They stain stainless steel white',
          'Mixing acid and alkali/bleach cleaners can release toxic chlorine gas or boil violently',
          'They freeze pipes in summer',
        ],
        correctIndex: 1,
        explanation: 'Incompatible drain chemicals react exothermically and release hazardous fumes.',
      },
    ],
    xpReward: 70,
  },
  {
    slug: 'electrical-safety-basics',
    title: 'Electrical Safety: Breakers, Earth Leakage & Overloads',
    category: 'Electrical & Wiring',
    durationMinutes: 6,
    difficulty: 'Beginner',
    summary: 'Know how MCBs and RCCBs protect your home, spot scorched outlets early, and avoid dangerous DIY wiring.',
    safeDiyScope: [
      'Testing the RCCB test button monthly and resetting a tripped breaker once',
      'Unplugging overloaded power strips and replacing external plug-in surge protectors',
      'Inspecting appliance power cords visually for fraying or melted prongs',
    ],
    callProBoundary: [
      'Opening wall switchboards, distribution panels, inverter battery banks, or ceiling fan capacitors',
      'Any warm wall outlet, crackling sound, burning smell, or repeated breaker trip',
    ],
    steps: [
      'Never handle switches, breakers, or cords with wet hands or while standing barefoot on a wet floor.',
      'If a breaker trips repeatedly after unplugging appliances, leave it OFF and book a verified electrician.',
      'Keep high-wattage heating appliances on dedicated 16A wall sockets without adapter cubes.',
    ],
    quiz: [
      {
        question: 'When a wall outlet feels warm or smells slightly burnt, what should you do?',
        options: [
          'Unplug connected devices safely, switch off that circuit breaker, and hire a licensed electrician',
          'Spray contact cleaner inside the live holes',
          'Plug in a smaller charger instead',
        ],
        correctIndex: 0,
        explanation: 'Heat indicates high resistance from loose internal terminals or arcing—it requires professional repair.',
      },
      {
        question: 'What does an RCCB/ELCB primarily protect against?',
        options: [
          'Low Wi-Fi bandwidth',
          'Earth leakage / electric shock hazards',
          'Pipe water hammer',
        ],
        correctIndex: 1,
        explanation: 'Residual Current Circuit Breakers trip within milliseconds when current leaks to earth.',
      },
    ],
    xpReward: 75,
  },
  {
    slug: 'appliance-longevity-care',
    title: 'Extending Appliance Lifespan (Washer, Fridge & Purifier)',
    category: 'Home Appliances',
    durationMinutes: 5,
    difficulty: 'Beginner',
    summary: 'Simple monthly routines that double compressor, pump, and heating-element longevity.',
    safeDiyScope: [
      'Running monthly tub-clean cycles and clearing washing machine coin traps',
      'Vacuuming refrigerator rear/bottom condenser vents every quarter',
      'Tracking sediment pre-filter intervals in My Home Passport',
    ],
    callProBoundary: [
      'Sealed refrigerator compressor lines, inverter PCB boards, or gas water heaters',
      'Replacing high-voltage microwave magnetrons or high-voltage capacitors (fatal shock risk even unplugged!)',
    ],
    steps: [
      'Leave front-load washing machine doors ajar 30 minutes after washes to prevent gasket mould.',
      'Use an appropriate voltage stabilizer where brownouts are common.',
      'Log service dates and warranties in FixGo My Home so parts don’t run past coverage.',
    ],
    quiz: [
      {
        question: 'Why must homeowners NEVER open a microwave cabinet to inspect internal parts?',
        options: [
          'It voids the colour finish',
          'High-voltage capacitors inside microwaves can hold a lethal charge even when unplugged',
          'The door hinges fall off',
        ],
        correctIndex: 1,
        explanation: 'Microwave high-voltage capacitors store thousands of volts and must only be discharged by trained technicians.',
      },
      {
        question: 'What prevents mould build-up on a front-load washer rubber boot?',
        options: [
          'Leaving the door slightly ajar to air-dry after cycles and wiping moisture from the fold',
          'Using triple detergent',
          'Closing the door tightly while wet',
        ],
        correctIndex: 0,
        explanation: 'Air circulation dries trapped moisture inside the bellow fold.',
      },
    ],
    xpReward: 65,
  },
];

export function gradeAcademyQuiz(
  lessonSlug: string,
  answers: number[]
): {
  found: boolean;
  score: number;
  total: number;
  passed: boolean;
  xpReward: number;
  results: { correct: boolean; correctIndex: number; explanation: string }[];
} {
  const lesson = ACADEMY_LESSONS.find((l) => l.slug === lessonSlug);
  if (!lesson) {
    return { found: false, score: 0, total: 0, passed: false, xpReward: 0, results: [] };
  }
  const results = lesson.quiz.map((q, idx) => ({
    correct: answers[idx] === q.correctIndex,
    correctIndex: q.correctIndex,
    explanation: q.explanation,
  }));
  const score = results.filter((r) => r.correct).length;
  const total = lesson.quiz.length;
  const passed = total > 0 && score === total;
  return {
    found: true,
    score,
    total,
    passed,
    xpReward: passed ? lesson.xpReward : 0,
    results,
  };
}

export type ActivityEventType =
  | 'fixer_joined'
  | 'fixer_verified'
  | 'listing_created'
  | 'community_post_shared';

export interface PublicActivityEvent {
  id: string;
  type: ActivityEventType;
  title: string;
  subtitle: string;
  actorName: string;
  location: string | null;
  categoryName: string | null;
  targetTab: 'marketplace' | 'community';
  createdAt: string;
}

export function buildPublicActivityFeed(
  events: PublicActivityEvent[],
  limit = 12
): PublicActivityEvent[] {
  const seen = new Set<string>();
  const valid = events.filter((ev) => {
    if (!ev.id || seen.has(ev.id)) return false;
    if (!ev.title?.trim() || !ev.actorName?.trim()) return false;
    const ms = Date.parse(ev.createdAt);
    if (Number.isNaN(ms)) return false;
    seen.add(ev.id);
    return true;
  });

  valid.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return valid.slice(0, Math.max(1, limit));
}

