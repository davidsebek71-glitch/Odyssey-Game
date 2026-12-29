const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

// Use /app/data for Railway volume, fallback to local for development
const DATA_DIR = process.env.RAILWAY_ENVIRONMENT ? '/app/data' : __dirname;
const DB_PATH = path.join(DATA_DIR, 'odyssey_game.db');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

console.log('📁 Database path:', DB_PATH);

let db = null;

async function initDatabase() {
  const SQL = await initSqlJs();
  
  // Try to load existing database
  let buffer;
  try {
    buffer = fs.readFileSync(DB_PATH);
  } catch (err) {
    // Database doesn't exist, will create new one
    buffer = null;
  }

  db = new SQL.Database(buffer);

  // Create tables if they don't exist
  db.run(`
    CREATE TABLE IF NOT EXISTS teachers (
      teacher_id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS alliances (
      alliance_id INTEGER PRIMARY KEY AUTOINCREMENT,
      alliance_name TEXT NOT NULL,
      class_period TEXT,
      total_points INTEGER DEFAULT 0,
      current_age TEXT DEFAULT 'Archaic',
      buildings_owned TEXT DEFAULT '[]',
      building_powers TEXT DEFAULT '{}',
      underdog_blessing INTEGER DEFAULT 0,
      reverse_cards INTEGER DEFAULT 0,
      rite_of_passage_complete INTEGER DEFAULT 0,
      civilization_map_complete INTEGER DEFAULT 0,
      is_disbanded INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Track age gate status per class period
  db.run(`
    CREATE TABLE IF NOT EXISTS age_gates (
      gate_id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_period TEXT NOT NULL UNIQUE,
      current_age TEXT DEFAULT 'Archaic',
      classical_unlocked INTEGER DEFAULT 0,
      classical_unlocked_at DATETIME,
      classical_unlocked_by INTEGER,
      heroic_unlocked INTEGER DEFAULT 0,
      heroic_unlocked_at DATETIME,
      heroic_unlocked_by INTEGER
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS students (
      student_id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      class_period TEXT,
      alliance_id INTEGER,
      civilization_name TEXT,
      map_image TEXT,
      map_uploaded_at DATETIME,
      wall_points TEXT,
      reverse_shield_count INTEGER DEFAULT 0,
      technologies_unlocked TEXT DEFAULT '[]',
      badges_earned TEXT DEFAULT '[]',
      secret_objective_id INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (alliance_id) REFERENCES alliances(alliance_id)
    )
  `);

  // Track building placements on student maps
  db.run(`
    CREATE TABLE IF NOT EXISTS building_placements (
      placement_id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      building_name TEXT NOT NULL,
      instance_number INTEGER DEFAULT 1,
      x_position REAL NOT NULL,
      y_position REAL NOT NULL,
      placed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (student_id) REFERENCES students(student_id)
    )
  `);

  // Track student achievement progress for power-ups
  db.run(`
    CREATE TABLE IF NOT EXISTS student_achievement_progress (
      progress_id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL UNIQUE,
      quiz_count INTEGER DEFAULT 0,
      quiz_total_earned INTEGER DEFAULT 0,
      quiz_total_possible INTEGER DEFAULT 0,
      comp_conn_count INTEGER DEFAULT 0,
      comp_conn_total_earned INTEGER DEFAULT 0,
      comp_conn_total_possible INTEGER DEFAULT 0,
      mural_count INTEGER DEFAULT 0,
      video_count INTEGER DEFAULT 0,
      coeus_unlocked INTEGER DEFAULT 0,
      coeus_unlocked_at DATETIME,
      metis_unlocked INTEGER DEFAULT 0,
      metis_unlocked_at DATETIME,
      apollo_unlocked INTEGER DEFAULT 0,
      apollo_unlocked_at DATETIME,
      delphi_unlocked INTEGER DEFAULT 0,
      delphi_unlocked_at DATETIME,
      FOREIGN KEY (student_id) REFERENCES students(student_id)
    )
  `);

  // Track individual student contributions (persists through alliance changes)
  db.run(`
    CREATE TABLE IF NOT EXISTS student_contributions (
      contribution_id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      alliance_id INTEGER,
      points_contributed INTEGER DEFAULT 0,
      buildings_contributed TEXT DEFAULT '[]',
      contribution_date DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (student_id) REFERENCES students(student_id),
      FOREIGN KEY (alliance_id) REFERENCES alliances(alliance_id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS point_transactions (
      transaction_id INTEGER PRIMARY KEY AUTOINCREMENT,
      alliance_id INTEGER NOT NULL,
      student_id INTEGER,
      amount INTEGER NOT NULL,
      category TEXT NOT NULL,
      reason TEXT,
      teacher_id INTEGER,
      fate_id INTEGER,
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (alliance_id) REFERENCES alliances(alliance_id),
      FOREIGN KEY (student_id) REFERENCES students(student_id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS buildings_ref (
      building_id INTEGER PRIMARY KEY AUTOINCREMENT,
      building_name TEXT NOT NULL UNIQUE,
      cost_points INTEGER NOT NULL,
      prerequisite_building_id INTEGER,
      god_associated TEXT,
      requires_god_assignment INTEGER DEFAULT 0,
      max_per_alliance INTEGER DEFAULT 1,
      age_available TEXT DEFAULT 'Archaic',
      battle_bonus INTEGER DEFAULT 0,
      point_bonus REAL DEFAULT 0,
      active_duration_hours INTEGER DEFAULT 0,
      cooldown_hours INTEGER DEFAULT 0,
      always_active INTEGER DEFAULT 0,
      required_for_age INTEGER DEFAULT 0,
      description TEXT,
      FOREIGN KEY (prerequisite_building_id) REFERENCES buildings_ref(building_id)
    )
  `);

  // Track building requests (for buildings requiring god assignments)
  db.run(`
    CREATE TABLE IF NOT EXISTS building_requests (
      request_id INTEGER PRIMARY KEY AUTOINCREMENT,
      alliance_id INTEGER NOT NULL,
      building_id INTEGER NOT NULL,
      requested_by_student_id INTEGER NOT NULL,
      status TEXT DEFAULT 'pending',
      requested_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      reviewed_at DATETIME,
      reviewed_by_teacher_id INTEGER,
      teacher_notes TEXT,
      FOREIGN KEY (alliance_id) REFERENCES alliances(alliance_id),
      FOREIGN KEY (building_id) REFERENCES buildings_ref(building_id),
      FOREIGN KEY (requested_by_student_id) REFERENCES students(student_id)
    )
  `);

  // Track building activations per alliance
  db.run(`
    CREATE TABLE IF NOT EXISTS building_activations (
      activation_id INTEGER PRIMARY KEY AUTOINCREMENT,
      alliance_id INTEGER NOT NULL,
      building_name TEXT NOT NULL,
      building_instance INTEGER DEFAULT 1,
      activated_at DATETIME,
      active_until DATETIME,
      cooldown_until DATETIME,
      activated_by_student_id INTEGER,
      FOREIGN KEY (alliance_id) REFERENCES alliances(alliance_id)
    )
  `);

  // Track god assignment completions per alliance
  db.run(`
    CREATE TABLE IF NOT EXISTS god_assignments (
      assignment_id INTEGER PRIMARY KEY AUTOINCREMENT,
      alliance_id INTEGER NOT NULL,
      god_name TEXT NOT NULL,
      completed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      completed_by_teacher_id INTEGER,
      FOREIGN KEY (alliance_id) REFERENCES alliances(alliance_id),
      UNIQUE(alliance_id, god_name)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS technologies_ref (
      tech_id INTEGER PRIMARY KEY AUTOINCREMENT,
      tech_name TEXT NOT NULL UNIQUE,
      bonus_type TEXT NOT NULL,
      bonus_value REAL,
      specific_assignment_type TEXT,
      cost_description TEXT,
      god_associated TEXT,
      age_available TEXT DEFAULT 'Archaic',
      description TEXT
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS fates_ref (
      fate_id INTEGER PRIMARY KEY AUTOINCREMENT,
      fate_number INTEGER NOT NULL UNIQUE,
      fate_name TEXT NOT NULL,
      fate_type TEXT NOT NULL,
      description TEXT NOT NULL,
      god_associated TEXT,
      icon_url TEXT,
      point_effect INTEGER,
      steals_from_others INTEGER DEFAULT 0,
      gives_to_others INTEGER DEFAULT 0,
      transfer_amount INTEGER,
      is_battle INTEGER DEFAULT 0,
      battle_threat_percent REAL,
      battle_win_points INTEGER,
      battle_lose_points INTEGER,
      battle_description TEXT,
      age_available TEXT DEFAULT 'Archaic'
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS fate_choices (
      choice_id INTEGER PRIMARY KEY AUTOINCREMENT,
      fate_id INTEGER NOT NULL,
      risk_level TEXT NOT NULL CHECK(risk_level IN ('conservative', 'moderate', 'aggressive')),
      description TEXT NOT NULL,
      success_chance REAL NOT NULL,
      success_points INTEGER NOT NULL,
      failure_points INTEGER NOT NULL,
      FOREIGN KEY (fate_id) REFERENCES fates_ref(fate_id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS fate_outcomes (
      outcome_id INTEGER PRIMARY KEY AUTOINCREMENT,
      alliance_id INTEGER NOT NULL,
      fate_id INTEGER NOT NULL,
      outcome_type TEXT NOT NULL,
      choice_made TEXT,
      alliance_roll INTEGER,
      threat_roll INTEGER,
      points_awarded INTEGER NOT NULL,
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (alliance_id) REFERENCES alliances(alliance_id),
      FOREIGN KEY (fate_id) REFERENCES fates_ref(fate_id)
    )
  `);

  // Alliance Invitations table
  db.run(`
    CREATE TABLE IF NOT EXISTS alliance_invitations (
      invitation_id INTEGER PRIMARY KEY AUTOINCREMENT,
      alliance_id INTEGER NOT NULL,
      inviter_student_id INTEGER NOT NULL,
      invited_student_id INTEGER NOT NULL,
      status TEXT DEFAULT 'pending',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      responded_at DATETIME,
      FOREIGN KEY (alliance_id) REFERENCES alliances(alliance_id),
      FOREIGN KEY (inviter_student_id) REFERENCES students(student_id),
      FOREIGN KEY (invited_student_id) REFERENCES students(student_id)
    )
  `);

  // Point Submissions table
  db.run(`
    CREATE TABLE IF NOT EXISTS point_submissions (
      submission_id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      alliance_id INTEGER NOT NULL,
      points_claimed INTEGER NOT NULL,
      max_points INTEGER,
      category TEXT NOT NULL,
      myth_god TEXT,
      section TEXT,
      description TEXT NOT NULL,
      status TEXT DEFAULT 'pending',
      submitted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      reviewed_at DATETIME,
      reviewed_by_teacher_id INTEGER,
      teacher_notes TEXT,
      FOREIGN KEY (student_id) REFERENCES students(student_id),
      FOREIGN KEY (alliance_id) REFERENCES alliances(alliance_id),
      FOREIGN KEY (reviewed_by_teacher_id) REFERENCES teachers(teacher_id)
    )
  `);

  // Assignments Reference table - defines all gradeable assignments
  db.run(`
    CREATE TABLE IF NOT EXISTS assignments_ref (
      assignment_id INTEGER PRIMARY KEY AUTOINCREMENT,
      section TEXT NOT NULL,
      assignment_type TEXT NOT NULL,
      myth_god TEXT NOT NULL,
      display_name TEXT NOT NULL,
      max_points INTEGER NOT NULL,
      description TEXT,
      resource_links TEXT,
      is_bonus INTEGER DEFAULT 0,
      age TEXT DEFAULT 'Archaic',
      UNIQUE(section, assignment_type, myth_god)
    )
  `);

  // Grade Records table - tracks completed assignments per student
  db.run(`
    CREATE TABLE IF NOT EXISTS grade_records (
      record_id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      assignment_id INTEGER NOT NULL,
      points_earned INTEGER NOT NULL,
      points_possible INTEGER NOT NULL,
      submission_id INTEGER,
      completed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (student_id) REFERENCES students(student_id),
      FOREIGN KEY (assignment_id) REFERENCES assignments_ref(assignment_id),
      FOREIGN KEY (submission_id) REFERENCES point_submissions(submission_id),
      UNIQUE(student_id, assignment_id)
    )
  `);

  // Fate Spins table
  db.run(`
    CREATE TABLE IF NOT EXISTS fate_spins (
      spin_id INTEGER PRIMARY KEY AUTOINCREMENT,
      alliance_id INTEGER NOT NULL,
      fate_id INTEGER NOT NULL,
      fate_name TEXT NOT NULL,
      result_type TEXT NOT NULL,
      points_change INTEGER,
      teacher_id INTEGER NOT NULL,
      spun_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (alliance_id) REFERENCES alliances(alliance_id),
      FOREIGN KEY (fate_id) REFERENCES fates_ref(fate_id),
      FOREIGN KEY (teacher_id) REFERENCES teachers(teacher_id)
    )
  `);

  // Battle Events table
  db.run(`
    CREATE TABLE IF NOT EXISTS battle_events (
      battle_id INTEGER PRIMARY KEY AUTOINCREMENT,
      alliance_id INTEGER NOT NULL,
      fate_name TEXT NOT NULL,
      alliance_power INTEGER NOT NULL,
      threat_power INTEGER NOT NULL,
      alliance_roll INTEGER NOT NULL,
      threat_roll INTEGER NOT NULL,
      victory INTEGER NOT NULL,
      points_change INTEGER NOT NULL,
      teacher_id INTEGER NOT NULL,
      battled_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (alliance_id) REFERENCES alliances(alliance_id),
      FOREIGN KEY (teacher_id) REFERENCES teachers(teacher_id)
    )
  `);

  // Side Quests Reference table - defines available side quests
  db.run(`
    CREATE TABLE IF NOT EXISTS side_quests_ref (
      quest_id INTEGER PRIMARY KEY AUTOINCREMENT,
      quest_name TEXT NOT NULL UNIQUE,
      god_associated TEXT NOT NULL,
      description TEXT,
      reward_type TEXT NOT NULL,
      reward_name TEXT NOT NULL,
      reward_description TEXT,
      form_url TEXT,
      icon TEXT
    )
  `);

  // Side Quest Completions - tracks individual student completions
  db.run(`
    CREATE TABLE IF NOT EXISTS side_quest_completions (
      completion_id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      quest_id INTEGER NOT NULL,
      alliance_id INTEGER NOT NULL,
      status TEXT DEFAULT 'pending',
      submitted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      reviewed_at DATETIME,
      reviewed_by_teacher_id INTEGER,
      teacher_notes TEXT,
      FOREIGN KEY (student_id) REFERENCES students(student_id),
      FOREIGN KEY (quest_id) REFERENCES side_quests_ref(quest_id),
      FOREIGN KEY (alliance_id) REFERENCES alliances(alliance_id),
      FOREIGN KEY (reviewed_by_teacher_id) REFERENCES teachers(teacher_id),
      UNIQUE(student_id, quest_id)
    )
  `);

  // Alliance Technologies - tracks unlocked technologies per alliance
  db.run(`
    CREATE TABLE IF NOT EXISTS alliance_technologies (
      tech_id INTEGER PRIMARY KEY AUTOINCREMENT,
      alliance_id INTEGER NOT NULL,
      tech_name TEXT NOT NULL,
      source_quest_id INTEGER,
      unlocked_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (alliance_id) REFERENCES alliances(alliance_id),
      FOREIGN KEY (source_quest_id) REFERENCES side_quests_ref(quest_id),
      UNIQUE(alliance_id, tech_name)
    )
  `);

  // ==================== BATTLE ARENA SYSTEM ====================
  
  // Battle Questions Reference - trivia questions for arena battles
  db.run(`
    CREATE TABLE IF NOT EXISTS battle_questions (
      question_id INTEGER PRIMARY KEY AUTOINCREMENT,
      god_associated TEXT NOT NULL,
      question_text TEXT NOT NULL,
      correct_answer TEXT NOT NULL,
      wrong_answer_1 TEXT NOT NULL,
      wrong_answer_2 TEXT NOT NULL,
      wrong_answer_3 TEXT NOT NULL,
      difficulty TEXT DEFAULT 'medium',
      is_active INTEGER DEFAULT 1,
      age TEXT DEFAULT 'Archaic',
      myth_name TEXT
    )
  `);
  
  // Arena Battles - tracks battle matches between students
  db.run(`
    CREATE TABLE IF NOT EXISTS arena_battles (
      battle_id INTEGER PRIMARY KEY AUTOINCREMENT,
      challenger_id INTEGER NOT NULL,
      defender_id INTEGER NOT NULL,
      challenger_alliance_id INTEGER NOT NULL,
      defender_alliance_id INTEGER NOT NULL,
      point_stakes INTEGER NOT NULL,
      status TEXT DEFAULT 'pending',
      winner_id INTEGER,
      challenger_score INTEGER DEFAULT 0,
      defender_score INTEGER DEFAULT 0,
      challenger_gods TEXT DEFAULT '[]',
      defender_gods TEXT DEFAULT '[]',
      current_round INTEGER DEFAULT 0,
      class_period TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      started_at DATETIME,
      completed_at DATETIME,
      FOREIGN KEY (challenger_id) REFERENCES students(student_id),
      FOREIGN KEY (defender_id) REFERENCES students(student_id),
      FOREIGN KEY (challenger_alliance_id) REFERENCES alliances(alliance_id),
      FOREIGN KEY (defender_alliance_id) REFERENCES alliances(alliance_id)
    )
  `);
  
  // Arena Battle Rounds - tracks each round of a battle
  db.run(`
    CREATE TABLE IF NOT EXISTS arena_battle_rounds (
      round_id INTEGER PRIMARY KEY AUTOINCREMENT,
      battle_id INTEGER NOT NULL,
      round_number INTEGER NOT NULL,
      question_id INTEGER NOT NULL,
      challenger_god_used TEXT,
      defender_god_used TEXT,
      challenger_answer TEXT,
      defender_answer TEXT,
      challenger_time_ms INTEGER,
      defender_time_ms INTEGER,
      round_winner_id INTEGER,
      god_effects TEXT DEFAULT '{}',
      started_at DATETIME,
      completed_at DATETIME,
      FOREIGN KEY (battle_id) REFERENCES arena_battles(battle_id),
      FOREIGN KEY (question_id) REFERENCES battle_questions(question_id)
    )
  `);
  
  // Arena Battle Stats - tracks student battle statistics
  db.run(`
    CREATE TABLE IF NOT EXISTS arena_battle_stats (
      stat_id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL UNIQUE,
      total_battles INTEGER DEFAULT 0,
      wins INTEGER DEFAULT 0,
      losses INTEGER DEFAULT 0,
      current_streak INTEGER DEFAULT 0,
      best_streak INTEGER DEFAULT 0,
      total_points_won INTEGER DEFAULT 0,
      total_points_lost INTEGER DEFAULT 0,
      battles_today INTEGER DEFAULT 0,
      last_battle_date DATE,
      last_opponent_id INTEGER,
      FOREIGN KEY (student_id) REFERENCES students(student_id)
    )
  `);
  
  // Arena Settings - per-period and per-student battle controls
  db.run(`
    CREATE TABLE IF NOT EXISTS arena_settings (
      setting_id INTEGER PRIMARY KEY AUTOINCREMENT,
      setting_type TEXT NOT NULL,
      setting_key TEXT NOT NULL,
      setting_value TEXT NOT NULL,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(setting_type, setting_key)
    )
  `);

  // ==================== CLASSICAL AGE TABLES ====================
  
  // Myth portal definitions (7 myths)
  db.run(`
    CREATE TABLE IF NOT EXISTS myth_portals (
      portal_id INTEGER PRIMARY KEY AUTOINCREMENT,
      myth_name TEXT NOT NULL,
      myth_number INTEGER NOT NULL,
      display_name TEXT,
      icon_placeholder TEXT,
      icon_url TEXT,
      glow_color TEXT,
      description TEXT,
      virtue_greek TEXT,
      virtue_english TEXT,
      virtue_description TEXT,
      virtue_emoji TEXT
    )
  `);

  // Teacher activation of myth portals per class period
  db.run(`
    CREATE TABLE IF NOT EXISTS myth_portal_status (
      status_id INTEGER PRIMARY KEY AUTOINCREMENT,
      portal_id INTEGER NOT NULL,
      class_period TEXT NOT NULL,
      activated INTEGER DEFAULT 0,
      activated_at DATETIME,
      activated_by INTEGER,
      FOREIGN KEY (portal_id) REFERENCES myth_portals(portal_id),
      UNIQUE(portal_id, class_period)
    )
  `);

  // In-game quiz questions per myth (80% threshold to unlock assignments)
  db.run(`
    CREATE TABLE IF NOT EXISTS myth_quiz_questions (
      question_id INTEGER PRIMARY KEY AUTOINCREMENT,
      portal_id INTEGER NOT NULL,
      question_text TEXT NOT NULL,
      option_a TEXT NOT NULL,
      option_b TEXT NOT NULL,
      option_c TEXT NOT NULL,
      option_d TEXT NOT NULL,
      correct_answer TEXT NOT NULL,
      question_type TEXT DEFAULT 'standard',
      passage_text TEXT DEFAULT NULL,
      passage_group INTEGER DEFAULT NULL,
      FOREIGN KEY (portal_id) REFERENCES myth_portals(portal_id)
    )
  `);

  // Migration: Add new quiz question columns if they don't exist
  try {
    db.exec("SELECT question_type FROM myth_quiz_questions LIMIT 0");
  } catch(e) {
    try { db.run("ALTER TABLE myth_quiz_questions ADD COLUMN question_type TEXT DEFAULT 'standard'"); } catch(e2) {}
    try { db.run("ALTER TABLE myth_quiz_questions ADD COLUMN passage_text TEXT DEFAULT NULL"); } catch(e2) {}
    try { db.run("ALTER TABLE myth_quiz_questions ADD COLUMN passage_group INTEGER DEFAULT NULL"); } catch(e2) {}
    console.log('📝 Added question_type, passage_text, passage_group columns to myth_quiz_questions');
  }

  // Student quiz attempt tracking
  db.run(`
    CREATE TABLE IF NOT EXISTS myth_quiz_attempts (
      attempt_id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      portal_id INTEGER NOT NULL,
      score INTEGER NOT NULL,
      total_questions INTEGER NOT NULL,
      percentage REAL NOT NULL,
      passed INTEGER DEFAULT 0,
      attempted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (student_id) REFERENCES students(student_id),
      FOREIGN KEY (portal_id) REFERENCES myth_portals(portal_id)
    )
  `);

  // Student myth portal assignment completion and virtue tracking
  db.run(`
    CREATE TABLE IF NOT EXISTS student_myth_completion (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      portal_id INTEGER NOT NULL,
      assignment_path TEXT,
      teacher_approved INTEGER DEFAULT 0,
      approved_at DATETIME,
      virtue_claimed INTEGER DEFAULT 0,
      virtue_claimed_at DATETIME,
      points_earned INTEGER DEFAULT 15,
      UNIQUE(student_id, portal_id)
    )
  `);

  // ==================== DAEDALUS ESCAPE GAME TABLES ====================

  db.run(`
    CREATE TABLE IF NOT EXISTS daedalus_game_results (
      result_id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      total_questions INTEGER NOT NULL DEFAULT 17,
      first_attempt_correct INTEGER NOT NULL DEFAULT 0,
      total_correct INTEGER NOT NULL DEFAULT 0,
      total_time_seconds INTEGER,
      flight_attempts INTEGER DEFAULT 0,
      completed INTEGER DEFAULT 0,
      alliance_points_awarded INTEGER DEFAULT 0,
      completed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (student_id) REFERENCES students(student_id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS daedalus_question_answers (
      answer_id INTEGER PRIMARY KEY AUTOINCREMENT,
      result_id INTEGER NOT NULL,
      student_id INTEGER NOT NULL,
      stage_number INTEGER NOT NULL,
      question_index INTEGER NOT NULL,
      question_text TEXT,
      selected_answer TEXT,
      correct_answer TEXT,
      is_correct INTEGER DEFAULT 0,
      is_first_attempt INTEGER DEFAULT 0,
      FOREIGN KEY (result_id) REFERENCES daedalus_game_results(result_id),
      FOREIGN KEY (student_id) REFERENCES students(student_id)
    )
  `);

  // Psyche Trials game results (Portal 6: Eros & Psyche)
  db.run(`
    CREATE TABLE IF NOT EXISTS psyche_game_results (
      result_id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      hearts_remaining INTEGER DEFAULT 0,
      star_rating INTEGER DEFAULT 1,
      box_choice TEXT DEFAULT 'sealed',
      precision_rating TEXT DEFAULT '',
      patience_rating TEXT DEFAULT '',
      trust_rating TEXT DEFAULT '',
      resolve_rating TEXT DEFAULT '',
      percentage INTEGER DEFAULT 0,
      passed INTEGER DEFAULT 0,
      completed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (student_id) REFERENCES students(student_id)
    )
  `);

  // ==================== HALL OF HONOR BADGE SYSTEM ====================

  // Badge definitions (37 badges across 7 rows)
  db.run(`
    CREATE TABLE IF NOT EXISTS badges_ref (
      badge_id TEXT PRIMARY KEY,
      badge_name TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      row_number INTEGER NOT NULL,
      col_number INTEGER NOT NULL,
      icon TEXT DEFAULT '🏅',
      unlock_type TEXT NOT NULL,
      unlock_value TEXT,
      age_available TEXT DEFAULT 'archaic',
      is_ring_badge INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Student badge awards
  db.run(`
    CREATE TABLE IF NOT EXISTS student_badges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      badge_id TEXT NOT NULL,
      ring_level INTEGER DEFAULT 0,
      claimed INTEGER DEFAULT 0,
      awarded_by TEXT DEFAULT 'system',
      earned_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      claimed_at DATETIME,
      FOREIGN KEY (student_id) REFERENCES students(student_id),
      FOREIGN KEY (badge_id) REFERENCES badges_ref(badge_id),
      UNIQUE(student_id, badge_id)
    )
  `);

  // Hall of Fame tier tracking
  db.run(`
    CREATE TABLE IF NOT EXISTS hall_of_fame_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      tier TEXT NOT NULL,
      badge_count INTEGER NOT NULL,
      achieved_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (student_id) REFERENCES students(student_id),
      UNIQUE(student_id, tier)
    )
  `);

  // Run migrations for existing databases
  runMigrations();
  
  // Seed initial data
  seedReferenceData();

  // Islands (Stage 1): quest sites and story pins
  ensureIslandTables();

  // Launch set (January 2027): tables added by the launch-set packages
  ensureLaunchSetTables();

  // Stage 3: Oracle Trials, Labyrinth Logic, accommodations
  ensureStage3Tables();

  // Stage 4: god powers and monster encounters
  ensureStage4Tables();
  
  // Save database to file
  saveDatabase();
  
  return db;
}

// ==================== STAGE 4: GOD POWERS + MONSTERS ====================
// god_powers:       a student's evidence card for a god; approved = power earned
// island_monsters:  a monster awake against an alliance and what it blocks
//                   (harbor | building | region). monster_key = built-in monster
//                   from content/monsters.json; pin_id = a student-made monster.
// monster_battles:  one battle (power chosen, questions, rolls, outcome)
// monster_attributes: a student-made monster's four "impossible to escape"
//                   attributes, each paired with a counter (god power or question)
// monster_encounters: a visitor's run through a student-made guardian → monster
function ensureStage4Tables() {
  try {
    db.run(`CREATE TABLE IF NOT EXISTS god_powers (
      power_id      INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id    INTEGER NOT NULL,
      god           TEXT NOT NULL,
      claim         TEXT DEFAULT '',
      evidence_text TEXT DEFAULT '',
      source_note   TEXT DEFAULT '',
      status        TEXT NOT NULL DEFAULT 'draft',
      teacher_note  TEXT,
      submitted_at  DATETIME,
      reviewed_at   DATETIME,
      updated_at    DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (student_id, god)
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS island_monsters (
      island_monster_id INTEGER PRIMARY KEY AUTOINCREMENT,
      alliance_id       INTEGER NOT NULL,
      monster_key       TEXT,
      pin_id            INTEGER,
      owner_student_id  INTEGER,
      x_pct             REAL,
      y_pct             REAL,
      blocks            TEXT NOT NULL DEFAULT 'harbor',
      block_target      TEXT,
      status            TEXT NOT NULL DEFAULT 'awake',
      awakened_by       TEXT DEFAULT 'teacher',
      rematch_ok        INTEGER DEFAULT 0,
      awakened_at       DATETIME DEFAULT CURRENT_TIMESTAMP,
      defeated_at       DATETIME
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS monster_battles (
      battle_id          INTEGER PRIMARY KEY AUTOINCREMENT,
      island_monster_id  INTEGER NOT NULL,
      alliance_id        INTEGER NOT NULL,
      started_by         INTEGER,
      status             TEXT NOT NULL DEFAULT 'choose_power',
      power_god          TEXT,
      power_student_id   INTEGER,
      matchup            TEXT,
      question_ids       TEXT DEFAULT '[]',
      answers            TEXT DEFAULT '{}',
      questions_correct  INTEGER DEFAULT 0,
      alliance_max       INTEGER,
      monster_max        INTEGER,
      alliance_roll      INTEGER,
      monster_roll       INTEGER,
      outcome            TEXT,
      points_change      INTEGER DEFAULT 0,
      created_at         DATETIME DEFAULT CURRENT_TIMESTAMP,
      finished_at        DATETIME
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS monster_attributes (
      attribute_id   INTEGER PRIMARY KEY AUTOINCREMENT,
      pin_id         INTEGER NOT NULL,
      sort_order     INTEGER DEFAULT 0,
      description    TEXT DEFAULT '',
      counter_type   TEXT DEFAULT 'question',
      counter_value  TEXT DEFAULT ''
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS monster_encounters (
      encounter_id        INTEGER PRIMARY KEY AUTOINCREMENT,
      visitor_student_id  INTEGER NOT NULL,
      visitor_alliance_id INTEGER,
      owner_student_id    INTEGER NOT NULL,
      guardian_pin_id     INTEGER,
      monster_pin_id      INTEGER NOT NULL,
      class_period        TEXT,
      stage               TEXT NOT NULL DEFAULT 'guardian',
      guardian_attempts   INTEGER DEFAULT 0,
      results             TEXT DEFAULT '{}',
      outcome             TEXT,
      points_awarded      INTEGER DEFAULT 0,
      started_at          DATETIME DEFAULT CURRENT_TIMESTAMP,
      finished_at         DATETIME
    )`);
    // Stage 5: terrain read from a student's map (64 x 48 cells), checked by the student.
    // grid = 3072 characters, one per cell, row by row: w water, f forest, m mountain, l land
    db.run(`CREATE TABLE IF NOT EXISTS island_terrain (
      student_id      INTEGER PRIMARY KEY,
      grid            TEXT NOT NULL,
      color_key       TEXT DEFAULT '{}',
      reviewed        INTEGER DEFAULT 0,
      map_uploaded_at DATETIME,
      updated_at      DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    // Stage 7: one mini game per story (pin). things / rules / start are data
    // run by public/js/minigame.js — never code.
    db.run(`CREATE TABLE IF NOT EXISTS pin_games (
      pin_id           INTEGER PRIMARY KEY,
      owner_student_id INTEGER NOT NULL,
      level            TEXT NOT NULL DEFAULT 'starter',
      template         TEXT,
      things           TEXT NOT NULL DEFAULT '[]',
      rules            TEXT NOT NULL DEFAULT '[]',
      start            TEXT NOT NULL DEFAULT '{"x":0,"y":0}',
      clue_text        TEXT DEFAULT '',
      status           TEXT NOT NULL DEFAULT 'draft',
      teacher_note     TEXT,
      playtested_by    INTEGER,
      submitted_at     DATETIME,
      reviewed_at      DATETIME,
      published_at     DATETIME,
      updated_at       DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    // Stage 8: AI helper for mini games. Off by default, per period.
    db.run(`CREATE TABLE IF NOT EXISTS ai_helper_settings (
      class_period     TEXT PRIMARY KEY,
      enabled          INTEGER NOT NULL DEFAULT 0,
      drafts_per_story INTEGER NOT NULL DEFAULT 3
    )`);
    // Every request sent to the AI (the teacher can read them all)
    db.run(`CREATE TABLE IF NOT EXISTS game_ai_drafts (
      draft_id     INTEGER PRIMARY KEY AUTOINCREMENT,
      pin_id       INTEGER NOT NULL,
      student_id   INTEGER NOT NULL,
      class_period TEXT,
      description  TEXT NOT NULL,
      outcome      TEXT NOT NULL,
      created_at   DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    // Extra data for special pins: lair dangers, the hero's reward (JSON)
    const pinCols = (db.exec("PRAGMA table_info(island_pins)")[0] || { values: [] }).values.map(c => c[1]);
    if (pinCols.length && !pinCols.includes('extra')) db.run("ALTER TABLE island_pins ADD COLUMN extra TEXT DEFAULT '{}'");
    console.log('✅ Stage 4 tables ready');
  } catch (e) {
    console.log('Migration note: stage 4 tables -', e.message);
  }
}

// ==================== STAGE 3: ORACLE TRIALS + LABYRINTH LOGIC ====================
// oracle_trials:   a reading passage (sections = JSON array of paragraphs/chunks)
// oracle_questions: ERB-style multiple choice, tagged by question_type and the
//                   passage section it is about; in_short_set marks the
//                   questions used for students with a shortened set
// oracle_attempts:  one per student per trial (answers autosave; no timer)
// logic_puzzles:    logic grid puzzles (categories, structured clues, solution)
// logic_attempts:   a student's grid (autosaved) and whether they solved it
// challenge_assignments: which trial / puzzle is open or closed in which period
// student_accommodations: per-student settings, visible only to the teacher
//                         and applied silently for that student
function ensureStage3Tables() {
  try {
    db.run(`CREATE TABLE IF NOT EXISTS oracle_trials (
      trial_id     INTEGER PRIMARY KEY AUTOINCREMENT,
      title        TEXT NOT NULL,
      source       TEXT NOT NULL DEFAULT 'cold_read',
      week         INTEGER,
      sections     TEXT NOT NULL DEFAULT '[]',
      word_count   INTEGER DEFAULT 0,
      created_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at   DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS oracle_questions (
      question_id    INTEGER PRIMARY KEY AUTOINCREMENT,
      trial_id       INTEGER NOT NULL,
      sort_order     INTEGER DEFAULT 0,
      prompt         TEXT NOT NULL,
      options        TEXT NOT NULL DEFAULT '[]',
      correct_index  INTEGER NOT NULL DEFAULT 0,
      question_type  TEXT NOT NULL DEFAULT 'main_idea',
      section_index  INTEGER,
      in_short_set   INTEGER DEFAULT 0,
      FOREIGN KEY (trial_id) REFERENCES oracle_trials(trial_id)
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS oracle_attempts (
      attempt_id      INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id      INTEGER NOT NULL,
      trial_id        INTEGER NOT NULL,
      class_period    TEXT,
      answers         TEXT NOT NULL DEFAULT '{}',
      question_ids    TEXT NOT NULL DEFAULT '[]',
      accommodations  TEXT DEFAULT '{}',
      status          TEXT NOT NULL DEFAULT 'in_progress',
      score           INTEGER,
      total           INTEGER,
      percentage      REAL,
      by_type         TEXT,
      points_awarded  INTEGER DEFAULT 0,
      started_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
      completed_at    DATETIME,
      UNIQUE (student_id, trial_id)
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS logic_puzzles (
      puzzle_id    INTEGER PRIMARY KEY AUTOINCREMENT,
      title        TEXT NOT NULL,
      age          TEXT DEFAULT 'Classical',
      intro        TEXT DEFAULT '',
      categories   TEXT NOT NULL DEFAULT '[]',
      clues        TEXT NOT NULL DEFAULT '[]',
      solution     TEXT,
      status       TEXT NOT NULL DEFAULT 'draft',
      created_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at   DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS logic_attempts (
      attempt_id    INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id    INTEGER NOT NULL,
      alliance_id   INTEGER,
      puzzle_id     INTEGER NOT NULL,
      grid          TEXT DEFAULT '{}',
      checks        INTEGER DEFAULT 0,
      solved        INTEGER DEFAULT 0,
      points_awarded INTEGER DEFAULT 0,
      started_at    DATETIME DEFAULT CURRENT_TIMESTAMP,
      completed_at  DATETIME,
      UNIQUE (student_id, puzzle_id)
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS challenge_assignments (
      kind          TEXT NOT NULL,
      item_id       INTEGER NOT NULL,
      class_period  TEXT NOT NULL,
      status        TEXT NOT NULL DEFAULT 'open',
      opened_at     DATETIME DEFAULT CURRENT_TIMESTAMP,
      closed_at     DATETIME,
      PRIMARY KEY (kind, item_id, class_period)
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS student_accommodations (
      student_id  INTEGER PRIMARY KEY,
      settings    TEXT NOT NULL DEFAULT '{}',
      updated_at  DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    console.log('✅ Stage 3 tables ready');
  } catch (e) {
    console.log('Migration note: stage 3 tables -', e.message);
  }
}

// ==================== LAUNCH SET (January 2027) ====================
// Tables added by the launch-set packages. Each package adds its own block.
// island_home_settings (P1): per period, whether students land on their island
//                            after login. No row means the default (see routes/home.js).
// crew_settings (P2):        per period, whether crews are locked. No row means
//                            unlocked (see routes/crews.js).
// student_point_ledger (P4): every point a student earns, spends or has corrected.
//                            A student's balance is the sum of their rows
//                            (see routes/points.js). amount is negative for a
//                            spend or a correction.
// island_troubles (P3):      each student's founding trouble. body is what the
//                            student last typed; approved_body is what visitors
//                            see (see routes/trouble.js).
// quiz_attempts (P5):        one row per attempt at a reading quiz. layout is the
//                            order the questions and choices were shown in.
// quiz_passes (P5):          one row when a student passes a quiz, with the points
//                            paid. Its primary key is what makes the payment once-only.
// quiz_clears (P5):          when the teacher last cleared a student's lock on a quiz.
// quiz_open (P5):            which quizzes the teacher has opened for each period.
// quiz_settings (P5):        per period, the cool-down after a first failed attempt.
//                            (All in routes/quizzes.js.)
// frame_marks (P6):          a Comprehension Connection frame the teacher has marked
//                            done for a student. One of the ways to win a god.
// pin_gods (P6):             the gods the teacher ticked as written into a piece
//                            when approving it.
// god_settings (P6):         per period, whether the weekly frame counts toward every
//                            god read that week. No row means no.
//                            (All in routes/gods.js. Who has won a god is worked out
//                            from these and quiz_passes each time; it is not stored.)
function ensureLaunchSetTables() {
  try {
    db.run(`
      CREATE TABLE IF NOT EXISTS island_home_settings (
        class_period  TEXT PRIMARY KEY,
        island_home   INTEGER NOT NULL DEFAULT 0,
        updated_at    DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);
    db.run(`
      CREATE TABLE IF NOT EXISTS crew_settings (
        class_period  TEXT PRIMARY KEY,
        locked        INTEGER NOT NULL DEFAULT 0,
        updated_at    DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);
    db.run(`
      CREATE TABLE IF NOT EXISTS island_troubles (
        student_id     INTEGER PRIMARY KEY,
        class_period   TEXT,
        body           TEXT NOT NULL DEFAULT '',
        approved_body  TEXT,
        status         TEXT NOT NULL DEFAULT 'draft',
        teacher_note   TEXT,
        submitted_at   DATETIME,
        reviewed_at    DATETIME,
        approved_at    DATETIME,
        created_at     DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at     DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (student_id) REFERENCES students(student_id)
      )
    `);
    db.run(`
      CREATE TABLE IF NOT EXISTS student_point_ledger (
        entry_id    INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id  INTEGER NOT NULL,
        amount      INTEGER NOT NULL,
        kind        TEXT NOT NULL DEFAULT 'award',
        category    TEXT NOT NULL,
        reason      TEXT,
        teacher_id  INTEGER,
        created_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (student_id) REFERENCES students(student_id)
      )
    `);
    db.run('CREATE INDEX IF NOT EXISTS idx_point_ledger_student ON student_point_ledger (student_id)');
    // ── P5: quizzes (see routes/quizzes.js). Times are ISO strings written by the server.
    db.run(`
      CREATE TABLE IF NOT EXISTS quiz_attempts (
        attempt_id   INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id   INTEGER NOT NULL,
        class_period TEXT,
        quiz_key     TEXT NOT NULL,
        status       TEXT NOT NULL DEFAULT 'open',
        layout       TEXT NOT NULL DEFAULT '[]',
        answers      TEXT,
        correct      INTEGER,
        total        INTEGER,
        passed       INTEGER NOT NULL DEFAULT 0,
        started_at   TEXT,
        finished_at  TEXT,
        FOREIGN KEY (student_id) REFERENCES students(student_id)
      )
    `);
    db.run('CREATE INDEX IF NOT EXISTS idx_quiz_attempts_student ON quiz_attempts (student_id, quiz_key)');
    db.run(`
      CREATE TABLE IF NOT EXISTS quiz_passes (
        student_id      INTEGER NOT NULL,
        quiz_key        TEXT NOT NULL,
        class_period    TEXT,
        points          INTEGER NOT NULL DEFAULT 0,
        average_percent REAL,
        attempts        INTEGER,
        passed_at       TEXT,
        PRIMARY KEY (student_id, quiz_key),
        FOREIGN KEY (student_id) REFERENCES students(student_id)
      )
    `);
    db.run(`
      CREATE TABLE IF NOT EXISTS quiz_clears (
        student_id  INTEGER NOT NULL,
        quiz_key    TEXT NOT NULL,
        cleared_at  TEXT NOT NULL,
        teacher_id  INTEGER,
        PRIMARY KEY (student_id, quiz_key)
      )
    `);
    db.run(`
      CREATE TABLE IF NOT EXISTS quiz_open (
        class_period TEXT NOT NULL,
        quiz_key     TEXT NOT NULL,
        is_open      INTEGER NOT NULL DEFAULT 0,
        updated_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (class_period, quiz_key)
      )
    `);
    db.run(`
      CREATE TABLE IF NOT EXISTS quiz_settings (
        class_period     TEXT PRIMARY KEY,
        cooldown_minutes INTEGER NOT NULL DEFAULT 15,
        updated_at       DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);
    // P5: an island quest can wait on a reading cluster (content/quizzes.json) instead of a myth portal
    const questCols = (db.exec("PRAGMA table_info(island_quests)")[0] || { values: [] }).values.map(c => c[1]);
    if (questCols.length && !questCols.includes('unlock_cluster')) db.run('ALTER TABLE island_quests ADD COLUMN unlock_cluster TEXT');
    // ── P6: gods (see routes/gods.js)
    // A quest can be a god's side quest (content/island_quests.json: "god": "<god key>")
    if (questCols.length && !questCols.includes('god')) db.run('ALTER TABLE island_quests ADD COLUMN god TEXT');
    // A quest can wait on one quiz ("unlock_quiz": a quiz key) and can list links to its sources ("links": [{ label, url }])
    if (questCols.length && !questCols.includes('unlock_quiz')) db.run('ALTER TABLE island_quests ADD COLUMN unlock_quiz TEXT');
    if (questCols.length && !questCols.includes('links')) db.run("ALTER TABLE island_quests ADD COLUMN links TEXT DEFAULT '[]'");
    // ── P8: rubric scoring (see routes/island.js)
    // A quest can be scored in parts ("rubric" in content/island_quests.json); the parts are kept here as JSON.
    // A piece keeps the scores the teacher gave it, in the same order as the parts.
    if (questCols.length && !questCols.includes('rubric')) db.run('ALTER TABLE island_quests ADD COLUMN rubric TEXT');
    // A crew task ("crew_task": true): one member makes it, and every member of that crew is paid when it is approved
    if (questCols.length && !questCols.includes('crew_task')) db.run('ALTER TABLE island_quests ADD COLUMN crew_task INTEGER DEFAULT 0');
    const p8PinCols = (db.exec("PRAGMA table_info(island_pins)")[0] || { values: [] }).values.map(c => c[1]);
    if (p8PinCols.length && !p8PinCols.includes('rubric_scores')) db.run('ALTER TABLE island_pins ADD COLUMN rubric_scores TEXT');
    // ── P9: relics (see routes/relics.js and content/relics.json)
    // Every quest piece leaves a relic: a name and one line, written by the author and approved with the piece.
    // A quest can say what its pieces need ("relic": "required" | "optional" | "none"); null = the default.
    if (p8PinCols.length && !p8PinCols.includes('relic_name')) db.run('ALTER TABLE island_pins ADD COLUMN relic_name TEXT');
    if (p8PinCols.length && !p8PinCols.includes('relic_line')) db.run('ALTER TABLE island_pins ADD COLUMN relic_line TEXT');
    if (questCols.length && !questCols.includes('relic')) db.run('ALTER TABLE island_quests ADD COLUMN relic TEXT');
    // island_relics: the relics a student holds. One row for each reader and piece; never removed by a later wrong answer.
    //   how: 'answer' = the reader answered the question correctly; 'shown' = the answer was shown first (Test Period's rule)
    db.run(`
      CREATE TABLE IF NOT EXISTS island_relics (
        relic_id           INTEGER PRIMARY KEY AUTOINCREMENT,
        holder_student_id  INTEGER NOT NULL,
        pin_id             INTEGER NOT NULL,
        owner_student_id   INTEGER NOT NULL,
        how                TEXT NOT NULL DEFAULT 'answer',
        earned_at          DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (holder_student_id, pin_id),
        FOREIGN KEY (holder_student_id) REFERENCES students(student_id),
        FOREIGN KEY (pin_id) REFERENCES island_pins(pin_id)
      )
    `);
    db.run(`CREATE INDEX IF NOT EXISTS idx_island_relics_owner ON island_relics(owner_student_id)`);
    // relic_tries: a reader's wrong answers on one piece's question (last_miss_at in milliseconds), for the wait before another try
    db.run(`
      CREATE TABLE IF NOT EXISTS relic_tries (
        student_id    INTEGER NOT NULL,
        pin_id        INTEGER NOT NULL,
        misses        INTEGER NOT NULL DEFAULT 0,
        last_miss_at  INTEGER,
        shown         INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (student_id, pin_id)
      )
    `);
    // work_credits: a score for work done on paper or in Google Classroom, brought in by the teacher (routes/credits.js).
    //   kind: 'frame' (a Comprehension Connection), 'side_quest', 'membean', 'citizenship'. One row per student and item.
    db.run(`
      CREATE TABLE IF NOT EXISTS work_credits (
        credit_id   INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id  INTEGER NOT NULL,
        kind        TEXT NOT NULL,
        item_key    TEXT NOT NULL,
        label       TEXT,
        score       REAL,
        out_of      REAL,
        points      INTEGER NOT NULL DEFAULT 0,
        teacher_id  INTEGER,
        created_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (student_id, kind, item_key),
        FOREIGN KEY (student_id) REFERENCES students(student_id)
      )
    `);
    // island_steps: a student's own step of their island, one per week (routes/steps.js).
    //   data = the working draft as JSON; live = the last version whose author opened their own lock (what the teacher approves)
    //   status: 'draft', 'submitted', 'approved', 'returned'. Editing never changes the status.
    db.run(`
      CREATE TABLE IF NOT EXISTS island_steps (
        step_id       INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id    INTEGER NOT NULL,
        week          INTEGER NOT NULL,
        status        TEXT NOT NULL DEFAULT 'draft',
        data          TEXT,
        live          TEXT,
        tested_at     DATETIME,
        submitted_at  DATETIME,
        reviewed_at   DATETIME,
        reviewed_by   INTEGER,
        review_note   TEXT,
        created_at    DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at    DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (student_id, week),
        FOREIGN KEY (student_id) REFERENCES students(student_id)
      )
    `);
    db.run(`CREATE INDEX IF NOT EXISTS idx_island_steps_status ON island_steps(status)`);
    // A crewmate's play-test of a step (the mini game kind): who played it and which fixed answer they gave
    const stepCols = (db.exec("PRAGMA table_info(island_steps)")[0] || { values: [] }).values.map(c => c[1]);
    if (stepCols.length && !stepCols.includes('playtested_by')) db.run('ALTER TABLE island_steps ADD COLUMN playtested_by INTEGER');
    if (stepCols.length && !stepCols.includes('playtest_result')) db.run('ALTER TABLE island_steps ADD COLUMN playtest_result TEXT');
    // island_places: the five places of a student's island, one row per student and place (routes/places.js).
    //   data = the working draft as JSON; played = which actions the author has played, and for which wording;
    //   live = the last complete version the author played through (the place is built);
    //   approved = the version the teacher approved, which is what classmates are given.
    //   status: 'draft', 'submitted', 'approved', 'returned'. A change to an approved place waits in `live` until it is sent and approved.
    db.run(`
      CREATE TABLE IF NOT EXISTS island_places (
        place_id      INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id    INTEGER NOT NULL,
        place         INTEGER NOT NULL,
        status        TEXT NOT NULL DEFAULT 'draft',
        data          TEXT,
        played        TEXT,
        live          TEXT,
        approved      TEXT,
        built_at      DATETIME,
        submitted_at  DATETIME,
        approved_at   DATETIME,
        reviewed_at   DATETIME,
        reviewed_by   INTEGER,
        review_note   TEXT,
        created_at    DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at    DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (student_id, place),
        FOREIGN KEY (student_id) REFERENCES students(student_id)
      )
    `);
    db.run(`CREATE INDEX IF NOT EXISTS idx_island_places_status ON island_places(status)`);
    // place_game_drafts: every mini game the helper drafted for a place of a student's island (routes/places.js,
    // lib/ai_game.js). `game` is the draft as it was checked and stored; a place's mini game made with the helper
    // must keep the shape of one of its author's own drafts. outcome: 'ok', 'problems' (it could not be won), 'error'.
    db.run(`
      CREATE TABLE IF NOT EXISTS place_game_drafts (
        draft_id     INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id   INTEGER NOT NULL,
        place        INTEGER NOT NULL,
        class_period TEXT,
        description  TEXT NOT NULL,
        outcome      TEXT NOT NULL,
        game         TEXT,
        created_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (student_id) REFERENCES students(student_id)
      )
    `);
    db.run(`CREATE INDEX IF NOT EXISTS idx_place_game_drafts_student ON place_game_drafts(student_id, place)`);
    db.run(`
      CREATE TABLE IF NOT EXISTS frame_marks (
        student_id  INTEGER NOT NULL,
        frame_key   TEXT NOT NULL,
        teacher_id  INTEGER,
        marked_at   TEXT,
        PRIMARY KEY (student_id, frame_key),
        FOREIGN KEY (student_id) REFERENCES students(student_id)
      )
    `);
    // god_shows: the gods whose "NEW UNLOCK" celebration a student has already played (routes/gods.js)
    db.run(`
      CREATE TABLE IF NOT EXISTS god_shows (
        student_id  INTEGER NOT NULL,
        god_key     TEXT NOT NULL,
        shown_at    TEXT,
        PRIMARY KEY (student_id, god_key),
        FOREIGN KEY (student_id) REFERENCES students(student_id)
      )
    `);
    db.run(`
      CREATE TABLE IF NOT EXISTS pin_gods (
        pin_id    INTEGER NOT NULL,
        god_key   TEXT NOT NULL,
        PRIMARY KEY (pin_id, god_key)
      )
    `);
    db.run(`
      CREATE TABLE IF NOT EXISTS god_settings (
        class_period          TEXT PRIMARY KEY,
        frame_counts_for_week INTEGER NOT NULL DEFAULT 0,
        updated_at            DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);
    // island_settlements (P7): the one place on each island and the level it has reached
    // (content/town.json). name and reason are what the student wrote; approved_name and
    // approved_reason are what visitors see. level_by: student | auto | teacher.
    db.run(`
      CREATE TABLE IF NOT EXISTS island_settlements (
        student_id      INTEGER PRIMARY KEY,
        level           INTEGER NOT NULL DEFAULT 0,
        name            TEXT,
        reason          TEXT,
        name_status     TEXT NOT NULL DEFAULT 'none',
        approved_name   TEXT,
        approved_reason TEXT,
        teacher_note    TEXT,
        x_pct           REAL,
        y_pct           REAL,
        patron          TEXT,
        founded_at      TEXT,
        submitted_at    TEXT,
        reviewed_at     TEXT,
        level_at        TEXT,
        level_by        TEXT,
        granted_from    INTEGER,
        granted_by      INTEGER,
        updated_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (student_id) REFERENCES students(student_id)
      )
    `);
    console.log('✅ Launch-set tables ready');
  } catch (err) {
    console.error('❌ Launch-set tables failed:', err.message);
  }
}

// ==================== ISLANDS (Stage 1) ====================
// island_quests: quest content, loaded from content/island_quests.json at startup.
// island_pins:   a student's work placed on their own island map. Also used
//                for named map features (quest_id NULL, pin_type river/mountain/city).
// Positions are percentages of the map image so they survive any display size.
function ensureIslandTables() {
  try {
    db.run(`
      CREATE TABLE IF NOT EXISTS island_quests (
        quest_id     INTEGER PRIMARY KEY AUTOINCREMENT,
        quest_key    TEXT NOT NULL UNIQUE,
        title        TEXT NOT NULL,
        age          TEXT DEFAULT 'Classical',
        tier         TEXT DEFAULT 'optional',
        unlock_myth  TEXT,
        directions   TEXT,
        images       TEXT DEFAULT '[]',
        min_words    INTEGER DEFAULT 0,
        min_lines    INTEGER DEFAULT 0,
        points       INTEGER DEFAULT 0,
        pin_type     TEXT DEFAULT 'landmark',
        test_only    INTEGER DEFAULT 0,
        active       INTEGER DEFAULT 1,
        sort_order   INTEGER DEFAULT 0,
        updated_at   DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);
    db.run(`
      CREATE TABLE IF NOT EXISTS island_pins (
        pin_id             INTEGER PRIMARY KEY AUTOINCREMENT,
        quest_id           INTEGER,
        owner_student_id   INTEGER NOT NULL,
        author_student_id  INTEGER NOT NULL,
        alliance_id        INTEGER,
        class_period       TEXT,
        x_pct              REAL,
        y_pct              REAL,
        pin_type           TEXT NOT NULL,
        title              TEXT DEFAULT '',
        body               TEXT DEFAULT '',
        image_path         TEXT,
        video_url          TEXT,
        status             TEXT NOT NULL DEFAULT 'draft',
        teacher_note       TEXT,
        points_awarded     INTEGER DEFAULT 0,
        created_at         DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at         DATETIME DEFAULT CURRENT_TIMESTAMP,
        submitted_at       DATETIME,
        reviewed_at        DATETIME,
        published_at       DATETIME,
        FOREIGN KEY (quest_id) REFERENCES island_quests(quest_id),
        FOREIGN KEY (owner_student_id) REFERENCES students(student_id)
      )
    `);
    db.run(`CREATE INDEX IF NOT EXISTS idx_island_pins_owner ON island_pins(owner_student_id)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_island_pins_status ON island_pins(status, class_period)`);

    // ── Stage 2: voyages ────────────────────────────────────────────────────
    // Voyage tokens granted for a pin (so approving twice never grants twice)
    const pinCols = (db.exec("PRAGMA table_info(island_pins)")[0] || { values: [] }).values.map(c => c[1]);
    if (!pinCols.includes('tokens_awarded')) db.run('ALTER TABLE island_pins ADD COLUMN tokens_awarded INTEGER DEFAULT 0');

    // The question a visitor answers about a piece (written by the author,
    // approved with the piece). options = JSON array of 2-4 strings.
    db.run(`
      CREATE TABLE IF NOT EXISTS pin_questions (
        question_id    INTEGER PRIMARY KEY AUTOINCREMENT,
        pin_id         INTEGER NOT NULL UNIQUE,
        prompt         TEXT NOT NULL,
        options        TEXT NOT NULL DEFAULT '[]',
        correct_index  INTEGER NOT NULL DEFAULT 0,
        question_type  TEXT DEFAULT 'multiple_choice',
        updated_at     DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (pin_id) REFERENCES island_pins(pin_id)
      )
    `);
    // Per-period phase and voyage settings. window_id goes up each time the
    // teacher opens a new voyage, so the per-voyage visit limit resets.
    db.run(`
      CREATE TABLE IF NOT EXISTS voyage_settings (
        class_period        TEXT PRIMARY KEY,
        mode                TEXT NOT NULL DEFAULT 'build',
        window_id           INTEGER NOT NULL DEFAULT 0,
        tokens_per_publish  INTEGER NOT NULL DEFAULT 2,
        visit_cap           INTEGER NOT NULL DEFAULT 2,
        visitor_points      INTEGER NOT NULL DEFAULT 5,
        author_points       INTEGER NOT NULL DEFAULT 3,
        min_response_words  INTEGER NOT NULL DEFAULT 15,
        updated_at          DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);
    // Tokens are earned by an alliance and spent by its students
    db.run(`
      CREATE TABLE IF NOT EXISTS voyage_tokens (
        alliance_id  INTEGER PRIMARY KEY,
        balance      INTEGER NOT NULL DEFAULT 0,
        updated_at   DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);
    db.run(`
      CREATE TABLE IF NOT EXISTS island_visits (
        visit_id             INTEGER PRIMARY KEY AUTOINCREMENT,
        visitor_student_id   INTEGER NOT NULL,
        visitor_alliance_id  INTEGER,
        pin_id               INTEGER NOT NULL,
        class_period         TEXT,
        window_id            INTEGER NOT NULL DEFAULT 0,
        answer_index         INTEGER,
        answer_correct       INTEGER DEFAULT 0,
        attempts             INTEGER DEFAULT 0,
        answer_revealed      INTEGER DEFAULT 0,
        response_text        TEXT,
        status               TEXT NOT NULL DEFAULT 'open',
        response_status      TEXT DEFAULT 'pending',
        points_visitor       INTEGER DEFAULT 0,
        points_author        INTEGER DEFAULT 0,
        author_alliance_id   INTEGER,
        started_at           DATETIME DEFAULT CURRENT_TIMESTAMP,
        completed_at         DATETIME,
        reviewed_at          DATETIME,
        UNIQUE (visitor_student_id, pin_id),
        FOREIGN KEY (pin_id) REFERENCES island_pins(pin_id)
      )
    `);
    db.run(`CREATE INDEX IF NOT EXISTS idx_island_visits_visitor ON island_visits(visitor_student_id, status)`);
    console.log('✅ Island tables ready');
  } catch (e) {
    console.log('Migration note: island tables -', e.message);
  }
}

// Add missing columns to existing databases
function runMigrations() {
  console.log('🔄 Running database migrations...');
  
  // Ensure students table has current_age column
  try {
    const studentCols = db.exec("PRAGMA table_info(students)");
    const studentColNames = studentCols[0] ? studentCols[0].values.map(c => c[1]) : [];
    if (!studentColNames.includes('current_age')) {
      console.log('  Adding current_age column to students...');
      db.run("ALTER TABLE students ADD COLUMN current_age TEXT DEFAULT 'Archaic'");
      console.log('✅ students.current_age column added');
    }
  } catch (err) {
    console.log('students current_age migration note:', err.message);
  }
  
  // Ensure alliances table has current_age column
  try {
    const allianceCols = db.exec("PRAGMA table_info(alliances)");
    const allianceColNames = allianceCols[0] ? allianceCols[0].values.map(c => c[1]) : [];
    if (!allianceColNames.includes('current_age')) {
      console.log('  Adding current_age column to alliances...');
      db.run("ALTER TABLE alliances ADD COLUMN current_age TEXT DEFAULT 'Archaic'");
      console.log('✅ alliances.current_age column added');
    }
  } catch (err) {
    console.log('alliances current_age migration note:', err.message);
  }
  
  // Check and add missing columns to alliances table
  try {
    // Check if civilization_map_complete column exists
    const cols = db.exec("PRAGMA table_info(alliances)");
    const colNames = cols[0] ? cols[0].values.map(c => c[1]) : [];
    
    if (!colNames.includes('civilization_map_complete')) {
      console.log('  Adding civilization_map_complete column to alliances...');
      db.run('ALTER TABLE alliances ADD COLUMN civilization_map_complete INTEGER DEFAULT 0');
    }
    
    if (!colNames.includes('rite_of_passage_complete')) {
      console.log('  Adding rite_of_passage_complete column to alliances...');
      db.run('ALTER TABLE alliances ADD COLUMN rite_of_passage_complete INTEGER DEFAULT 0');
    }
    
    if (!colNames.includes('reverse_cards')) {
      console.log('  Adding reverse_cards column to alliances...');
      db.run('ALTER TABLE alliances ADD COLUMN reverse_cards INTEGER DEFAULT 0');
    }
    
    if (!colNames.includes('underdog_blessing')) {
      console.log('  Adding underdog_blessing column to alliances...');
      db.run('ALTER TABLE alliances ADD COLUMN underdog_blessing INTEGER DEFAULT 0');
    }
    
    if (!colNames.includes('side_quest_rewards')) {
      console.log('  Adding side_quest_rewards column to alliances...');
      db.run("ALTER TABLE alliances ADD COLUMN side_quest_rewards TEXT DEFAULT '[]'");
    }
    
    // Check and add pantheon unlock columns to student_achievement_progress
    const achieveCols = db.exec("PRAGMA table_info(student_achievement_progress)");
    const achieveColNames = achieveCols[0] ? achieveCols[0].values.map(c => c[1]) : [];
    
    // Pantheon god unlocks - each god unlocked by specific achievement
    const pantheonGods = ['zeus', 'hera', 'poseidon', 'athena', 'apollo', 'artemis', 'aphrodite', 'ares', 'hephaestus', 'hermes', 'demeter', 'prometheus', 'hades'];
    
    for (const god of pantheonGods) {
      const colName = `pantheon_${god}_unlocked`;
      const colNameAt = `pantheon_${god}_unlocked_at`;
      const colNameSeen = `pantheon_${god}_celebration_seen`;
      const colBonusSeen = `pantheon_${god}_bonus_seen`;
      
      if (!achieveColNames.includes(colName)) {
        console.log(`  Adding ${colName} column to student_achievement_progress...`);
        db.run(`ALTER TABLE student_achievement_progress ADD COLUMN ${colName} INTEGER DEFAULT 0`);
      }
      if (!achieveColNames.includes(colNameAt)) {
        db.run(`ALTER TABLE student_achievement_progress ADD COLUMN ${colNameAt} DATETIME`);
      }
      if (!achieveColNames.includes(colNameSeen)) {
        db.run(`ALTER TABLE student_achievement_progress ADD COLUMN ${colNameSeen} INTEGER DEFAULT 0`);
      }
      // Add bonus celebration seen column
      if (!achieveColNames.includes(colBonusSeen)) {
        console.log(`  Adding ${colBonusSeen} column to student_achievement_progress...`);
        db.run(`ALTER TABLE student_achievement_progress ADD COLUMN ${colBonusSeen} INTEGER DEFAULT 0`);
      }
    }
    
    // Fix word cloud points: should be 12, not 20 (except Orpheus which is 15)
    try {
      const wcCheck = db.exec("SELECT COUNT(*) FROM assignments_ref WHERE assignment_type = 'word_cloud' AND age = 'Classical' AND myth_god != 'Orpheus' AND max_points != 12");
      const wcCount = wcCheck[0] ? wcCheck[0].values[0][0] : 0;
      if (wcCount > 0) {
        db.run("UPDATE assignments_ref SET max_points = 12 WHERE assignment_type = 'word_cloud' AND age = 'Classical' AND myth_god != 'Orpheus'");
        console.log(`✅ Fixed ${wcCount} Classical word cloud assignments → 12 pts`);
      }
      // Also fix any grade_records that recorded points_possible as 20 for Classical word clouds (except Orpheus)
      const grCheck = db.exec(`SELECT COUNT(*) FROM grade_records WHERE points_possible = 20 AND assignment_id IN 
        (SELECT assignment_id FROM assignments_ref WHERE assignment_type = 'word_cloud' AND age = 'Classical' AND myth_god != 'Orpheus')`);
      const grCount = grCheck[0] ? grCheck[0].values[0][0] : 0;
      if (grCount > 0) {
        db.run(`UPDATE grade_records SET points_possible = 12, points_earned = MIN(points_earned, 12) WHERE assignment_id IN 
          (SELECT assignment_id FROM assignments_ref WHERE assignment_type = 'word_cloud' AND age = 'Classical' AND myth_god != 'Orpheus')`);
        console.log(`✅ Fixed ${grCount} grade records: word cloud points_possible → 12`);
      }
    } catch (err) {
      console.log('Word cloud migration note:', err.message);
    }

    // Ensure ALL 14 Classical bonus assignments exist in production
    // Always runs - Set-based dedup prevents duplicates
    try {
      let existingNames = new Set();
      let existingCount = 0;
      try {
        const existing = db.exec("SELECT display_name FROM assignments_ref WHERE section = 'bonus' AND age = 'Classical'");
        if (existing[0]) {
          existingCount = existing[0].values.length;
          existing[0].values.forEach(row => existingNames.add(row[0]));
        }
      } catch(e) {}
      console.log(`📝 Classical bonuses: ${existingCount} rows, ${existingNames.size} unique names`);
      console.log(`  Existing: [${Array.from(existingNames).join('] [')}]`);
      
      // Fix existing rows: update assignment_type from 'bonus' to unique slugs
      const typeMap = {
        'Pandora Retelling': 'bonus_retelling',
        "Pandora's Box 2026": 'bonus_box2026',
        "Phaethon's Caution": 'bonus_caution_poem',
        'Orpheus New Ending': 'bonus_new_ending',
        'Narcissus Cautionary Tale': 'bonus_ct_narcissus',
        'Icarus Cautionary Tale': 'bonus_ct_icarus',
        'Eros and Psyche Cautionary Tale': 'bonus_ct_psyche',
        'I, Icarus': 'bonus_i_icarus',
        'Eros and Psyche Character Study': 'bonus_char_study',
        'Constellation Story': 'bonus_constellation',
        'Echo and Narcissus Metamorphosis': 'bonus_metamorphosis',
        'Morals': 'bonus_morals_cross',
        'Three Word Description': 'bonus_three_word',
        'Eros and Psyche Morals': 'bonus_morals_ep'
      };
      let updated = 0;
      for (const [displayName, newType] of Object.entries(typeMap)) {
        try {
          const check = db.exec(`SELECT assignment_id, assignment_type FROM assignments_ref WHERE display_name = '${displayName.replace(/'/g, "''")}' AND age = 'Classical' AND section = 'bonus' AND assignment_type = 'bonus'`);
          if (check[0] && check[0].values.length > 0) {
            const id = check[0].values[0][0];
            db.run(`UPDATE assignments_ref SET assignment_type = '${newType}' WHERE assignment_id = ${id}`);
            console.log(`  ~ Updated type: ${displayName} → ${newType}`);
            updated++;
          }
        } catch(e) {}
      }
      if (updated > 0) console.log(`  Fixed ${updated} existing assignment_type values`);
      {
        const allClassicalBonuses = [
          ['bonus', 'bonus_retelling', 'Pandora', 'Pandora Retelling', 20,
            'Use one of the paintings in the provided link that you find the most expressive and make a retelling of Pandora\'s myth that matches the tone and idea of the painting. Write your story based on the painting you choose.',
            JSON.stringify([{label: "Pandora Paintings (Link Coming Soon)", url: null}]), 1, 'Classical'],
          ['bonus', 'bonus_box2026', 'Pandora (Box)', 'Pandora\'s Box 2026', 50,
            'Create a new box that will release emotion into the world. Follow the directions to earn credit for your Pandora\'s Box 2026. This is a major creative project worth 50 points.',
            JSON.stringify([{label: "Pandora\'s Box Directions (Link Coming Soon)", url: null}]), 1, 'Classical'],
          ['bonus', 'bonus_caution_poem', 'Phaethon', 'Phaethon\'s Caution', 15,
            'A cautionary poem tells a story with dire consequences in order to show readers what to avoid. Write a cautionary poem about Phaethon\'s ride across the sky in his father\'s sun chariot. Your poem should warn readers about the dangers of hubris and ignoring wise counsel.',
            JSON.stringify([{label: "Assignment Instructions (Link Coming Soon)", url: null}]), 1, 'Classical'],
          ['bonus', 'bonus_new_ending', 'Orpheus', 'Orpheus New Ending', 20,
            'Have you ever wished that you could undo something that you had done? Would you do it differently if you had another opportunity to try again? Give Orpheus a second chance by changing the outcome of his tragic trip through Tartarus. Write a new ending for Orpheus and Eurydice.',
            JSON.stringify([{label: "Assignment Instructions (Link Coming Soon)", url: null}]), 1, 'Classical'],
          ['bonus', 'bonus_i_icarus', 'Icarus', 'I, Icarus', 20,
            'Pass the challenge of I, Icarus and create a new myth for your land. Use the story of Icarus and Daedalus as inspiration to craft an original myth about innovation, ambition, and the limits of human achievement.',
            JSON.stringify([{label: "I, Icarus Challenge (Link Coming Soon)", url: null}]), 1, 'Classical'],
          ['bonus', 'bonus_char_study', 'Eros and Psyche', 'Eros and Psyche Character Study', 15,
            'Using a chart, list 10 Greek gods, goddesses or other characters you learned about in your readings and generalize, or draw a conclusion, about the qualities of each. Choose three words to describe each character and use details from the text to support your thinking.',
            JSON.stringify([{label: "Assignment Instructions (Link Coming Soon)", url: null}]), 1, 'Classical'],
          ['bonus', 'bonus_constellation', 'Constellations', 'Constellation Story', 20,
            'Using the questions at the bottom of your note taking sheet you will write the story of your constellation. Create an original myth explaining how a constellation came to be in the night sky.',
            JSON.stringify([{label: "Note Taking Sheet (Link Coming Soon)", url: null}]), 1, 'Classical'],
          ['bonus', 'bonus_metamorphosis', 'Echo and Narcissus', 'Echo and Narcissus Metamorphosis', 15,
            'Greek myths, like Athena and Arachne, often feature a mortal who is transformed into a nonhuman creature because of pride. Into what would you turn a person who is spiteful? lazy? loud? Read the directions so that you understand how to present your ideas and make it clear what you are showing.',
            JSON.stringify([{label: "Assignment Instructions (Link Coming Soon)", url: null}]), 1, 'Classical'],
          ['bonus', 'bonus_morals_cross', 'Morals', 'Morals', 5,
            '"Arachne" has a clear moral, best summed up in Athena\'s final statement to Arachne: "...it is not wise to strive with [gods/goddesses]." Look at the myths about Persephone trapped in the Underworld and Narcissus and Echo and write a moral that best states the themes of these two tales. Explain how the story creates this moral.',
            JSON.stringify([{label: "Assignment Instructions (Link Coming Soon)", url: null}]), 1, 'Classical'],
          ['bonus', 'bonus_ct_narcissus', 'Echo and Narcissus', 'Narcissus Cautionary Tale', 15,
            'A cautionary tale tells a story with dire consequences to warn readers about dangerous behavior. Write a cautionary tale inspired by the myth of Echo and Narcissus that warns about the dangers of self-obsession and ignoring the people who care about you.',
            JSON.stringify([{label: "Assignment Instructions (Link Coming Soon)", url: null}]), 1, 'Classical'],
          ['bonus', 'bonus_ct_icarus', 'Icarus', 'Icarus Cautionary Tale', 15,
            'A cautionary tale tells a story with dire consequences to warn readers about dangerous behavior. Write a cautionary tale inspired by the myth of Icarus that warns about the dangers of ignoring wise counsel and pushing past safe limits.',
            JSON.stringify([{label: "Assignment Instructions (Link Coming Soon)", url: null}]), 1, 'Classical'],
          ['bonus', 'bonus_ct_psyche', 'Eros and Psyche', 'Eros and Psyche Cautionary Tale', 15,
            'A cautionary tale tells a story with dire consequences to warn readers about dangerous behavior. Write a cautionary tale inspired by the myth of Eros and Psyche that warns about the dangers of jealousy, distrust, or letting fear destroy something good.',
            JSON.stringify([{label: "Assignment Instructions (Link Coming Soon)", url: null}]), 1, 'Classical'],
          ['bonus', 'bonus_three_word', 'Eros and Psyche', 'Three Word Description', 15,
            'Choose 10 Greek gods, goddesses, or other characters you learned about in your readings. For each character, choose three words that describe them and use specific details from the text to support your thinking. Defend your word choices with evidence.',
            JSON.stringify([{label: "Assignment Instructions (Link Coming Soon)", url: null}]), 1, 'Classical'],
          ['bonus', 'bonus_morals_ep', 'Eros and Psyche', 'Eros and Psyche Morals', 10,
            'Analyze the moral lessons found in the myth of Eros and Psyche. What does the story teach us about love, trust, jealousy, and forgiveness? Write a clear explanation of at least two morals from this myth using evidence from the text.',
            JSON.stringify([{label: "Assignment Instructions (Link Coming Soon)", url: null}]), 1, 'Classical']
        ];
        const requiredNames = allClassicalBonuses.map(a => a[3]);
        const missingNames = requiredNames.filter(n => !existingNames.has(n));
        console.log(`  Missing (${missingNames.length}): ${missingNames.length > 0 ? missingNames.join(', ') : 'none'}`);
        
        let added = 0;
        allClassicalBonuses.forEach(a => {
          const displayName = a[3];
          if (!existingNames.has(displayName)) {
            try {
              const stmt = db.prepare('INSERT INTO assignments_ref (section, assignment_type, myth_god, display_name, max_points, description, resource_links, is_bonus, age) VALUES (?,?,?,?,?,?,?,?,?)');
              stmt.run(a);
              stmt.free();
              console.log(`  + Inserted: ${displayName} (${a[4]} pts)`);
              added++;
            } catch (insertErr) {
              console.log(`  ✗ FAILED to insert ${displayName}: ${insertErr.message}`);
            }
          }
        });
        if (added > 0) {
          console.log(`✅ Classical bonuses: added ${added} new assignments`);
        } else {
          console.log(`✅ Classical bonuses: all 14 present`);
        }
      }
    } catch (err) {
      console.log('Classical bonus migration note:', err.message);
    }
    
    console.log('✅ Migrations complete');
    
    // Add points_earned to student_myth_completion if missing
    try {
      const mythCompCols = db.exec("PRAGMA table_info(student_myth_completion)");
      const mythCompColNames = mythCompCols[0] ? mythCompCols[0].values.map(c => c[1]) : [];
      if (!mythCompColNames.includes('points_earned')) {
        db.run("ALTER TABLE student_myth_completion ADD COLUMN points_earned INTEGER DEFAULT 15");
        console.log('✅ Added points_earned column to student_myth_completion');
      }
    } catch(e) { console.log('Myth completion migration note:', e.message); }
  } catch (err) {
    console.log('Migration note:', err.message);
  }
  
  // Battle Arena migrations
  try {
    // Add Prometheus daily usage tracking to arena_battle_stats
    const statsCols = db.exec("PRAGMA table_info(arena_battle_stats)");
    const statsColNames = statsCols[0] ? statsCols[0].values.map(c => c[1]) : [];
    
    if (!statsColNames.includes('prometheus_used_date')) {
      console.log('  Adding prometheus_used_date column to arena_battle_stats...');
      db.run('ALTER TABLE arena_battle_stats ADD COLUMN prometheus_used_date DATE');
    }

    // V93: Hecatoncheires scramble columns on arena_battle_rounds
    if (!roundColNames.includes('challenger_scramble_used')) {
      console.log('  Adding scramble columns to arena_battle_rounds...');
      db.run('ALTER TABLE arena_battle_rounds ADD COLUMN challenger_scramble_used INTEGER DEFAULT 0');
      db.run('ALTER TABLE arena_battle_rounds ADD COLUMN defender_scramble_used INTEGER DEFAULT 0');
      db.run('ALTER TABLE arena_battle_rounds ADD COLUMN scramble_active_until DATETIME DEFAULT NULL');
      db.run('ALTER TABLE arena_battle_rounds ADD COLUMN scramble_used_by INTEGER DEFAULT NULL'); // student_id of who used it
    }

    // V93: Cerberus block log — tracks when Gate of Erebus blocks an offensive god
    try {
      db.exec(`CREATE TABLE IF NOT EXISTS cerberus_block_log (
        log_id INTEGER PRIMARY KEY AUTOINCREMENT,
        battle_id INTEGER NOT NULL,
        round_id INTEGER NOT NULL,
        blocked_player_id INTEGER NOT NULL,
        roll REAL NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);
    } catch (e) { console.log('Migration note: cerberus_block_log -', e.message); }
    
    // Add god cooldowns and deployment tracking to arena_battles
    const battleCols = db.exec("PRAGMA table_info(arena_battles)");
    const battleColNames = battleCols[0] ? battleCols[0].values.map(c => c[1]) : [];
    
    if (!battleColNames.includes('challenger_god_cooldowns')) {
      console.log('  Adding challenger_god_cooldowns column to arena_battles...');
      db.run("ALTER TABLE arena_battles ADD COLUMN challenger_god_cooldowns TEXT DEFAULT '{}'");
    }
    if (!battleColNames.includes('defender_god_cooldowns')) {
      console.log('  Adding defender_god_cooldowns column to arena_battles...');
      db.run("ALTER TABLE arena_battles ADD COLUMN defender_god_cooldowns TEXT DEFAULT '{}'");
    }
    
    // Add god deployment tracking to arena_battle_rounds
    const roundCols = db.exec("PRAGMA table_info(arena_battle_rounds)");
    const roundColNames = roundCols[0] ? roundCols[0].values.map(c => c[1]) : [];
    
    if (!roundColNames.includes('challenger_god_deployed')) {
      console.log('  Adding challenger_god_deployed column to arena_battle_rounds...');
      db.run('ALTER TABLE arena_battle_rounds ADD COLUMN challenger_god_deployed TEXT');
    }
    if (!roundColNames.includes('defender_god_deployed')) {
      console.log('  Adding defender_god_deployed column to arena_battle_rounds...');
      db.run('ALTER TABLE arena_battle_rounds ADD COLUMN defender_god_deployed TEXT');
    }
    if (!roundColNames.includes('challenger_god_blocked')) {
      console.log('  Adding challenger_god_blocked column to arena_battle_rounds...');
      db.run('ALTER TABLE arena_battle_rounds ADD COLUMN challenger_god_blocked INTEGER DEFAULT 0');
    }
    if (!roundColNames.includes('defender_god_blocked')) {
      console.log('  Adding defender_god_blocked column to arena_battle_rounds...');
      db.run('ALTER TABLE arena_battle_rounds ADD COLUMN defender_god_blocked INTEGER DEFAULT 0');
    }
    if (!roundColNames.includes('artemis_bonus_challenger')) {
      console.log('  Adding artemis_bonus columns to arena_battle_rounds...');
      db.run('ALTER TABLE arena_battle_rounds ADD COLUMN artemis_bonus_challenger REAL DEFAULT 0');
      db.run('ALTER TABLE arena_battle_rounds ADD COLUMN artemis_bonus_defender REAL DEFAULT 0');
    }
    // Add phase tracking for synchronized gameplay
    if (!roundColNames.includes('phase')) {
      console.log('  Adding phase column to arena_battle_rounds...');
      db.run("ALTER TABLE arena_battle_rounds ADD COLUMN phase TEXT DEFAULT 'deploy'"); // deploy, question, results
    }
    if (!roundColNames.includes('phase_ends_at')) {
      console.log('  Adding phase_ends_at column to arena_battle_rounds...');
      db.run('ALTER TABLE arena_battle_rounds ADD COLUMN phase_ends_at DATETIME');
    }
    if (!roundColNames.includes('challenger_deploy_ready')) {
      console.log('  Adding deploy ready columns to arena_battle_rounds...');
      db.run('ALTER TABLE arena_battle_rounds ADD COLUMN challenger_deploy_ready INTEGER DEFAULT 0');
      db.run('ALTER TABLE arena_battle_rounds ADD COLUMN defender_deploy_ready INTEGER DEFAULT 0');
    }
    // Add question_starts_at for synchronized question start times
    if (!roundColNames.includes('question_starts_at')) {
      console.log('  Adding question_starts_at column to arena_battle_rounds...');
      db.run('ALTER TABLE arena_battle_rounds ADD COLUMN question_starts_at DATETIME');
    }
    // Add question display sync - tracks when each client has acknowledged the question
    if (!roundColNames.includes('challenger_question_ready')) {
      console.log('  Adding question ready columns to arena_battle_rounds...');
      db.run('ALTER TABLE arena_battle_rounds ADD COLUMN challenger_question_ready INTEGER DEFAULT 0');
      db.run('ALTER TABLE arena_battle_rounds ADD COLUMN defender_question_ready INTEGER DEFAULT 0');
      db.run('ALTER TABLE arena_battle_rounds ADD COLUMN question_display_time DATETIME');
    }
    
    // Add god selection ready flags to arena_battles
    if (!battleColNames.includes('challenger_gods_ready')) {
      console.log('  Adding gods ready columns to arena_battles...');
      db.run('ALTER TABLE arena_battles ADD COLUMN challenger_gods_ready INTEGER DEFAULT 0');
      db.run('ALTER TABLE arena_battles ADD COLUMN defender_gods_ready INTEGER DEFAULT 0');
    }
    
    console.log('✅ Battle Arena migrations complete');
  } catch (err) {
    console.log('Battle Arena migration note:', err.message);
  }

  // Classical Age migrations
  try {
    // Add classical columns to alliances
    const allianceCols = db.exec("PRAGMA table_info(alliances)");
    const allianceColNames = allianceCols[0] ? allianceCols[0].values.map(c => c[1]) : [];
    
    if (!allianceColNames.includes('prometheus_cards')) {
      console.log('  Adding prometheus_cards column to alliances...');
      db.run('ALTER TABLE alliances ADD COLUMN prometheus_cards INTEGER DEFAULT 0');
    }
    
    // Add classical_entered to students
    const studentCols = db.exec("PRAGMA table_info(students)");
    const studentColNames = studentCols[0] ? studentCols[0].values.map(c => c[1]) : [];
    
    if (!studentColNames.includes('classical_entered')) {
      console.log('  Adding classical_entered column to students...');
      db.run('ALTER TABLE students ADD COLUMN classical_entered INTEGER DEFAULT 0');
    }
    
    if (!studentColNames.includes('scout_status')) {
      console.log('  Adding scout_status column to students...');
      db.run("ALTER TABLE students ADD COLUMN scout_status TEXT DEFAULT NULL");
    }

    // V93: Hecatoncheires cards — earned by completing Constellations (portal 7), used in Battle Arena
    if (!studentColNames.includes('hecatoncheires_cards')) {
      console.log('  Adding hecatoncheires_cards column to students...');
      db.run('ALTER TABLE students ADD COLUMN hecatoncheires_cards INTEGER DEFAULT 0');
    }

    // Ghost player support — is_ghost flag (added retroactively for live DBs)
    if (!studentColNames.includes('is_ghost')) {
      console.log('  Adding is_ghost column to students...');
      db.run('ALTER TABLE students ADD COLUMN is_ghost INTEGER DEFAULT 0');
    }
    
    console.log('✅ Classical Age migrations complete');
  } catch (err) {
    console.log('Classical Age migration note:', err.message);
  }

  // Fix myth_portal_status: if it has alliance_id (from bad migration), recreate with class_period
  try {
    const mpsCols = db.exec("PRAGMA table_info(myth_portal_status)");
    const mpsColNames = mpsCols[0] ? mpsCols[0].values.map(c => c[1]) : [];
    
    if (mpsColNames.includes('alliance_id') && !mpsColNames.includes('class_period')) {
      console.log('🔄 Fixing myth_portal_status: alliance_id → class_period...');
      // Table has no real data yet (no portals activated), safe to recreate
      db.run('DROP TABLE IF EXISTS myth_portal_status');
      db.run(`CREATE TABLE myth_portal_status (
        status_id INTEGER PRIMARY KEY AUTOINCREMENT,
        portal_id INTEGER NOT NULL,
        class_period TEXT NOT NULL,
        activated INTEGER DEFAULT 0,
        activated_at DATETIME,
        activated_by INTEGER,
        FOREIGN KEY (portal_id) REFERENCES myth_portals(portal_id),
        UNIQUE(portal_id, class_period)
      )`);
      console.log('✅ myth_portal_status fixed to use class_period');
    }
  } catch (err) {
    console.log('myth_portal_status fix note:', err.message);
  }
  
  // Side quest age column migration
  try {
    const sqCols = db.exec("PRAGMA table_info(side_quests_ref)");
    const sqColNames = sqCols[0] ? sqCols[0].values.map(c => c[1]) : [];
    
    if (!sqColNames.includes('age')) {
      console.log('  Adding age column to side_quests_ref...');
      db.run("ALTER TABLE side_quests_ref ADD COLUMN age TEXT DEFAULT 'Archaic'");
      db.run("UPDATE side_quests_ref SET age = 'Archaic' WHERE age IS NULL");
    }
    
    // Ensure assignments_ref has age column
    const arCols = db.exec("PRAGMA table_info(assignments_ref)");
    const arColNames = arCols[0] ? arCols[0].values.map(c => c[1]) : [];
    if (!arColNames.includes('age')) {
      console.log('  Adding age column to assignments_ref...');
      db.run("ALTER TABLE assignments_ref ADD COLUMN age TEXT DEFAULT 'Archaic'");
      db.run("UPDATE assignments_ref SET age = 'Archaic' WHERE age IS NULL");
      console.log('✅ assignments_ref age column added');
    }
    
    // Seed Hearth of Hestia if not exists
    const hestiaCheck = db.exec("SELECT COUNT(*) FROM side_quests_ref WHERE quest_name = 'Hearth of Hestia'");
    const hestiaExists = hestiaCheck[0] && hestiaCheck[0].values[0][0] > 0;
    if (!hestiaExists) {
      console.log('  Seeding Hearth of Hestia side quest...');
      db.run(`INSERT INTO side_quests_ref (quest_name, god_associated, description, reward_type, reward_name, reward_description, form_url, icon, age) 
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ['Hearth of Hestia', 'Hestia', 'Hestia, goddess of the hearth, has let her sacred flame grow dim. Without it, your city-state has no center — no warmth, no unity, no home. Journey to rekindle the flame and prove your alliance is worthy of her blessing.', 'technology', 'Sacred Flame', '+1% house bonus (always active)', 'https://forms.gle/Sbz9rVbHXRJExtPd6', '🔥', 'Classical']
      );
      console.log('✅ Hearth of Hestia seeded');
    }
    
    // Seed Sacred Flame technology if not exists
    const sacredFlameCheck = db.exec("SELECT COUNT(*) FROM technologies_ref WHERE tech_name = 'Sacred Flame'");
    const sacredFlameExists = sacredFlameCheck[0] && sacredFlameCheck[0].values[0][0] > 0;
    if (!sacredFlameExists) {
      db.run(`INSERT INTO technologies_ref (tech_name, bonus_type, bonus_value, specific_assignment_type, cost_description, god_associated, age_available, description) 
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        ['Sacred Flame', 'earning_multiplier', 0.01, null, 'Complete Hestia side quest', 'Hestia', 'Classical', 'Hestia\'s sacred flame warms your city-state. +1% house bonus.']
      );
      console.log('✅ Sacred Flame technology seeded');
    }
    
    // Migration: Update existing Hestia reward from 8% to 1% house bonus
    try {
      db.run("UPDATE side_quests_ref SET reward_description = '+1% bonus to each house building your alliance owns. Requires ALL alliance members to complete.' WHERE quest_name = 'Hearth of Hestia' AND (reward_description LIKE '%8%' OR reward_description LIKE '%always active%')");
      db.run("UPDATE side_quests_ref SET reward_description = '+1% bonus to each house building your alliance owns. Requires ALL alliance members to complete.' WHERE quest_name = 'Hearth of Hestia'");
      db.run("UPDATE technologies_ref SET bonus_value = 0.01, description = 'Hestia''s sacred flame warms your city-state. +1% house bonus.' WHERE tech_name = 'Sacred Flame' AND bonus_value = 0.08");
    } catch(e) {}
    
    // Seed Forbidden Archive side quest if not exists
    const faCheck = db.exec("SELECT COUNT(*) FROM side_quests_ref WHERE quest_name = 'The Forbidden Archive'");
    const faExists = faCheck[0] && faCheck[0].values[0][0] > 0;
    if (!faExists) {
      console.log('  Seeding Forbidden Archive side quest...');
      db.run(`INSERT INTO side_quests_ref (quest_name, god_associated, description, reward_type, reward_name, reward_description, form_url, icon, age) 
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ['The Forbidden Archive', 'Athena', 'Beneath Mount Olympus lies a hidden archive sealed by Zeus himself. Three chambers, three stories he never wanted you to learn. Athena believes you are ready to discover what the gods have hidden.', 'alliance_reward', 'Reverse Card', 'Cancels one negative Fate and lets your alliance spin again. Requires ALL alliance members to complete the quest.', 'IN_GAME', '🦉', 'Classical']
      );
      console.log('✅ Forbidden Archive seeded');
    }
    
    // Add journey_data column to side_quest_completions if needed
    try {
      const sqcCols = db.exec("PRAGMA table_info(side_quest_completions)");
      const sqcColNames = sqcCols[0] ? sqcCols[0].values.map(c => c[1]) : [];
      if (!sqcColNames.includes('journey_data')) {
        db.run("ALTER TABLE side_quest_completions ADD COLUMN journey_data TEXT DEFAULT NULL");
        console.log('  Added journey_data column to side_quest_completions');
      }
    } catch (e) {
      console.log('journey_data column note:', e.message);
    }
    
  } catch (err) {
    console.log('Side quest migration note:', err.message);
  }
  
  // Deactivate Ares battle questions (myth was never read in class)
  try {
    const aresCheck = db.exec("SELECT COUNT(*) FROM battle_questions WHERE god_associated = 'Ares' AND is_active = 1");
    const aresCount = aresCheck[0] ? aresCheck[0].values[0][0] : 0;
    if (aresCount > 0) {
      db.run("UPDATE battle_questions SET is_active = 0 WHERE god_associated = 'Ares'");
      console.log(`⚔️ Deactivated ${aresCount} Ares battle questions (myth not read)`);
    }
  } catch (err) {
    console.log('Ares deactivation migration note:', err.message);
  }
  
  // Fix vague Poseidon question text
  try {
    db.run("UPDATE battle_questions SET question_text = 'The main idea of the Poseidon myth is to show...' WHERE question_text = 'The main idea of this myth is to show...' AND god_associated = 'Poseidon'");
  } catch (err) {
    console.log('Poseidon question fix note:', err.message);
  }

  // Ensure creative and cer assignment_ref entries exist for all 7 Classical myths
  // These were missing from the original seeds, causing grade_records to never be created
  try {
    const creativeCheck = db.exec("SELECT COUNT(*) FROM assignments_ref WHERE section = 'classical_creative' AND assignment_type = 'creative'");
    const creativeExists = creativeCheck[0] && creativeCheck[0].values[0][0] > 0;
    
    if (!creativeExists) {
      console.log('🔧 Adding creative/cer assignment entries...');
      const entries = [
        ['classical_creative', 'creative', 'Pandora', 'Pandora Creative', 15, 'Creative project for Pandora', null, 0, 'Classical'],
        ['classical_creative', 'creative', 'Phaethon', 'Phaethon Creative', 15, 'Creative project for Phaethon', null, 0, 'Classical'],
        ['classical_creative', 'creative', 'Orpheus', 'Orpheus Creative', 15, 'Creative project for Orpheus', null, 0, 'Classical'],
        ['classical_creative', 'creative', 'Echo and Narcissus', 'Echo and Narcissus Creative', 15, 'Creative project for Echo and Narcissus', null, 0, 'Classical'],
        ['classical_creative', 'creative', 'Icarus', 'Icarus Creative', 20, 'Creative project for Icarus', null, 0, 'Classical'],
        ['classical_creative', 'creative', 'Eros and Psyche', 'Eros and Psyche Creative', 15, 'Creative project for Eros and Psyche', null, 0, 'Classical'],
        ['classical_creative', 'creative', 'Constellations', 'Constellations Creative', 15, 'Creative project for Constellations', null, 0, 'Classical'],
        ['classical_creative', 'cer', 'Pandora', 'Pandora CER', 15, 'CER essay for Pandora', null, 0, 'Classical'],
        ['classical_creative', 'cer', 'Phaethon', 'Phaethon CER', 15, 'CER essay for Phaethon', null, 0, 'Classical'],
        ['classical_creative', 'cer', 'Orpheus', 'Orpheus CER', 15, 'CER essay for Orpheus', null, 0, 'Classical'],
        ['classical_creative', 'cer', 'Echo and Narcissus', 'Echo and Narcissus CER', 15, 'CER essay for Echo and Narcissus', null, 0, 'Classical'],
        ['classical_creative', 'cer', 'Icarus', 'Icarus CER', 20, 'CER essay for Icarus', null, 0, 'Classical'],
        ['classical_creative', 'cer', 'Eros and Psyche', 'Eros and Psyche CER', 15, 'CER essay for Eros and Psyche', null, 0, 'Classical'],
        ['classical_creative', 'cer', 'Constellations', 'Constellations CER', 15, 'CER essay for Constellations', null, 0, 'Classical']
      ];
      entries.forEach(a => {
        db.run(`INSERT OR IGNORE INTO assignments_ref (section, assignment_type, myth_god, display_name, max_points, description, resource_links, is_bonus, age) 
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, a);
      });
      console.log('✅ Added ' + entries.length + ' creative/cer assignment entries');
    }
  } catch (err) {
    console.log('Creative/CER migration note:', err.message);
  }

  // ==================== BADGE MIGRATION V98 ====================
  // Adds Classical myth badges, moves Trader to Honors, adds Prometheus to Honors.
  // Uses INSERT OR IGNORE so it is safe to run on any database state.
  try {
    const badgeMigrations = [
      // Row 4: Classical Age myth badges (7 myths, 85% threshold)
      ['class_pandora', 'Pandora', "Earn 85% or more of total points across the Pandora's Box reading guide, quiz, and creative assignment.", 'classical', 4, 1, '🏺', 'myth_score_85', 'Pandora', 'classical', 0],
      ['class_phaethon', 'Phaethon', "Earn 85% or more of total points across the Phaethon's Chariot reading guide, quiz, and creative assignment.", 'classical', 4, 2, '☀️', 'myth_score_85', 'Phaethon', 'classical', 0],
      ['class_orpheus', 'Orpheus', 'Earn 85% or more of total points across the Orpheus & Eurydice reading guide, quiz, and creative assignment.', 'classical', 4, 3, '🎵', 'myth_score_85', 'Orpheus', 'classical', 0],
      ['class_echo', 'Echo & Narcissus', 'Earn 85% or more of total points across the Echo & Narcissus reading guide, quiz, and creative assignment.', 'classical', 4, 4, '🪞', 'myth_score_85', 'Echo and Narcissus', 'classical', 0],
      ['class_icarus', 'Icarus', 'Earn 85% or more of total points across the Icarus & Daedalus reading guide, quiz, and creative assignment.', 'classical', 4, 5, '🪶', 'myth_score_85', 'Icarus', 'classical', 0],
      ['class_psyche', 'Eros & Psyche', 'Earn 85% or more of total points across the Eros & Psyche reading guide, quiz, and creative assignment.', 'classical', 4, 6, '🦋', 'myth_score_85', 'Eros and Psyche', 'classical', 0],
      ['class_constellations', 'Constellations', 'Earn 85% or more of total points across the Constellations reading guide, quiz, and creative assignment.', 'classical', 4, 7, '⭐', 'myth_score_85', 'Constellations', 'classical', 0],
      // Row 7: Move Trader + add Prometheus to Honors & Distinctions
      ['honor_trader', 'Trader', 'Complete a trade in the Trade System.', 'honors', 7, 2, '⚖️', 'trade_completed', '1', 'classical', 0],
      ['god_prometheus', 'Prometheus', 'Complete the Prometheus bonus assignment with 70% or higher.', 'honors', 7, 3, '🔥', 'god_bonus', 'prometheus', 'archaic', 0],
    ];
    const migStmt = 'INSERT OR IGNORE INTO badges_ref (badge_id, badge_name, description, category, row_number, col_number, icon, unlock_type, unlock_value, age_available, is_ring_badge) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)';
    let migAdded = 0;
    badgeMigrations.forEach(b => {
      const exists = db.exec(`SELECT 1 FROM badges_ref WHERE badge_id = '${b[0]}'`);
      if (!exists[0]) {
        db.run(migStmt, b);
        migAdded++;
      }
    });
    // Move old class_trader from Row 4 to Row 7 if it exists there
    db.run("UPDATE badges_ref SET category = 'honors', row_number = 7, col_number = 2 WHERE badge_id = 'class_trader'");
    // Deactivate old god_prometheus from Row 4 classical if it exists (now lives in honors row 7)
    db.run("UPDATE badges_ref SET is_active = 0 WHERE badge_id = 'god_prometheus' AND row_number = 4");
    if (migAdded > 0) console.log(`✅ Badge migration V98: added ${migAdded} new badges`);
    else console.log('✅ Badge migration V98: all badges already present');
  } catch (err) {
    console.log('Badge migration V98 note:', err.message);
  }

  // V99: Fix found_citizen to auto-award on citizenship points (was manual)
  try {
    db.run(`UPDATE badges_ref SET
              unlock_type = 'citizenship_points',
              unlock_value = '1',
              description = 'Earn citizenship points from your teacher for outstanding character.'
            WHERE badge_id = 'found_citizen'`);
    console.log('✅ Badge migration V99: found_citizen updated to citizenship_points');
  } catch (err) {
    console.log('Badge migration V99 note:', err.message);
  }

  // V100: Update hero journey badges with correct names, icons, and unlock types
  try {
    db.run(`UPDATE badges_ref SET badge_name='Hero of the Argo', description='Reach the top hero rank on the Jason Voyage Log.', icon='⚓', unlock_type='heroic_journey_rank', unlock_value='jason' WHERE badge_id='hero_jason'`);
    db.run(`UPDATE badges_ref SET badge_name='Champion of the Labors', description='Reach the top hero rank on the Hercules 12 Labors.', icon='💪', unlock_type='heroic_journey_rank', unlock_value='hercules' WHERE badge_id='hero_hercules'`);
    db.run(`UPDATE badges_ref SET badge_name='Conqueror of the Labyrinth', description='Reach the top hero rank on the Theseus Labyrinth voyage.', icon='🌀', unlock_type='heroic_journey_rank', unlock_value='theseus' WHERE badge_id='hero_theseus'`);
    db.run(`UPDATE badges_ref SET badge_name='Master of Medusa', description='Reach the top hero rank on the Perseus Monster voyage.', icon='🐍', unlock_type='heroic_journey_rank', unlock_value='perseus' WHERE badge_id='hero_perseus'`);
    console.log('✅ Badge migration V100: hero journey badges updated');
  } catch (err) {
    console.log('Badge migration V100 note:', err.message);
  }
}

function seedReferenceData() {
  console.log('🌱 Checking database seed status...');
  
  // Check what's already seeded
  const buildingsCheck = db.exec('SELECT COUNT(*) as count FROM buildings_ref');
  const buildingsExist = buildingsCheck[0] && buildingsCheck[0].values[0][0] > 0;
  
  const choicesCheck = db.exec('SELECT COUNT(*) as count FROM fate_choices');
  const choicesExist = choicesCheck[0] && choicesCheck[0].values[0][0] > 0;
  
  // Check for side quests
  let sideQuestsExist = false;
  try {
    const sideQuestsCheck = db.exec('SELECT COUNT(*) as count FROM side_quests_ref');
    sideQuestsExist = sideQuestsCheck[0] && sideQuestsCheck[0].values[0][0] > 0;
  } catch (e) {
    sideQuestsExist = false;
  }
  
  // ==================== MIGRATIONS ====================
  // Add wall_points column to students if it doesn't exist
  try {
    db.exec('SELECT wall_points FROM students LIMIT 1');
  } catch (e) {
    console.log('🔧 Adding wall_points column to students table...');
    db.run('ALTER TABLE students ADD COLUMN wall_points TEXT');
    console.log('✅ wall_points column added');
  }
  
  // Fix Exit Ticket max points (was 5, should be 2)
  // V91 FIX: Changed assignment_name to display_name (correct column name)
  try {
    db.run("UPDATE assignments_ref SET max_points = 2 WHERE display_name = 'Exit Ticket'");
    // Fix ALL pending quiz submissions with max_points=5 where description mentions EXIT TICKET
    db.run("UPDATE point_submissions SET max_points = 2 WHERE max_points = 5 AND UPPER(description) LIKE '%EXIT%TICKET%'");
    // And fix any grade records
    db.run("UPDATE grade_records SET points_possible = 2 WHERE assignment_id IN (SELECT assignment_id FROM assignments_ref WHERE display_name = 'Exit Ticket')");
    console.log('✅ Exit Ticket max points updated to 2');
  } catch (e) {
    console.log('Migration note: Exit Ticket update -', e.message);
  }
  
  // Update Demeter question wording
  try {
    db.run("UPDATE battle_questions SET question_text = 'The main purpose of the Demeter myth is to...' WHERE question_text = 'The main purpose of this myth is to...' AND god_associated = 'Demeter'");
    console.log('✅ Demeter question updated');
  } catch (e) {
    console.log('Migration note: Demeter question -', e.message);
  }
  // V93 FIX: Clear stale scout_status for students whose alliance has already reached that age
  try {
    db.run(`UPDATE students SET scout_status = NULL 
            WHERE scout_status IS NOT NULL 
            AND alliance_id IN (
              SELECT alliance_id FROM alliances 
              WHERE (current_age = 'Classical' AND scout_status = 'Classical')
                 OR (current_age = 'Heroic' AND scout_status IN ('Classical', 'Heroic'))
            )`, []);
    // Note: The subquery references students.scout_status which isn't available in the subquery.
    // Let me use a different approach:
  } catch (e) {}
  try {
    // Clear Classical scouts in Classical+ alliances
    db.run(`UPDATE students SET scout_status = NULL WHERE scout_status = 'Classical' AND alliance_id IN (SELECT alliance_id FROM alliances WHERE current_age IN ('Classical', 'Heroic'))`);
    // Clear Heroic scouts in Heroic alliances
    db.run(`UPDATE students SET scout_status = NULL WHERE scout_status = 'Heroic' AND alliance_id IN (SELECT alliance_id FROM alliances WHERE current_age = 'Heroic')`);
    console.log('✅ Cleared stale scout statuses');
  } catch (e) { console.log('Migration note: scout cleanup -', e.message); }

  // Icarus scoring correction: Reading Guide 12→5, Quiz 10→17, Creative→20
  try {
    db.run("UPDATE assignments_ref SET max_points = 5 WHERE myth_god = 'Icarus' AND assignment_type = 'comp_conn' AND section = 'classical'");
    db.run("UPDATE assignments_ref SET max_points = 17 WHERE myth_god = 'Icarus' AND assignment_type = 'quiz' AND section = 'classical'");
    db.run("UPDATE assignments_ref SET max_points = 20 WHERE myth_god = 'Icarus' AND assignment_type IN ('word_cloud','mural') AND section = 'classical_creative'");
    console.log('✅ Icarus scoring enforced: Guide=5, Quiz=17, Creative=20');
  } catch (e) { console.log('Migration note: Icarus scoring -', e.message); }

  // Steal fate point values +50% (ceil half-values) — makes outcomes more meaningful per-alliance
  try {
    // Fate 21: Artemis Forest Fires — old: (-5/-10), (0/-12), (8/-15)
    db.run("UPDATE fate_choices SET success_points = -8, failure_points = -15 WHERE fate_id = (SELECT fate_id FROM fates_ref WHERE fate_number = 21) AND risk_level = 'conservative'");
    db.run("UPDATE fate_choices SET success_points = 3, failure_points = -18 WHERE fate_id = (SELECT fate_id FROM fates_ref WHERE fate_number = 21) AND risk_level = 'moderate'");
    db.run("UPDATE fate_choices SET success_points = 12, failure_points = -23 WHERE fate_id = (SELECT fate_id FROM fates_ref WHERE fate_number = 21) AND risk_level = 'aggressive'");
    // Fate 28: Constellation Blessing — old: (8/-4), (12/-6), (18/-12)
    db.run("UPDATE fate_choices SET success_points = 12, failure_points = -6 WHERE fate_id = (SELECT fate_id FROM fates_ref WHERE fate_number = 28) AND risk_level = 'conservative'");
    db.run("UPDATE fate_choices SET success_points = 18, failure_points = -9 WHERE fate_id = (SELECT fate_id FROM fates_ref WHERE fate_number = 28) AND risk_level = 'moderate'");
    db.run("UPDATE fate_choices SET success_points = 27, failure_points = -18 WHERE fate_id = (SELECT fate_id FROM fates_ref WHERE fate_number = 28) AND risk_level = 'aggressive'");
    // Fate 35: Dionysus Drought — old: (-6/-12), (-3/-15), (5/-18)
    db.run("UPDATE fate_choices SET success_points = -9, failure_points = -18 WHERE fate_id = (SELECT fate_id FROM fates_ref WHERE fate_number = 35) AND risk_level = 'conservative'");
    db.run("UPDATE fate_choices SET success_points = 3, failure_points = -23 WHERE fate_id = (SELECT fate_id FROM fates_ref WHERE fate_number = 35) AND risk_level = 'moderate'");
    db.run("UPDATE fate_choices SET success_points = 8, failure_points = -27 WHERE fate_id = (SELECT fate_id FROM fates_ref WHERE fate_number = 35) AND risk_level = 'aggressive'");
    // Fate 44: Pandora's Echo — old: (8/-4), (12/-6), (18/-12)
    db.run("UPDATE fate_choices SET success_points = 12, failure_points = -6 WHERE fate_id = (SELECT fate_id FROM fates_ref WHERE fate_number = 44) AND risk_level = 'conservative'");
    db.run("UPDATE fate_choices SET success_points = 18, failure_points = -9 WHERE fate_id = (SELECT fate_id FROM fates_ref WHERE fate_number = 44) AND risk_level = 'moderate'");
    db.run("UPDATE fate_choices SET success_points = 27, failure_points = -18 WHERE fate_id = (SELECT fate_id FROM fates_ref WHERE fate_number = 44) AND risk_level = 'aggressive'");
    console.log('✅ Steal fate point values updated +50%');
  } catch (e) { console.log('Migration note: steal fate points -', e.message); }

  // V92 FIX: Classical Age building prices +12% and bonus reductions
  try {
    db.run("UPDATE buildings_ref SET cost_points = 382 WHERE building_name = 'Transport Ship' AND cost_points IN (220, 308, 341)");
    db.run("UPDATE buildings_ref SET cost_points = 521 WHERE building_name = 'Armory' AND cost_points IN (300, 420, 465)");
    db.run("UPDATE buildings_ref SET cost_points = 208, point_bonus = 0.04, description = 'Cultural center for drama and music. +4% point bonus when active. Requires Library.' WHERE building_name = 'Theater' AND cost_points IN (120, 168, 186)");
    db.run("UPDATE buildings_ref SET cost_points = 139, point_bonus = 0.02, description = 'Marketplace and civic center. +2% point bonus when active. Requires Town Center.' WHERE building_name = 'Agora' AND cost_points IN (80, 112, 124)");
    db.run("UPDATE buildings_ref SET cost_points = 260 WHERE building_name = 'Oracle' AND cost_points IN (150, 210, 232)");
    console.log('✅ Classical buildings: +12% prices, Theater 4%, Agora 2%');
  } catch (e) {
    console.log('Migration note: V92 Classical building update -', e.message);
  }

  // V93 ADD: Gate of Erebus — Classical building, unlocks Cerberus arena block (requires Orpheus completion)
  try {
    const erebusExists = db.exec("SELECT COUNT(*) as count FROM buildings_ref WHERE building_name = 'Gate of Erebus'");
    if (!erebusExists[0] || erebusExists[0].values[0][0] === 0) {
      // Prerequisite: Stone Wall (building_id = 5)
      db.run(`INSERT INTO buildings_ref 
        (building_name, cost_points, prerequisite_building_id, god_associated, requires_god_assignment, max_per_alliance, age_available, battle_bonus, point_bonus, active_duration_hours, cooldown_hours, always_active, required_for_age, description) 
        VALUES ('Gate of Erebus', 275, 5, 'Hades', 0, 1, 'Classical', 0, 0, 0, 0, 1, 0, 
        'The boundary between the living and the dead. Cerberus guards your alliance — 33% chance to block the opponent''s first god power each Battle Arena round. Requires Orpheus myth completion. Requires Stone Wall.')`);
      console.log('✅ Gate of Erebus building added');
    }
  } catch (e) {
    console.log('Migration note: Gate of Erebus -', e.message);
  }

  // V91 FIX: Reduce Archaic tech bonuses from 10% to 3% (beta year rebalancing)
  try {
    db.run("UPDATE technologies_ref SET bonus_value = 0.03, description = 'Improves gold gather rate by +3%' WHERE tech_name = 'Pickaxe' AND bonus_value = 0.10");
    db.run("UPDATE technologies_ref SET bonus_value = 0.03, description = 'Increases wood gather rate by +3%' WHERE tech_name = 'Handaxe' AND bonus_value = 0.10");
    db.run("UPDATE technologies_ref SET bonus_value = 0.03, description = 'Increases hunting rate by +3%' WHERE tech_name = 'Hunting Dogs' AND bonus_value = 0.10");
    db.run("UPDATE technologies_ref SET bonus_value = 0.03, description = 'Increases food production by +3%' WHERE tech_name = 'Husbandry' AND bonus_value = 0.10");
    console.log('✅ Archaic tech bonuses reduced from 10% to 3%');
  } catch (e) {
    console.log('Migration note: tech bonus update -', e.message);
  }

  // V91 FIX: Prometheus BioPoem bonus increased from 5 to 10 points
  try {
    db.run("UPDATE assignments_ref SET max_points = 10 WHERE section = 'bonus' AND myth_god = 'Prometheus' AND assignment_type = 'bonus'");
    db.run(`UPDATE grade_records SET points_earned = 10 WHERE points_earned = 5 AND assignment_id IN (SELECT assignment_id FROM assignments_ref WHERE section = 'bonus' AND myth_god = 'Prometheus' AND assignment_type = 'bonus')`);
    // Award +5 correction to alliances where a student got bumped
    const affected = db.prepare(`
      SELECT DISTINCT s.alliance_id, gr.student_id
      FROM grade_records gr
      JOIN students s ON gr.student_id = s.student_id
      WHERE gr.points_earned = 10
      AND gr.assignment_id IN (SELECT assignment_id FROM assignments_ref WHERE section = 'bonus' AND myth_god = 'Prometheus' AND assignment_type = 'bonus')
      AND s.alliance_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM point_transactions pt WHERE pt.student_id = gr.student_id AND pt.reason LIKE '%Prometheus BioPoem retroactive%'
      )
    `).all();
    let correctedCount = 0;
    for (const row of affected) {
      db.prepare("INSERT INTO point_transactions (alliance_id, student_id, amount, category, reason) VALUES (?, ?, 5, 'extra_credit', 'Prometheus BioPoem retroactive correction: 5to10 pts')").run(row.alliance_id, row.student_id);
      db.prepare("UPDATE alliances SET total_points = total_points + 5 WHERE alliance_id = ?").run(row.alliance_id);
      correctedCount++;
    }
    console.log(`✅ Prometheus BioPoem updated to 10 pts. Retroactively corrected ${correctedCount} student(s).`);
  } catch (e) {
    console.log('Migration note: Prometheus bonus update -', e.message);
  }

  // V94 FIX: Orpheus Word Cloud increased from 12 to 15 points (consistency with CER/Creative paths)
  try {
    db.run("UPDATE assignments_ref SET max_points = 15 WHERE myth_god = 'Orpheus' AND assignment_type = 'word_cloud' AND section = 'classical_creative'");
    db.run(`UPDATE grade_records SET points_possible = 15 WHERE assignment_id IN (SELECT assignment_id FROM assignments_ref WHERE myth_god = 'Orpheus' AND assignment_type = 'word_cloud' AND section = 'classical_creative')`);
    console.log('✅ Orpheus Word Cloud updated to 15 pts');
  } catch (e) {
    console.log('Migration note: Orpheus Word Cloud update -', e.message);
  }

  // V94 FIX: Backfill missing quiz grade_records from myth_quiz_attempts
  // Bug: submit-quiz was missing Orpheus mapping, so passed quizzes didn't create grade_records
  try {
    const portalToMythGod = {
      1: 'Pandora', 2: 'Phaethon', 3: 'Orpheus',
      4: 'Echo and Narcissus', 5: 'Icarus', 6: 'Eros and Psyche', 7: 'Constellations'
    };
    // Find all passed quiz attempts
    const passedAttempts = db.prepare(`
      SELECT student_id, portal_id, MAX(score) as best_score, MAX(total_questions) as total_q
      FROM myth_quiz_attempts
      WHERE passed = 1
      GROUP BY student_id, portal_id
    `).all();
    
    let backfilled = 0;
    for (const attempt of passedAttempts) {
      const mythGod = portalToMythGod[attempt.portal_id];
      if (!mythGod) continue;
      
      // Find the quiz assignment_id
      const quizAssignment = db.prepare(
        "SELECT assignment_id, max_points FROM assignments_ref WHERE section = 'classical' AND assignment_type = 'quiz' AND myth_god = ?"
      ).get(mythGod);
      if (!quizAssignment) continue;
      
      // Check if grade_record already exists
      const existing = db.prepare(
        'SELECT record_id FROM grade_records WHERE student_id = ? AND assignment_id = ?'
      ).get(attempt.student_id, quizAssignment.assignment_id);
      if (existing) continue;
      
      // Create the missing grade record
      const totalQ = attempt.total_q || 10;
      const pointsEarned = Math.round((attempt.best_score / totalQ) * quizAssignment.max_points);
      db.prepare(
        'INSERT INTO grade_records (student_id, assignment_id, points_earned, points_possible) VALUES (?, ?, ?, ?)'
      ).run(attempt.student_id, quizAssignment.assignment_id, pointsEarned, quizAssignment.max_points);
      backfilled++;
    }
    if (backfilled > 0) console.log(`✅ Backfilled ${backfilled} missing quiz grade record(s)`);
    else console.log('✅ Quiz grade backfill: no missing records found');
  } catch (e) {
    console.log('Migration note: Quiz grade backfill -', e.message);
  }

  // V95: Replace Echo & Narcissus (portal 4) and Eros & Psyche (portal 6) quizzes with Verbal Reasoning v2 format
  try {
    const echoAnalogies = db.exec("SELECT COUNT(*) FROM myth_quiz_questions WHERE portal_id = 4 AND question_type = 'analogy'");
    const echoAnalogyCount = echoAnalogies[0] ? echoAnalogies[0].values[0][0] : 0;
    
    if (echoAnalogyCount === 0) {
      console.log('📝 V95: Migrating Echo & Eros quizzes to Verbal Reasoning v2...');
      db.run('DELETE FROM myth_quiz_questions WHERE portal_id = 4');
      db.run('DELETE FROM myth_quiz_questions WHERE portal_id = 6');
      
      // Detect column names (live DB may use answer_a vs option_a)
      let colA = 'option_a', colB = 'option_b', colC = 'option_c', colD = 'option_d';
      try {
        const tableInfo = db.exec("PRAGMA table_info(myth_quiz_questions)");
        const colNames = tableInfo[0] ? tableInfo[0].values.map(r => r[1]) : [];
        if (colNames.includes('answer_a')) {
          colA = 'answer_a'; colB = 'answer_b'; colC = 'answer_c'; colD = 'answer_d';
        }
      } catch(e) {}

      const echoPassage = "Echo had once been the most talkative of all the mountain nymphs, her voice ringing through the valleys like a bell. But Hera, queen of the gods, had discovered Echo\u2019s trick \u2014 the nymph had been distracting her with endless chatter while Zeus slipped away. \u201cSince you love words so much,\u201d Hera said coldly, \u201cyou shall keep them \u2014 but only the words of others.\u201d From that day forward, Echo could only catch the tail end of what others spoke and hurl it back, her own thoughts trapped forever behind her lips. When she found Narcissus in the forest, she ached to tell him how beautiful he was, but all she could do was repeat his own words back to him like a living mirror.";

      const erosPassage = "Psyche\u2019s sisters returned to the palace a second time, their voices sweet but their intentions sharp. \u201cHave you seen your husband\u2019s face yet?\u201d they asked, knowing the answer. \u201cWhat kind of husband hides himself in darkness? Surely he must be a monster \u2014 why else would he forbid you from looking at him?\u201d Night after night, Psyche had lain beside someone who was gentle and kind, whose voice made her feel safe. But her sisters\u2019 words planted a seed she could not ignore. That evening, after Eros had fallen asleep, Psyche lit an oil lamp and held it above the bed. What she saw was no monster \u2014 it was the most beautiful face she had ever seen. A drop of hot oil fell from the lamp onto his shoulder, and Eros awoke. The look in his eyes was not anger. It was heartbreak.";

      const echoQuestions = [
        [4, 'ECHO : REPEAT :: NARCISSUS : ____________', 'Stare', 'Run', 'Speak', 'Hide', 'a', 'analogy', null, null],
        [4, 'CURSED : BLESSED :: SILENCE : ____________', 'Loneliness', 'Speech', 'Sadness', 'Punishment', 'b', 'analogy', null, null],
        [4, 'CURSE : SILENCE :: VANITY : ____________', 'Beauty', 'Kindness', 'Death', 'Strength', 'c', 'analogy', null, null],
        [4, 'REFLECTION : POOL :: ECHO : ____________', 'Forest', 'Mountain', 'Cave', 'River', 'c', 'analogy', null, null],
        [4, 'Based on the passage, why does the author say Echo could only "catch the tail end of what others spoke"?', 'Echo was hard of hearing and missed the beginning of sentences', "Hera\u2019s curse took away Echo\u2019s ability to form her own words, leaving her only able to repeat", 'Echo was too shy to speak first in any conversation', 'The other nymphs spoke too quickly for Echo to understand', 'b', 'comprehension', echoPassage, 4],
        [4, 'The passage describes Echo as "a living mirror." This comparison most likely suggests that ____________.', 'Echo could only reflect back what Narcissus said, just as a mirror reflects an image', 'Echo was as beautiful as Narcissus', "Echo was made of glass by Hera\u2019s curse", 'Echo and Narcissus were exactly alike', 'a', 'comprehension', null, 4],
        [4, 'The author includes the detail about Hera saying "Since you love words so much, you shall keep them" to show that ____________.', 'Hera was generous and gave Echo a gift', "Hera\u2019s punishment was cruelly ironic, twisting Echo\u2019s greatest strength into her curse", 'Hera wanted Echo to become a better listener', "Hera was impressed by Echo\u2019s clever speaking", 'b', 'comprehension', null, 4],
        [4, 'Narcissus was so __________ by his own reflection that he could not look away, even to eat or drink.', 'frightened', 'captivated', 'confused', 'amused', 'b', 'sentence_completion', null, null],
        [4, "Echo\u2019s punishment was especially cruel because it took away the very thing she __________ most.", 'feared', 'treasured', 'ignored', 'hated', 'b', 'sentence_completion', null, null],
        [4, 'The myth of Echo and Narcissus warns that __________ can destroy even the most beautiful things.', 'jealousy', 'self-obsession', 'loneliness', 'silence', 'b', 'sentence_completion', null, null],
      ];

      const erosQuestions = [
        [6, 'EROS : WINGS :: PSYCHE : ____________', 'Lamp', 'Sword', 'Crown', 'Ring', 'a', 'analogy', null, null],
        [6, 'VISIBLE : HIDDEN :: TRUST : ____________', 'Honesty', 'Suspicion', 'Loyalty', 'Courage', 'b', 'analogy', null, null],
        [6, 'PSYCHE : EROS :: STUDENT : ____________', 'Classroom', 'Teacher', 'Homework', 'School', 'b', 'analogy', null, null],
        [6, 'JEALOUSY : APHRODITE :: CURIOSITY : ____________', 'Eros', 'Zeus', 'Psyche', 'Hermes', 'c', 'analogy', null, null],
        [6, "Based on the passage, what is the real reason Psyche\u2019s sisters encourage her to look at her husband?", 'They are worried about her safety', 'They want to help her understand her husband better', 'Their intentions are harmful even though their words sound caring', 'They believe her husband is truly a monster', 'c', 'comprehension', erosPassage, 6],
        [6, "The passage says Psyche\u2019s sisters\u2019 words \u201cplanted a seed she could not ignore.\u201d What does this phrase mean?", 'Her sisters gave her a gift from their garden', 'They put an idea in her mind that slowly grew into action', 'Psyche started a garden to distract herself from worry', 'Her sisters taught her how to grow plants in the palace', 'b', 'comprehension', null, 6],
        [6, "The passage ends by saying the look in Eros\u2019s eyes \u201cwas not anger. It was heartbreak.\u201d What does this tell us about how Eros feels?", 'He is afraid of Psyche and wants to escape', 'He is hurt that Psyche did not trust him enough', 'He is angry but trying to hide it', "He feels sorry for Psyche\u2019s sisters", 'b', 'comprehension', null, 6],
        [6, "Aphrodite was so __________ of Psyche\u2019s beauty that she ordered her own son to make Psyche fall in love with the ugliest creature alive.", 'proud', 'jealous', 'frightened', 'confused', 'b', 'sentence_completion', null, null],
        [6, 'Although Psyche could not see Eros, she grew to love him because of his __________ and the way he treated her.', 'wealth', 'appearance', 'kindness', 'power', 'c', 'sentence_completion', null, null],
        [6, 'The myth of Eros and Psyche teaches that real love requires __________ even when you do not have all the answers.', 'perfection', 'trust', 'silence', 'speed', 'b', 'sentence_completion', null, null],
      ];

      const allNew = [...echoQuestions, ...erosQuestions];
      allNew.forEach(q => {
        db.run(`INSERT INTO myth_quiz_questions (portal_id, question_text, ${colA}, ${colB}, ${colC}, ${colD}, correct_answer, question_type, passage_text, passage_group)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, q);
      });
      console.log('\u2705 V95: Replaced Echo & Narcissus (10) and Eros & Psyche (10) quizzes with Verbal Reasoning v2');
    } else {
      console.log('\u2705 V95: Echo/Eros quizzes already in new format');
    }
  } catch (e) {
    console.log('Migration note: V95 quiz upgrade -', e.message);
  }

  // V96: Replace Echo & Narcissus analogies with simplified synonym/antonym/cause-effect/part-whole set
  try {
    // Detect by checking if old first analogy still exists
    let colA = 'option_a', colB = 'option_b', colC = 'option_c', colD = 'option_d';
    try {
      const tableInfo = db.exec("PRAGMA table_info(myth_quiz_questions)");
      const colNames = tableInfo[0] ? tableInfo[0].values.map(r => r[1]) : [];
      if (colNames.includes('answer_a')) {
        colA = 'answer_a'; colB = 'answer_b'; colC = 'answer_c'; colD = 'answer_d';
      }
    } catch(e) {}

    const oldCheck = db.exec("SELECT COUNT(*) FROM myth_quiz_questions WHERE portal_id = 4 AND question_text LIKE '%ECHO : VOICE :: SHADOW%'");
    const hasOld = oldCheck[0] ? oldCheck[0].values[0][0] : 0;

    if (hasOld > 0) {
      console.log('📝 V96: Replacing Echo analogy questions with simplified set...');
      // Delete only the 4 old analogies
      db.run("DELETE FROM myth_quiz_questions WHERE portal_id = 4 AND question_type = 'analogy'");

      // Insert 4 new analogies
      const newAnalogies = [
        [4, 'ECHO : REPEAT :: NARCISSUS : ____________', 'Stare', 'Run', 'Speak', 'Hide', 'a', 'analogy', null, null],
        [4, 'CURSED : BLESSED :: SILENCE : ____________', 'Loneliness', 'Speech', 'Sadness', 'Punishment', 'b', 'analogy', null, null],
        [4, 'CURSE : SILENCE :: VANITY : ____________', 'Beauty', 'Kindness', 'Death', 'Strength', 'c', 'analogy', null, null],
        [4, 'REFLECTION : POOL :: ECHO : ____________', 'Forest', 'Mountain', 'Cave', 'River', 'c', 'analogy', null, null],
      ];
      newAnalogies.forEach(q => {
        db.run(`INSERT INTO myth_quiz_questions (portal_id, question_text, ${colA}, ${colB}, ${colC}, ${colD}, correct_answer, question_type, passage_text, passage_group) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, q);
      });
      console.log('\u2705 V96: Echo analogies replaced (4 questions)');
    } else {
      console.log('\u2705 V96: Echo analogies already updated');
    }
  } catch (e) {
    console.log('Migration note: V96 Echo analogy update -', e.message);
  }

  // ==================== END MIGRATIONS ====================
  // ==================== END MIGRATIONS ====================

  // V97: Myth Portal Side Quests + Alliance Scrolls
  // Phase 1 — adds new columns and tables for game-link side quests and scroll system.
  // All ALTER TABLE statements use safe ADD COLUMN with defaults — existing rows unaffected.

  // --- side_quests_ref: add quest_type and game_url columns ---
  try {
    const sqrCols = db.exec('PRAGMA table_info(side_quests_ref)');
    const sqrColNames = sqrCols[0] ? sqrCols[0].values.map(r => r[1]) : [];
    if (!sqrColNames.includes('quest_type')) {
      db.run("ALTER TABLE side_quests_ref ADD COLUMN quest_type TEXT DEFAULT 'google_form'");
      console.log('  V97: Added quest_type to side_quests_ref');
    }
    if (!sqrColNames.includes('game_url')) {
      db.run('ALTER TABLE side_quests_ref ADD COLUMN game_url TEXT DEFAULT NULL');
      console.log('  V97: Added game_url to side_quests_ref');
    }
    if (!sqrColNames.includes('unlock_trigger_ref')) {
      db.run('ALTER TABLE side_quests_ref ADD COLUMN unlock_trigger_ref TEXT DEFAULT NULL');
      console.log('  V97: Added unlock_trigger_ref to side_quests_ref');
    }
    if (!sqrColNames.includes('portal_id_ref')) {
      db.run('ALTER TABLE side_quests_ref ADD COLUMN portal_id_ref INTEGER DEFAULT NULL');
      console.log('  V97: Added portal_id_ref to side_quests_ref');
    }
    console.log('✅ V97: side_quests_ref columns verified');
  } catch (e) {
    console.log('Migration note: V97 side_quests_ref columns -', e.message);
  }

  // --- side_quest_completions: add completion_source and completed_at_timestamp ---
  try {
    const sqcCols2 = db.exec('PRAGMA table_info(side_quest_completions)');
    const sqcColNames2 = sqcCols2[0] ? sqcCols2[0].values.map(r => r[1]) : [];
    if (!sqcColNames2.includes('completion_source')) {
      db.run("ALTER TABLE side_quest_completions ADD COLUMN completion_source TEXT DEFAULT 'teacher_approval'");
      console.log('  V97: Added completion_source to side_quest_completions');
    }
    if (!sqcColNames2.includes('completed_at_timestamp')) {
      db.run('ALTER TABLE side_quest_completions ADD COLUMN completed_at_timestamp INTEGER DEFAULT NULL');
      console.log('  V97: Added completed_at_timestamp to side_quest_completions');
    }
    console.log('✅ V97: side_quest_completions columns verified');
  } catch (e) {
    console.log('Migration note: V97 side_quest_completions columns -', e.message);
  }

  // --- New table: side_quest_availability (per-student unlock tracking for game-link quests) ---
  try {
    db.run(`
      CREATE TABLE IF NOT EXISTS side_quest_availability (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER NOT NULL,
        quest_id INTEGER NOT NULL,
        status TEXT DEFAULT 'locked',
        unlocked_at INTEGER DEFAULT NULL,
        completed_at INTEGER DEFAULT NULL,
        FOREIGN KEY (student_id) REFERENCES students(student_id),
        FOREIGN KEY (quest_id) REFERENCES side_quests_ref(quest_id),
        UNIQUE(student_id, quest_id)
      )
    `);
    console.log('✅ V97: side_quest_availability table ready');
  } catch (e) {
    console.log('Migration note: V97 side_quest_availability -', e.message);
  }

  // --- New table: alliance_scrolls ---
  try {
    db.run(`
      CREATE TABLE IF NOT EXISTS alliance_scrolls (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        alliance_id INTEGER NOT NULL,
        scroll_type TEXT NOT NULL,
        earned_at INTEGER NOT NULL,
        played_at INTEGER DEFAULT NULL,
        triggered TEXT DEFAULT NULL,
        fate_id INTEGER DEFAULT NULL,
        FOREIGN KEY (alliance_id) REFERENCES alliances(alliance_id)
      )
    `);
    console.log('✅ V97: alliance_scrolls table ready');
  } catch (e) {
    console.log('Migration note: V97 alliance_scrolls -', e.message);
  }

  // --- Seed the three game-link side quests (idempotent — checks by quest_name) ---
  try {
    const gameQuests = [
      {
        quest_name: "Orpheus's Descent",
        god_associated: 'Orpheus',
        description: "Orpheus journeys into the Underworld to rescue Eurydice. Guide him through the darkness — but can you resist looking back?",
        reward_type: 'scroll',
        reward_name: "Orpheus's Bargain",
        reward_description: 'When played before a Fate spin, halves any negative fate outcome.',
        game_url: '/orpheus_game.html',
        icon: '🎵',
        quest_type: 'game_link',
        unlock_trigger_ref: 'Orpheus Quiz',
        portal_id_ref: 3
      },
      {
        quest_name: "Echo's Lament",
        god_associated: 'Echo and Narcissus',
        description: "Echo can only repeat the words of others. Help her survive the cruelest fate of all — to love someone who cannot love back.",
        reward_type: 'scroll',
        reward_name: "Echo's Reflection",
        reward_description: 'When played before a Fate spin, redirects a steal or give fate — stolen points go upward on the leaderboard instead.',
        game_url: '/echo_lament.html',
        icon: '🌊',
        quest_type: 'game_link',
        unlock_trigger_ref: 'Echo and Narcissus Quiz',
        portal_id_ref: 4
      },
      {
        quest_name: "Trials of Psyche",
        god_associated: 'Eros and Psyche',
        description: "Psyche must complete four impossible tasks to prove her worth to Aphrodite. Face the trials and earn the gods' blessing.",
        reward_type: 'scroll',
        reward_name: "Psyche's Lantern",
        reward_description: 'When played before a Fate spin, doubles any positive fate outcome. No protection against negative fates.',
        game_url: '/psyche_trials.html',
        icon: '🕯️',
        quest_type: 'game_link',
        unlock_trigger_ref: 'Eros and Psyche Quiz',
        portal_id_ref: 6
      }
    ];

    for (const q of gameQuests) {
      const existing = db.exec(
        `SELECT quest_id FROM side_quests_ref WHERE quest_name = '${q.quest_name.replace(/'/g, "''")}'`
      );
      if (!existing[0] || existing[0].values.length === 0) {
        db.run(
          `INSERT INTO side_quests_ref
            (quest_name, god_associated, description, reward_type, reward_name, reward_description,
             form_url, icon, age, quest_type, game_url, unlock_trigger_ref, portal_id_ref)
           VALUES (?, ?, ?, ?, ?, ?, NULL, ?, 'Classical', ?, ?, ?, ?)`,
          [q.quest_name, q.god_associated, q.description, q.reward_type, q.reward_name,
           q.reward_description, q.icon, q.quest_type, q.game_url, q.unlock_trigger_ref, q.portal_id_ref]
        );
        console.log(`  V97: Seeded game quest — ${q.quest_name}`);
      } else {
        // Update game_url, quest_type, unlock_trigger_ref, portal_id_ref in case they changed
        db.run(
          `UPDATE side_quests_ref SET
             quest_type = ?, game_url = ?, unlock_trigger_ref = ?, portal_id_ref = ?
           WHERE quest_name = ?`,
          [q.quest_type, q.game_url, q.unlock_trigger_ref, q.portal_id_ref, q.quest_name]
        );
        console.log(`  V97: Verified game quest — ${q.quest_name}`);
      }
    }
    console.log('✅ V97: Game-link side quests seeded');
  } catch (e) {
    console.log('Migration note: V97 game quest seeding -', e.message);
  }

  // ==================== V98: VOYAGE LOG COMPLETIONS ====================
  try {
    db.run(`
      CREATE TABLE IF NOT EXISTS voyage_log_completions (
        completion_id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_name TEXT NOT NULL,
        class_period TEXT NOT NULL,
        alliance_name TEXT,
        crew_code TEXT,
        rank_tier TEXT,
        total_score INTEGER DEFAULT 0,
        stop_scores TEXT DEFAULT '{}',
        medea_response TEXT,
        completed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        override_by_teacher INTEGER DEFAULT 0
      )
    `);
    console.log('✅ V98: voyage_log_completions table ready');
  } catch (e) {
    console.log('Migration note: V98 voyage_log_completions -', e.message);
  }

  // ==================== V98b: VOYAGE LOG UNLOCKS (per-period teacher control) ====================
  try {
    db.run(`
      CREATE TABLE IF NOT EXISTS voyage_log_unlocks (
        class_period TEXT PRIMARY KEY,
        unlocked_up_to INTEGER DEFAULT -1
      )
    `);
    // Seed rows for each period if they don't exist
    ['1st','2nd','3rd','4th','Test'].forEach(p => {
      db.run(`INSERT OR IGNORE INTO voyage_log_unlocks (class_period, unlocked_up_to) VALUES (?, -1)`, [p]);
    });
    console.log('✅ V98b: voyage_log_unlocks table ready');
  } catch (e) {
    console.log('Migration note: V98b voyage_log_unlocks -', e.message);
  }

  // ==================== V98c: VOYAGE LOG PROGRESS (save/resume across sessions) ====================
  try {
    db.run(`
      CREATE TABLE IF NOT EXISTS voyage_log_progress (
        student_name TEXT NOT NULL,
        class_period TEXT NOT NULL,
        state_json TEXT NOT NULL,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (student_name, class_period)
      )
    `);
    console.log('✅ V98c: voyage_log_progress table ready');
  } catch (e) {
    console.log('Migration note: V98c voyage_log_progress -', e.message);
  }

  // V98: Add voyage log columns to students table
  try {
    db.run("ALTER TABLE students ADD COLUMN voyage_log_completed INTEGER DEFAULT 0");
  } catch(e) {}
  try {
    db.run("ALTER TABLE students ADD COLUMN voyage_crew_code TEXT DEFAULT NULL");
  } catch(e) {}
  try {
    db.run("ALTER TABLE students ADD COLUMN voyage_rank_tier TEXT DEFAULT NULL");
  } catch(e) {}
  try {
    db.run("ALTER TABLE students ADD COLUMN voyage_lore_bonus INTEGER DEFAULT 0");
  } catch(e) {}
  try {
    db.run("ALTER TABLE students ADD COLUMN voyage_drachma_bonus INTEGER DEFAULT 0");
  } catch(e) {}
  try {
    db.run("ALTER TABLE students ADD COLUMN voyage_hera_start INTEGER DEFAULT 10");
  } catch(e) {}
  try {
    db.run("ALTER TABLE students ADD COLUMN voyage_guide_unlocked INTEGER DEFAULT 0");
  } catch(e) {}
  console.log('✅ V98: Voyage log student columns ready');

  // ==================== V99: HEROIC AGE CHAPTER PROGRESS ====================
  try {
    db.run(`
      CREATE TABLE IF NOT EXISTS heroic_progress (
        progress_id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER NOT NULL,
        chapter INTEGER NOT NULL,
        waypoint TEXT NOT NULL,
        state_json TEXT NOT NULL,
        honor_score INTEGER DEFAULT 0,
        drachma_balance INTEGER DEFAULT 0,
        equipment_tier INTEGER DEFAULT 1,
        completed INTEGER DEFAULT 0,
        completed_at DATETIME,
        locked INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (student_id) REFERENCES students(student_id),
        UNIQUE(student_id, chapter)
      )
    `);
    console.log('✅ V99: heroic_progress table ready');
  } catch(e) {
    console.log('Migration note: V99 heroic_progress -', e.message);
  }

  try {
    db.run(`
      CREATE TABLE IF NOT EXISTS heroic_choices (
        choice_id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER NOT NULL,
        chapter INTEGER NOT NULL,
        choice_key TEXT NOT NULL,
        choice_value TEXT NOT NULL,
        text_response TEXT,
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (student_id) REFERENCES students(student_id)
      )
    `);
    console.log('✅ V99: heroic_choices table ready');
  } catch(e) {
    console.log('Migration note: V99 heroic_choices -', e.message);
  }

  // ── REVENGE OF THE GODS migrations ──────────────────────────────────────
  try {
    db.run(`CREATE TABLE IF NOT EXISTS olympus_race_state (
      state_id             INTEGER PRIMARY KEY AUTOINCREMENT,
      alliance_id          INTEGER NOT NULL,
      period               TEXT NOT NULL,
      version              TEXT NOT NULL DEFAULT 'A',
      current_round        INTEGER NOT NULL DEFAULT 0,
      current_phase        TEXT NOT NULL DEFAULT 'opening',
      secret_words         TEXT,
      god_test_results     TEXT,
      phoenix_feather_used INTEGER NOT NULL DEFAULT 0,
      hades_visits         INTEGER NOT NULL DEFAULT 0,
      ghost_runner_mode    INTEGER NOT NULL DEFAULT 0,
      finish_order         INTEGER,
      interrupt_active     TEXT,
      started_at           DATETIME DEFAULT CURRENT_TIMESTAMP,
      finished_at          DATETIME,
      UNIQUE(alliance_id)
    )`);
    console.log('✅ olympus_race_state ready');
  } catch(e) { console.log('Migration note: olympus_race_state -', e.message); }

  // Migration: add present_members column if not yet present
  try {
    db.exec("SELECT present_members FROM olympus_race_state LIMIT 0");
  } catch(e) {
    try {
      db.run("ALTER TABLE olympus_race_state ADD COLUMN present_members TEXT DEFAULT NULL");
      console.log('✅ Migration: added present_members to olympus_race_state');
    } catch(alterErr) {
      console.log('Migration note: present_members -', alterErr.message);
    }
  }

  // Migration: add combat_ready_flags column (JSON array of student_ids who clicked ready)
  try {
    db.exec("SELECT combat_ready_flags FROM olympus_race_state LIMIT 0");
  } catch(e) {
    try {
      db.run("ALTER TABLE olympus_race_state ADD COLUMN combat_ready_flags TEXT DEFAULT NULL");
      console.log('✅ Migration: added combat_ready_flags to olympus_race_state');
    } catch(alterErr) {
      console.log('Migration note: combat_ready_flags -', alterErr.message);
    }
  }

  // Migration: add combat_result column (JSON blob of resolved combat outcome)
  try {
    db.exec("SELECT combat_result FROM olympus_race_state LIMIT 0");
  } catch(e) {
    try {
      db.run("ALTER TABLE olympus_race_state ADD COLUMN combat_result TEXT DEFAULT NULL");
      console.log('✅ Migration: added combat_result to olympus_race_state');
    } catch(alterErr) {
      console.log('Migration note: combat_result -', alterErr.message);
    }
  }

  try {
    db.run(`CREATE TABLE IF NOT EXISTS olympus_path_locks (
      lock_id        INTEGER PRIMARY KEY AUTOINCREMENT,
      period         TEXT NOT NULL,
      version        TEXT NOT NULL DEFAULT 'A',
      round_number   INTEGER NOT NULL,
      path_index     INTEGER NOT NULL,
      alliance_id    INTEGER NOT NULL,
      alliance_name  TEXT NOT NULL,
      claimed_at     DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(period, version, round_number, path_index)
    )`);
    console.log('✅ olympus_path_locks ready');
  } catch(e) { console.log('Migration note: olympus_path_locks -', e.message); }

  // ── olympus_period_versions ──────────────────────────────────────────────
  // Per-period mapping of class_period → version ('A' or 'B'). Teacher can
  // toggle a period's version via the Revenge of the Gods modal. Toggling
  // affects only NEW races; in-progress race_state rows keep whatever
  // version was stamped on them at INSERT time.
  try {
    db.run(`CREATE TABLE IF NOT EXISTS olympus_period_versions (
      class_period   TEXT PRIMARY KEY,
      version        TEXT NOT NULL DEFAULT 'A',
      updated_at     DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    // Seed initial mapping. INSERT OR IGNORE preserves any teacher edits
    // that have already happened across deploys.
    const olympusVersionSeeds = [
      ['1st',  'A'],
      ['2nd',  'A'],
      ['3rd',  'B'],
      ['4th',  'B'],
      ['Test', 'A']
    ];
    for (const [p, v] of olympusVersionSeeds) {
      db.run(
        `INSERT OR IGNORE INTO olympus_period_versions (class_period, version) VALUES (?, ?)`,
        [p, v]
      );
    }
    console.log('✅ olympus_period_versions ready');
  } catch(e) { console.log('Migration note: olympus_period_versions -', e.message); }

  // Defensive: stamp any pre-existing race_state rows for 3rd/4th period as
  // version 'B' if they have not yet started (current_round = 0). Mid-game
  // rows stay on whatever version they already have so we never break a
  // game in progress.
  try {
    db.run(`UPDATE olympus_race_state
            SET version = 'B'
            WHERE period IN ('3rd', '4th')
              AND current_round = 0
              AND version = 'A'`);
    console.log('✅ olympus_race_state version backfill (3rd/4th → B for un-started rows)');
  } catch(e) { console.log('Migration note: olympus version backfill -', e.message); }

  try {
    db.run(`CREATE TABLE IF NOT EXISTS olympus_votes (
      vote_id        INTEGER PRIMARY KEY AUTOINCREMENT,
      alliance_id    INTEGER NOT NULL,
      student_id     INTEGER NOT NULL,
      round_number   INTEGER NOT NULL,
      vote_type      TEXT NOT NULL,
      vote_value     TEXT NOT NULL,
      voted_at       DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(alliance_id, student_id, round_number, vote_type)
    )`);
    console.log('✅ olympus_votes ready');
  } catch(e) { console.log('Migration note: olympus_votes -', e.message); }

  try {
    db.run(`CREATE TABLE IF NOT EXISTS olympus_combat_log (
      log_id              INTEGER PRIMARY KEY AUTOINCREMENT,
      alliance_id         INTEGER NOT NULL,
      round_number        INTEGER NOT NULL,
      god_name            TEXT NOT NULL,
      attack_value        INTEGER NOT NULL,
      points_before       INTEGER NOT NULL,
      points_deducted     INTEGER NOT NULL,
      points_after        INTEGER NOT NULL,
      phoenix_triggered   INTEGER NOT NULL DEFAULT 0,
      hades_triggered     INTEGER NOT NULL DEFAULT 0,
      logged_at           DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    console.log('✅ olympus_combat_log ready');
  } catch(e) { console.log('Migration note: olympus_combat_log -', e.message); }

  try {
    db.run(`CREATE TABLE IF NOT EXISTS olympus_medea_choices (
      choice_id  INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      alliance_id INTEGER NOT NULL,
      period     TEXT NOT NULL,
      version    TEXT NOT NULL DEFAULT 'A',
      choice     TEXT NOT NULL,
      chosen_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(student_id)
    )`);
    console.log('✅ olympus_medea_choices ready');
  } catch(e) { console.log('Migration note: olympus_medea_choices -', e.message); }
  try {
    db.run(`CREATE TABLE IF NOT EXISTS olympus_hints (
      hint_id      INTEGER PRIMARY KEY AUTOINCREMENT,
      alliance_id  INTEGER NOT NULL,
      round_number INTEGER NOT NULL,
      hint_type    TEXT NOT NULL,
      drachma_cost INTEGER NOT NULL DEFAULT 120,
      purchased_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(alliance_id, round_number, hint_type)
    )`);
    console.log('✅ olympus_hints ready');
  } catch(e) { console.log('Migration note: olympus_hints -', e.message); }

  try {
    db.run(`CREATE TABLE IF NOT EXISTS olympus_gate_attempts (
      attempt_id   INTEGER PRIMARY KEY AUTOINCREMENT,
      alliance_id  INTEGER NOT NULL,
      round_number INTEGER NOT NULL,
      attempts     INTEGER NOT NULL DEFAULT 0,
      UNIQUE(alliance_id, round_number)
    )`);
    console.log('✅ olympus_gate_attempts ready');
  } catch(e) { console.log('Migration note: olympus_gate_attempts -', e.message); }

  // ── END REVENGE OF THE GODS migrations ──────────────────────────────────

  // Always run Classical seeding — it has its own internal guards
  // This must be ABOVE the early return so it runs even when Archaic data exists
  seedClassicalData();
  
  // Always run badge seeding — has its own internal guard
  seedBadges();

  // Trade System retired (Nov 2026): hide the Trader badges so they no longer
  // appear in the Hall of Honor or count toward "Legend" (earn all badges).
  // Students who already earned one keep it in student_badges.
  try {
    db.run("UPDATE badges_ref SET is_active = 0 WHERE badge_id IN ('honor_trader', 'class_trader')");
  } catch (e) { console.log('Migration note: retire trader badges -', e.message); }

  if (buildingsExist && choicesExist && sideQuestsExist) {
    console.log('✅ Database already fully seeded');
    return;
  }
  
  // Seed buildings if needed
  if (!buildingsExist) {
    console.log('📦 Seeding buildings...');
    // Format: [name, cost, prereq_id, god, requires_god_assignment, max_per_alliance, age, battle_bonus, point_bonus, active_hours, cooldown_hours, always_active, required_for_age, description]
    const buildings = [
      // Town Center - 175 pts, requires Prometheus + Zeus grades, REQUIRED for Classical
      ['Town Center', 175, null, 'Zeus', 0, 1, 'Archaic', 0, 0, 0, 0, 0, 1, 'Central hub for civilization. Requires Prometheus & Zeus assignments completed. Required for Classical Age.'],
      // Library - 80 pts, +8%, requires Athena Bonus, REQUIRED for Classical
      ['Library', 80, 1, 'Athena', 1, 1, 'Archaic', 0, 0.08, 48, 72, 0, 1, 'Houses knowledge. +8% point bonus when active. Requires Athena Bonus. Required for Classical Age.'],
      // House - 40 pts, +3% each, max 4, just points, REQUIRED for Classical (at least 1)
      ['House', 40, 1, 'Hestia', 0, 4, 'Archaic', 0, 0.03, 48, 24, 0, 1, 'Population growth. +3% point bonus per house when active. Maximum 4. Required for Classical Age.'],
      // Wooden Wall - 80 pts, battle only, requires Ares Bonus, REQUIRED for Classical
      ['Wooden Wall', 80, 1, 'Ares', 1, 1, 'Archaic', 50, 0, 0, 0, 1, 1, 'Defensive structure. +50 battle bonus. Always active. Requires Ares Bonus. Required for Classical Age.'],
      // Stone Wall - 150 pts, battle only, NOT required
      ['Stone Wall', 150, 4, 'Ares', 0, 1, 'Archaic', 100, 0, 0, 0, 1, 0, 'Enhanced defense. +100 battle bonus. Always active. Replaces Wooden Wall bonus.'],
      // Dock - 50 pts, +6%, requires Poseidon Bonus, REQUIRED for Classical
      ['Dock', 50, 2, 'Poseidon', 1, 1, 'Archaic', 0, 0.06, 48, 48, 0, 1, 'Coastal trade hub. +6% point bonus when active. Requires Poseidon Bonus. Required for Classical Age.'],
      // Granary - 30 pts, requires Demeter Side Quest, reduces negative Fate outcomes
      ['Granary', 30, 2, 'Demeter', 1, 1, 'Archaic', 0, 0, 0, 0, 0, 0, 'Food storage. Reduces negative Fate outcomes by 30%. Requires Demeter Side Quest.'],
      // Storehouse - 30 pts, +4%, requires Library, NOT required
      ['Storehouse', 30, 2, 'Apollo', 0, 1, 'Archaic', 0, 0.04, 48, 48, 0, 0, 'Resource storage. +4% point bonus when active. Requires Library.'],
      // Fishing Ship - 50 pts, +10%, requires Dock, REQUIRED for Classical
      ['Fishing Ship', 50, 6, 'Poseidon', 0, 1, 'Archaic', 0, 0.10, 24, 12, 0, 1, 'Maritime gathering. +10% point bonus when active. Requires Dock. Required for Classical Age.']
    ];

    buildings.forEach(b => {
      db.run(`INSERT INTO buildings_ref (building_name, cost_points, prerequisite_building_id, god_associated, requires_god_assignment, max_per_alliance, age_available, battle_bonus, point_bonus, active_duration_hours, cooldown_hours, always_active, required_for_age, description) 
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, b);
    });
    console.log('✅ Buildings seeded');
    
    // Seed technologies
    console.log('⚙️  Seeding technologies...');
    const technologies = [
      ['Olympic Parentage', 'earning_multiplier', 0.10, null, 'Complete Zeus extra credit', 'Zeus', 'Archaic', 'Increases defense by +10%'],
      ['Lord of Horses', 'earning_multiplier', 0.10, null, 'Complete Poseidon extra credit', 'Poseidon', 'Archaic', 'Increases attack/earning by +10%'],
      ['Vaults of Erebus', 'earning_multiplier', 0.15, 'membean', 'Complete Hades quiz and map', 'Hades', 'Archaic', 'Increases Membean scores by +15%'],
      ['Pickaxe', 'earning_multiplier', 0.03, null, 'Complete Hephaestus side quest', 'Hephaestus', 'Archaic', 'Improves gold gather rate by +3%'],
      ['Handaxe', 'earning_multiplier', 0.03, null, 'Complete Artemis side quest', 'Artemis', 'Archaic', 'Increases wood gather rate by +3%'],
      ['Hunting Dogs', 'earning_multiplier', 0.03, null, 'Build Storehouse', 'Artemis', 'Archaic', 'Increases hunting rate by +3%'],
      ['Husbandry', 'earning_multiplier', 0.03, null, 'Build Granary', 'Hermes', 'Archaic', 'Increases food production by +3%']
    ];

    technologies.forEach(t => {
      db.run(`INSERT INTO technologies_ref (tech_name, bonus_type, bonus_value, specific_assignment_type, cost_description, god_associated, age_available, description) 
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, t);
    });
    console.log('✅ Technologies seeded');

    // Seed Side Quests (if not already seeded)
    if (!sideQuestsExist) {
      console.log('🗺️  Seeding side quests...');
      const sideQuests = [
        // Format: [quest_name, god_associated, description, reward_type, reward_name, reward_description, form_url, icon]
        ['The Ring of Many', 'Hephaestus', 'A powerful ring forged by Hephaestus has fallen from the heavens. Return it to the gods and prove your worth.', 'technology', 'Pickaxe', '-10% cost on all building purchases', 'https://docs.google.com/forms/d/1GmU7Etpre0In5GXWcEy-Xlbsae5PdsW_0DcHlq0g-6s/viewform', '🔨'],
        ['Panacea\'s Remedy', 'Artemis', 'One of Artemis\' nymphs has been injured by Echidna. Journey to find Panacea\'s remedy to save her.', 'technology', 'Handaxe', '+5% on all points earned', 'https://docs.google.com/forms/d/1sxZVm3NP5w5mn1zGg1I2CsaT2cFUIh0eBjPricwXWmQ/viewform', '🏹'],
        ['The Three Seeds', 'Demeter', 'When Hades stole Persephone, she dropped three seeds. Find them and return them to Demeter.', 'building_unlock', 'Granary', 'Unlocks Granary building (-30% negative Fate outcomes)', 'https://docs.google.com/forms/d/1RfocW-Bzl-ajEaaOgPzIcFR-RueCe1S6qjCk32bGd-w/viewform', '🌾']
      ];

      sideQuests.forEach(sq => {
        db.run(`INSERT INTO side_quests_ref (quest_name, god_associated, description, reward_type, reward_name, reward_description, form_url, icon) 
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, sq);
      });
      console.log('✅ Side quests seeded');
    }
    
    // Fix side quest icons for existing databases (emoji update)
    db.run("UPDATE side_quests_ref SET icon = '🔨' WHERE quest_name = 'The Ring of Many' AND icon != '🔨'");
    db.run("UPDATE side_quests_ref SET icon = '🏹' WHERE quest_name = 'Panacea''s Remedy' AND icon != '🏹'");

    // Seed Fates (20 Archaic Age fates) - MUST be in order 1-20 so fate_id = fate_number
    console.log('🎲 Seeding fates...');
    const fates = [
    // Fate 1: Aphrodite's Delight (POSITIVE)
    [1, "Aphrodite's Delight", 'choice', "Aphrodite is delighted by the harmony and evidence of love in your country. You are awarded for your unity and the remarkable beauty of your citizens.", 'Aphrodite', null, null, 0, 0, null, 0, null, null, null, null, 'Archaic'],
    // Fate 2: Apollo's Favor (POSITIVE)
    [2, "Apollo's Favor", 'choice', "Apollo is pleased by the skills your people show while playing the lyre, dancing and healing the sick. He directs the sun to shine on your country and your crops thrive.", 'Apollo', null, null, 0, 0, null, 0, null, null, null, null, 'Archaic'],
    // Fate 3: Ares' Displeasure (NEGATIVE)
    [3, "Ares' Displeasure", 'choice', "Ares is displeased with the cowardice of your warriors. He also noticed some treachery among your leaders.", 'Ares', null, null, 0, 0, null, 0, null, null, null, null, 'Archaic'],
    // Fate 4: Athena's Pride (POSITIVE)
    [4, "Athena's Pride", 'choice', "Athena is justly proud of the intellectual pursuits in your country, especially your scholars' work in vocabulary and reading.", 'Athena', null, null, 0, 0, null, 0, null, null, null, null, 'Archaic'],
    // Fate 5: Zeus's Thunderstorm (NEGATIVE)
    [5, "Zeus's Thunderstorm", 'choice', "Zeus sends thunderstorms to extinguish your fires. Your village must weather the storm!", 'Zeus', null, null, 0, 0, null, 0, null, null, null, null, 'Archaic'],
    // Fate 6: Artemis' Sadness (NEGATIVE)
    [6, "Artemis' Sadness", 'choice', "Artemis is saddened by the poor care you have given your forests and animals.", 'Artemis', null, null, 0, 0, null, 0, null, null, null, null, 'Archaic'],
    // Fate 7: Demeter's Gratitude (POSITIVE)
    [7, "Demeter's Gratitude", 'choice', "Demeter is gratified by your country's diligence in tilling the soil and tending to the fields.", 'Demeter', null, null, 0, 0, null, 0, null, null, null, null, 'Archaic'],
    // Fate 8: Taraxippus Ghost (BATTLE)
    [8, "Taraxippus Ghost", 'battle', "A ghost haunts your village, frightening horses and preventing your advancement!", 'Artemis', null, null, 0, 0, null, 1, 0.80, 20, -20, "A taraxippus is haunting your village.", 'Archaic'],
    // Fate 9: Countdown Your Fate (SPECIAL)
    [9, "Countdown Your Fate", 'special', "The fates have decreed a game of wit and strategy!", 'The Moirai', null, null, 0, 0, null, 0, null, null, null, null, 'Archaic'],
    // Fate 10: Hephaestus' Forge (POSITIVE)
    [10, "Hephaestus' Forge", 'choice', "Hephaestus is pleased with the quality metals and supplies your people have brought to his forge. He considers blessing your craftsmen!", 'Hephaestus', null, null, 0, 0, null, 0, null, null, null, null, 'Archaic'],
    // Fate 11: Dionysus' Celebration (POSITIVE)
    [11, "Dionysus' Celebration", 'choice', "Dionysus is delighted by the outstanding dramatic performances and festivals your country has presented.", 'Dionysus', null, null, 0, 0, null, 0, null, null, null, null, 'Archaic'],
    // Fate 12: Reverse Card (SPECIAL)
    [12, "Reverse Card", 'special', "You have drawn a Reverse Card! Save it to turn a future negative fate into positive points.", 'The Moirai', null, null, 0, 0, null, 0, null, null, null, null, 'Archaic'],
    // Fate 13: Hera's Distress (NEGATIVE)
    [13, "Hera's Distress", 'choice', "Hera is distraught over the numbers of divorces and troublesome children in your country.", 'Hera', null, null, 0, 0, null, 0, null, null, null, null, 'Archaic'],
    // Fate 14: Persian Invaders (BATTLE)
    [14, "Persian Invaders", 'battle', "Invaders from Persia land on your beach to steal your fire. Defend yourself!", 'Ares', null, null, 0, 0, null, 1, 0.80, 20, -20, "Use your country's points to defend against invaders.", 'Archaic'],
    // Fate 15: Poseidon's Rage (NEGATIVE)
    [15, "Poseidon's Rage", 'choice', "Poseidon is enraged over his unlucky relationships and with his son Triton's mischief. He punishes you!", 'Poseidon', null, null, 0, 0, null, 0, null, null, null, null, 'Archaic'],
    // Fate 16: Hermes' Elation (POSITIVE)
    [16, "Hermes' Elation", 'choice', "Hermes is elated over how effectively your orators and writers perform in the assembly.", 'Hermes', null, null, 0, 0, null, 0, null, null, null, null, 'Archaic'],
    // Fate 17: Cercopes Monkeys (BATTLE)
    [17, "Cercopes Monkeys", 'battle', "Chaos-causing monkeys invade! Chase them away before they steal your sandals!", 'Hermes', null, null, 0, 0, null, 1, 0.80, 20, -20, "Mischievous monkeys are causing chaos in your village.", 'Archaic'],
    // Fate 18: Zeus' Anger (NEGATIVE)
    [18, "Zeus' Anger", 'choice', "Zeus is angry for no apparent reason. Thunder and rain disrupt life in your country.", 'Zeus', null, null, 0, 0, null, 0, null, null, null, null, 'Archaic'],
    // Fate 19: Arachne's Spiders (NEGATIVE)
    [19, "Arachne's Spiders", 'choice', "Arachne's enchanted spiders have infested your textile workshops! This is a curse from Athena.", 'Athena', null, null, 0, 0, null, 0, null, null, null, null, 'Archaic'],
    // Fate 20: Apollo's Musical Duel (NEGATIVE)
    [20, "Apollo's Musical Duel", 'choice', "The satyr Marsyas has challenged your musicians and you have lost! Apollo is displeased.", 'Apollo', null, null, 0, 0, null, 0, null, null, null, null, 'Archaic']
  ];

  fates.forEach(f => {
    db.run(`INSERT INTO fates_ref (fate_number, fate_name, fate_type, description, god_associated, icon_url, point_effect, steals_from_others, gives_to_others, transfer_amount, is_battle, battle_threat_percent, battle_win_points, battle_lose_points, battle_description, age_available) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, f);
  });
    console.log('✅ Fates seeded');
  }
  
  
  // Seed fate_choices (independent check - can be added to existing databases)
  if (!choicesExist) {
    console.log('🎲 Seeding fate choices...');
    
    // Since fates are inserted in order 1-20, fate_id = fate_number
    // Format: [fate_id, risk_level, description, success_chance, success_points, failure_points]
    const fateChoices = [
      // POSITIVE FATES (Conservative max loss = -4)
      [1, 'conservative', "Accept Aphrodite's gentle blessing with gratitude", 0.85, 12, -4],
      [1, 'moderate', "Host a grand festival in Aphrodite's honor", 0.55, 24, -10],
      [1, 'aggressive', "Challenge Aphrodite to prove your beauty surpasses hers", 0.30, 48, -22],
      
      [2, 'conservative', "Accept modest tribute from other alliances", 0.85, 8, -4],
      [2, 'moderate', "Negotiate diplomatic agreements for shared resources", 0.55, 16, -8],
      [2, 'aggressive', "Demand maximum tribute as Apollo's favored", 0.30, 28, -15],
      
      [4, 'conservative', "Display your scholarly achievements humbly", 0.85, 12, -4],
      [4, 'moderate', "Challenge Athena to a contest of wisdom", 0.55, 26, -12],
      [4, 'aggressive', "Claim your intellect rivals the goddess herself", 0.30, 52, -24],
      
      [7, 'conservative', "Accept the harvest blessing with thanks", 0.85, 12, -4],
      [7, 'moderate', "Request abundant crops for the coming year", 0.55, 24, -10],
      [7, 'aggressive', "Demand eternal spring and endless harvests", 0.30, 48, -20],
      
      [10, 'conservative', "Offer humble supplies and thank Hephaestus for his craft", 0.85, 12, -4],
      [10, 'moderate', "Present rare ores and request blessed weapons", 0.55, 24, -10],
      [10, 'aggressive', "Demand Hephaestus forge you armor rivaling the gods!", 0.30, 48, -22],
      
      [11, 'conservative', "Host modest celebrations honoring Dionysus", 0.85, 12, -4],
      [11, 'moderate', "Throw a grand festival with wine and theater", 0.55, 26, -10],
      [11, 'aggressive', "Hold the wildest celebration Greece has ever seen!", 0.30, 52, -20],
      
      [16, 'conservative', "Accept Hermes' blessing for your merchants", 0.85, 12, -4],
      [16, 'moderate', "Request enhanced eloquence for your diplomats", 0.55, 24, -10],
      [16, 'aggressive', "Ask to become Hermes' personal messenger", 0.30, 48, -18],
      
      // NEGATIVE FATES (Damage control pattern)
      [3, 'conservative', "Pay tribute to appease Ares' wrath", 0.85, -8, -20],
      [3, 'moderate', "Send warriors to prove your courage", 0.55, 3, -26],
      [3, 'aggressive', "Challenge Ares to single combat!", 0.30, 22, -38],
      
      [5, 'conservative', "Seek shelter and offer prayers to Zeus", 0.85, -10, -24],
      [5, 'moderate', "Build makeshift defenses against the storm", 0.55, 0, -28],
      [5, 'aggressive', "Stand defiant in the storm and challenge Zeus!", 0.30, 20, -40],
      
      [6, 'conservative', "Plant new forests and protect wildlife", 0.85, -10, -24],
      [6, 'moderate', "Organize conservation efforts across your lands", 0.55, 0, -28],
      [6, 'aggressive', "Hunt dangerous beasts to prove your worth to Artemis", 0.30, 20, -40],
      
      [13, 'conservative', "Establish marriage counseling and strengthen families", 0.85, -10, -22],
      [13, 'moderate', "Hold family festivals to promote unity", 0.55, 2, -28],
      [13, 'aggressive', "Defy Hera - relationships should be free!", 0.30, 25, -42],
      
      [15, 'conservative', "Offer grand sacrifices to calm the sea god", 0.85, -8, -18],
      [15, 'moderate', "Send envoys to negotiate with Triton", 0.55, 4, -22],
      [15, 'aggressive', "Defy Poseidon and sail through the storm!", 0.30, 30, -35],
      
      [18, 'conservative', "Weather the storm and pray for mercy", 0.85, -12, -26],
      [18, 'moderate', "Make grand offerings to appease Zeus", 0.55, 0, -32],
      [18, 'aggressive', "Shout defiance at the sky itself!", 0.30, 28, -48],
      
      [19, 'conservative', "Evacuate and burn the infested workshops", 0.85, -8, -18],
      [19, 'moderate', "Fight the spiders with fire and steel", 0.55, 2, -24],
      [19, 'aggressive', "Challenge Arachne herself to weaving contest!", 0.30, 22, -38],
      
      [20, 'conservative', "Pay tribute and apologize for the loss", 0.85, -10, -20],
      [20, 'moderate', "Request a rematch with your best musicians", 0.55, 0, -26],
      [20, 'aggressive', "Challenge Apollo himself to prove your worth!", 0.30, 24, -40],
      
      // SPECIAL FATES (Placeholder)
      [8, 'conservative', "Battle - handled by battle system", 0.85, 0, 0],
      [8, 'moderate', "Battle - handled by battle system", 0.55, 0, 0],
      [8, 'aggressive', "Battle - handled by battle system", 0.30, 0, 0],
      
      [9, 'conservative', "Countdown - handled by teacher input", 0.85, 0, 0],
      [9, 'moderate', "Countdown - handled by teacher input", 0.55, 0, 0],
      [9, 'aggressive', "Countdown - handled by teacher input", 0.30, 0, 0],
      
      [12, 'conservative', "Reverse Card - goes to inventory", 0.85, 0, 0],
      [12, 'moderate', "Reverse Card - goes to inventory", 0.55, 0, 0],
      [12, 'aggressive', "Reverse Card - goes to inventory", 0.30, 0, 0],
      
      [14, 'conservative', "Battle - handled by battle system", 0.85, 0, 0],
      [14, 'moderate', "Battle - handled by battle system", 0.55, 0, 0],
      [14, 'aggressive', "Battle - handled by battle system", 0.30, 0, 0],
      
      [17, 'conservative', "Battle - handled by battle system", 0.85, 0, 0],
      [17, 'moderate', "Battle - handled by battle system", 0.55, 0, 0],
      [17, 'aggressive', "Battle - handled by battle system", 0.30, 0, 0]
    ];

    fateChoices.forEach(choice => {
      db.run(`INSERT INTO fate_choices (fate_id, risk_level, description, success_chance, success_points, failure_points)
              VALUES (?, ?, ?, ?, ?, ?)`, choice);
    });
    
    console.log('✅ Fate choices seeded successfully');
  } else {
    console.log('✅ Fate choices already exist');
  }

  // Seed assignments if needed
  const assignmentsCheck = db.exec('SELECT COUNT(*) as count FROM assignments_ref');
  const assignmentsExist = assignmentsCheck[0] && assignmentsCheck[0].values[0][0] > 0;
  
  if (!assignmentsExist) {
    console.log('📚 Seeding assignments...');
    
    // Format: [section, assignment_type, myth_god, display_name, max_points, description, resource_links, is_bonus, age]
    const assignments = [
      // ==================== SECTION ONE (100 pts total) ====================
      // Reading Notes (Comp Conns) - Section 1
      ['section_1', 'comp_conn', 'Greek Pantheon', 'Greek Pantheon Reading Notes', 10, 'Reading notes on the Greek Pantheon', null, 0, 'Archaic'],
      ['section_1', 'comp_conn', 'Zeus', 'Zeus Reading Notes', 10, 'Reading notes on Zeus', null, 0, 'Archaic'],
      ['section_1', 'comp_conn', 'Prometheus', 'Prometheus Reading Notes', 10, 'Reading notes on Prometheus', null, 0, 'Archaic'],
      ['section_1', 'comp_conn', 'Apollo', 'Apollo Reading Notes', 10, 'Reading notes on Apollo', null, 0, 'Archaic'],
      ['section_1', 'comp_conn', 'Athena', 'Athena Reading Notes', 10, 'Reading notes on Athena', null, 0, 'Archaic'],
      ['section_1', 'comp_conn', 'Hera', 'Hera Reading Notes', 10, 'Reading notes on Hera', null, 0, 'Archaic'],
      
      // Quizzes - Section 1
      ['section_1', 'quiz', 'Zeus', 'Zeus Quiz', 5, 'Quiz on Zeus', null, 0, 'Archaic'],
      ['section_1', 'quiz', 'Prometheus', 'Prometheus Quiz', 10, 'Quiz on Prometheus', null, 0, 'Archaic'],
      ['section_1', 'quiz', 'Nine Muses', 'Nine Muses Quiz', 10, 'Quiz on the Nine Muses', null, 0, 'Archaic'],
      ['section_1', 'quiz', 'Athena', 'Athena Quiz', 5, 'Quiz on Athena', null, 0, 'Archaic'],
      ['section_1', 'quiz', 'Hera', 'Hera Quiz', 5, 'Quiz on Hera', null, 0, 'Archaic'],
      ['section_1', 'quiz', 'Exit Ticket', 'Exit Ticket', 2, 'Exit ticket assessment', null, 0, 'Archaic'],
      
      // Mural - Section 1
      ['section_1', 'mural', 'Pixton Retelling', 'Pixton Retelling', 8, 'Comic retelling using Pixton', null, 0, 'Archaic'],
      
      // ==================== SECTION TWO ====================
      // Reading Notes (Comp Conns) - Section 2
      ['section_2', 'comp_conn', 'Aphrodite', 'Aphrodite Reading Notes', 10, 'Reading notes on Aphrodite', null, 0, 'Archaic'],
      ['section_2', 'comp_conn', 'Poseidon', 'Poseidon Reading Notes', 10, 'Reading notes on Poseidon', null, 0, 'Archaic'],
      ['section_2', 'comp_conn', 'Artemis', 'Artemis Reading Notes', 10, 'Reading notes on Artemis', null, 0, 'Archaic'],
      ['section_2', 'comp_conn', 'Demeter', 'Demeter Reading Notes', 10, 'Reading notes on Demeter', null, 0, 'Archaic'],
      ['section_2', 'comp_conn', 'Hermes', 'Hermes Reading Notes', 10, 'Reading notes on Hermes', null, 0, 'Archaic'],
      ['section_2', 'comp_conn', 'Hephaestus', 'Hephaestus Reading Notes', 10, 'Reading notes on Hephaestus', null, 0, 'Archaic'],
      
      // Quizzes - Section 2
      ['section_2', 'quiz', 'Apollo and Artemis', 'Apollo and Artemis Quiz', 5, 'Quiz on Apollo and Artemis', null, 0, 'Archaic'],
      ['section_2', 'quiz', 'Aphrodite', 'Aphrodite Quiz', 5, 'Quiz on Aphrodite', null, 0, 'Archaic'],
      ['section_2', 'quiz', 'Poseidon', 'Poseidon Quiz', 5, 'Quiz on Poseidon', null, 0, 'Archaic'],
      ['section_2', 'quiz', 'Demeter', 'Demeter Quiz', 5, 'Quiz on Demeter', null, 0, 'Archaic'],
      ['section_2', 'quiz', 'Hermes', 'Hermes Quiz', 5, 'Quiz on Hermes', null, 0, 'Archaic'],
      ['section_2', 'quiz', 'Hephaestus', 'Hephaestus Quiz', 5, 'Quiz on Hephaestus', null, 0, 'Archaic'],
      
      // Video - Section 2
      ['section_2', 'video', 'WeVideo Movie', 'WeVideo Movie', 10, 'Video retelling using WeVideo', null, 0, 'Archaic'],
      
      // ==================== BONUS / EXTRA CREDIT ====================
      ['bonus', 'bonus', 'Zeus', 'Zeus Bonus', 15, 
        'Zeus has many stories about his actions towards mortals. Using the Rick Riordan novel "Percy Jackson\'s Greek Gods" page 216 (audio version start with video 69), find three other stories about Zeus. Create a three column chart. In each column explain, using pictures and words, if you feel Zeus\'s actions in those stories were justified or not. Summarize the story in two or three sentences and then add your explanation.',
        JSON.stringify([
          {label: "Percy Jackson's Greek Gods (Book)", url: "https://anyflip.com/sbybe/wnap/basic"},
          {label: "Audio Version - Video 69", url: "https://youtu.be/U6-Nw8_zEmk?si=ayhuLeweNXdSG-dq"}
        ]), 1, 'Archaic'],
      
      ['bonus', 'bonus', 'Prometheus', 'Prometheus Bonus', 10,
        'Prometheus lives on in the history of man. Celebrate him by creating a bio poem that celebrates his story. Use the provided link to find the format and example of what is expected from your bio poem about Prometheus.',
        JSON.stringify([
          {label: "Bio Poem Format & Example", url: "https://www.readwritethink.org/sites/default/files/resources/lesson_images/lesson398/biopoem.pdf"}
        ]), 1, 'Archaic'],
      
      ['bonus', 'bonus', 'Hera', 'Hera Bonus', 15,
        'Hera is called "the queen of intriguers." Define the word intrigue (as a noun not a verb) and then find three more examples of Hera being an intriguer. Create an organizer that has Hera\'s name at the top with the definition of intrigue (noun). Then create three columns that use words and pictures to describe why Hera is the Queen of Intriguers.',
        JSON.stringify([
          {label: "Examples of Hera as Intriguer", url: "https://www.ancient.eu/Hera/"}
        ]), 1, 'Archaic'],
      
      ['bonus', 'bonus', 'Athena', 'Athena Bonus', 15,
        'Athena was a symbol of many ideals. Choose one of the four ideals and create a three column chart with Athena\'s name at the top. Use pictures and words to find three pieces of evidence to illustrate one of these ideals. Use Rick Riordan\'s "Percy Jackson\'s Greek Gods" page 245 as your source material (audio version start with video 78). The ideals to choose from are: Be skillful and wise, Speak up and be bold, Let failure be your teacher, or Expand your mind.',
        JSON.stringify([
          {label: "Percy Jackson's Greek Gods (Book)", url: "https://anyflip.com/sbybe/wnap/basic"},
          {label: "Audio Version - Video 78", url: "https://youtu.be/HbkoiiWXnww?si=GCW_RUB8jn8vVuVv"}
        ]), 1, 'Archaic'],
      
      ['bonus', 'bonus', 'Ares', 'Ares Bonus', 15,
        'Aphrodite and Ares had many children, for this assignment focus on these four: Deimos, Phobos, Harmonia and Eros. Make a four column chart, with the title being Children of Aphrodite and Ares. Make sure to leave room at the bottom of the page to answer the last comprehension question. In each column use pictures and words to describe the important attributes of each of the four children. In the space you left on the bottom, tell the reader who is the strongest of the four gods and why you believe that to be true from your life experience.',
        JSON.stringify([
          {label: "Deimos (Wikipedia)", url: "https://en.wikipedia.org/wiki/Deimos_(deity)"},
          {label: "Phobos (Wikipedia)", url: "https://en.wikipedia.org/wiki/Phobos_(mythology)"},
          {label: "Harmonia (Theoi)", url: "https://www.theoi.com/Ouranios/Harmonia.html"},
          {label: "Eros (Mr. Donn)", url: "https://greece.mrdonn.org/greekgods/eros.html"}
        ]), 1, 'Archaic'],
      
      ['bonus', 'bonus', 'Poseidon', 'Poseidon Bonus', 15,
        'Poseidon made many creatures. Design a new creature that was very useful to early Greek civilization. Use Canva to create a picture of it and write the myth of its creation. You can use the different versions of the horse myth on pages 17 and 18 of Heroes, Gods and Monsters as a template. Do not write a myth about horses but there are different versions of the story that will inspire your creation story. Make sure to conclude with how the creature was helpful to the Greeks.',
        JSON.stringify([
          {label: "Heroes, Gods and Monsters (pages 17-18)", url: null}
        ]), 1, 'Archaic'],
      
      ['bonus', 'bonus', 'Hades', 'Hades Bonus', 15,
        'Create a map of the Underworld based on the descriptions provided by Rick Riordan\'s book "Percy Jackson\'s Greek Gods" page 163 (audio version start with video 52) or use the excerpt from Edith Hamilton\'s "Mythology" pages 42-44. There are images on the internet, but Mr. Sebek has seen them all and they are not original, use your own imagination. Use the directions for making a map from Social Studies. Paper and pencil will work, however if you have another idea for creating the Underworld let Mr. Sebek know.',
        JSON.stringify([
          {label: "Percy Jackson's Greek Gods (Book)", url: "https://anyflip.com/sbybe/wnap/basic"},
          {label: "Audio Version - Video 52", url: "https://youtu.be/nu61_IT__SU?si=OmHpz4wRurcHGIg8"}
        ]), 1, 'Archaic'],
      
      ['bonus', 'bonus', 'Demeter', 'Demeter Bonus', 15,
        'Do some research on pomegranates. Why is the pomegranate such an important fruit to Greek mythology and this myth in particular? Create an advertising poster that would be used by ancient Greeks to persuade citizens to eat pomegranates. Use information from the website as well as color and persuasive writing to convince the ancients to eat more pomegranates.',
        JSON.stringify([
          {label: "Pomegranate in Ancient Greece", url: "https://greekreporter.com/2023/04/07/pomegranate-ancient-greece/"}
        ]), 1, 'Archaic'],
      
      ['bonus', 'bonus', 'Hermes', 'Hermes Bonus', 15,
        'The role of the conductor of souls to the underworld is very important. Research Egyptian mythology. Who is the conductor of souls in Egyptian mythology and how is it the same/different from Hermes? Make a two column chart and use words and pictures to compare the two.',
        JSON.stringify([
          {label: "Anubis - Conductor of Souls", url: "https://www.ancient.eu/Anubis/"}
        ]), 1, 'Archaic'],
      
      ['bonus', 'bonus', 'Hephaestus', 'Hephaestus Bonus', 15,
        'Using "Percy Jackson\'s Greek Gods" (audio version start with video 102) by Rick Riordan, explain the events in comic or poetic form that led to Hephaestus eventually forgiving Hera for throwing him down the mountain as a baby (pages 313-322). You may use Pixton or create your own panels. Make sure to include how Hephaestus chose to punish Hera, Zeus\'s reaction and the two gods it took to convince Hephaestus to forgive Hera. Also, include how this part of Hephaestus\'s story ended on page 322.',
        JSON.stringify([
          {label: "Percy Jackson's Greek Gods (Book)", url: "https://anyflip.com/sbybe/wnap/basic"},
          {label: "Audio Version - Video 102", url: "https://youtu.be/t2MZ6dQZeaA?si=jnSf_3BX1LqwFb5H"}
        ]), 1, 'Archaic'],
      
      ['bonus', 'bonus', 'Aphrodite', 'Aphrodite Bonus', 10,
        'Aphrodite was beloved by the Greeks. But not everything was great about the goddess of love and beauty. Nothing is perfect. Use "Rick Riordan\'s Greek Gods" page 271 (audio version start with video 87) to use words and pictures to illustrate two ways that Aphrodite may not have been beautiful on the inside. Make sure to make a two column chart and place Aphrodite\'s name at the top.',
        JSON.stringify([
          {label: "Percy Jackson's Greek Gods (Book)", url: "https://anyflip.com/sbybe/wnap/basic"},
          {label: "Audio Version - Video 87", url: "https://youtu.be/KS86wCZ99Go?si=4-nuFnmqE8cMigQd"}
        ]), 1, 'Archaic'],
      
      // ==================== CLASSICAL AGE ASSIGNMENTS ====================
      // Reading Notes (Comp Conns) - Classical Age
      ['classical', 'comp_conn', 'Pandora', 'Pandora Reading Guide', 12, 'Reading guide on the myth of Pandora', null, 0, 'Classical'],
      ['classical', 'comp_conn', 'Phaethon', 'Phaethon Reading Guide', 12, 'Reading guide on the myth of Phaethon', null, 0, 'Classical'],
      ['classical', 'comp_conn', 'Orpheus', 'Orpheus Reading Guide', 12, 'Reading guide on the myth of Orpheus and Eurydice', null, 0, 'Classical'],
      ['classical', 'comp_conn', 'Echo and Narcissus', 'Echo and Narcissus Reading Guide', 12, 'Reading guide on the myth of Echo and Narcissus', null, 0, 'Classical'],
      ['classical', 'comp_conn', 'Icarus', 'Icarus and Daedalus Reading Guide', 12, 'Reading guide on the myth of Icarus and Daedalus', null, 0, 'Classical'],
      ['classical', 'comp_conn', 'Eros and Psyche', 'Eros and Psyche Reading Guide', 12, 'Reading guide on the myth of Eros and Psyche', null, 0, 'Classical'],
      ['classical', 'comp_conn', 'Constellations', 'Constellations Reading Guide', 12, 'Reading guide on the constellation myths (Callisto, Orion, Andromeda)', null, 0, 'Classical'],
      
      // Quizzes - Classical Age
      ['classical', 'quiz', 'Pandora', 'Pandora Quiz', 10, 'Quiz on Pandora', null, 0, 'Classical'],
      ['classical', 'quiz', 'Phaethon', 'Phaethon Quiz', 10, 'Quiz on Phaethon', null, 0, 'Classical'],
      ['classical', 'quiz', 'Orpheus', 'Orpheus Quiz', 10, 'Quiz on Orpheus and Eurydice', null, 0, 'Classical'],
      ['classical', 'quiz', 'Echo and Narcissus', 'Echo and Narcissus Quiz', 10, 'Quiz on Echo and Narcissus', null, 0, 'Classical'],
      ['classical', 'quiz', 'Icarus', 'Icarus and Daedalus Quiz', 10, 'Quiz on Icarus and Daedalus', null, 0, 'Classical'],
      ['classical', 'quiz', 'Eros and Psyche', 'Eros and Psyche Quiz', 10, 'Quiz on Eros and Psyche', null, 0, 'Classical'],
      ['classical', 'quiz', 'Constellations', 'Constellations Quiz', 10, 'Quiz on the constellation myths', null, 0, 'Classical'],
      
      // ==================== CLASSICAL AGE CREATIVE PORTFOLIO ====================
      // Pixton Comics (16 pts each) — Visual myths only
      ['classical_creative', 'mural', 'Phaethon', 'Phaethon Pixton', 16, 'Comic retelling of the Phaethon myth using Pixton', null, 0, 'Classical'],
      ['classical_creative', 'mural', 'Echo and Narcissus', 'Echo and Narcissus Pixton', 16, 'Comic retelling of Echo and Narcissus using Pixton', null, 0, 'Classical'],
      ['classical_creative', 'mural', 'Icarus', 'Icarus Pixton', 16, 'Comic retelling of Icarus and Daedalus using Pixton', null, 0, 'Classical'],
      ['classical_creative', 'mural', 'Constellations', 'Constellations Pixton', 16, 'Comic retelling of a constellation myth using Pixton', null, 0, 'Classical'],
      
      // WeVideo Digital Retellings — REMOVED per Classical Age redesign (retellings replaced by original creative work)
      
      // Word Clouds (12 pts each)
      ['classical_creative', 'word_cloud', 'Pandora', 'Pandora Word Cloud', 12, 'Word cloud capturing key themes and vocabulary from the Pandora myth', null, 0, 'Classical'],
      ['classical_creative', 'word_cloud', 'Phaethon', 'Phaethon Word Cloud', 12, 'Word cloud capturing key themes and vocabulary from the Phaethon myth', null, 0, 'Classical'],
      ['classical_creative', 'word_cloud', 'Orpheus', 'Orpheus Word Cloud', 15, 'Word cloud capturing key themes and vocabulary from the Orpheus myth', null, 0, 'Classical'],
      ['classical_creative', 'word_cloud', 'Echo and Narcissus', 'Echo and Narcissus Word Cloud', 12, 'Word cloud capturing key themes and vocabulary from Echo and Narcissus', null, 0, 'Classical'],
      ['classical_creative', 'word_cloud', 'Icarus', 'Icarus Word Cloud', 12, 'Word cloud capturing key themes and vocabulary from the Icarus myth', null, 0, 'Classical'],
      ['classical_creative', 'word_cloud', 'Eros and Psyche', 'Eros and Psyche Word Cloud', 12, 'Word cloud capturing key themes and vocabulary from Eros and Psyche', null, 0, 'Classical'],
      ['classical_creative', 'word_cloud', 'Constellations', 'Constellations Word Cloud', 12, 'Word cloud capturing key themes and vocabulary from the constellation myths', null, 0, 'Classical'],
      
      // Creative option (alternative to word cloud / pixton)
      ['classical_creative', 'creative', 'Pandora', 'Pandora Creative', 15, 'Creative project for the Pandora myth', null, 0, 'Classical'],
      ['classical_creative', 'creative', 'Phaethon', 'Phaethon Creative', 15, 'Creative project for the Phaethon myth', null, 0, 'Classical'],
      ['classical_creative', 'creative', 'Orpheus', 'Orpheus Creative', 15, 'Creative project for the Orpheus myth', null, 0, 'Classical'],
      ['classical_creative', 'creative', 'Echo and Narcissus', 'Echo and Narcissus Creative', 15, 'Creative project for the Echo and Narcissus myth', null, 0, 'Classical'],
      ['classical_creative', 'creative', 'Icarus', 'Icarus Creative', 20, 'Creative project for the Icarus myth', null, 0, 'Classical'],
      ['classical_creative', 'creative', 'Eros and Psyche', 'Eros and Psyche Creative', 15, 'Creative project for the Eros and Psyche myth', null, 0, 'Classical'],
      ['classical_creative', 'creative', 'Constellations', 'Constellations Creative', 15, 'Creative project for the Constellations myth', null, 0, 'Classical'],
      
      // CER option (Claim-Evidence-Reasoning)
      ['classical_creative', 'cer', 'Pandora', 'Pandora CER', 15, 'Claim-Evidence-Reasoning essay for the Pandora myth', null, 0, 'Classical'],
      ['classical_creative', 'cer', 'Phaethon', 'Phaethon CER', 15, 'Claim-Evidence-Reasoning essay for the Phaethon myth', null, 0, 'Classical'],
      ['classical_creative', 'cer', 'Orpheus', 'Orpheus CER', 15, 'Claim-Evidence-Reasoning essay for the Orpheus myth', null, 0, 'Classical'],
      ['classical_creative', 'cer', 'Echo and Narcissus', 'Echo and Narcissus CER', 15, 'Claim-Evidence-Reasoning essay for the Echo and Narcissus myth', null, 0, 'Classical'],
      ['classical_creative', 'cer', 'Icarus', 'Icarus CER', 20, 'Claim-Evidence-Reasoning essay for the Icarus myth', null, 0, 'Classical'],
      ['classical_creative', 'cer', 'Eros and Psyche', 'Eros and Psyche CER', 15, 'Claim-Evidence-Reasoning essay for the Eros and Psyche myth', null, 0, 'Classical'],
      ['classical_creative', 'cer', 'Constellations', 'Constellations CER', 15, 'Claim-Evidence-Reasoning essay for the Constellations myth', null, 0, 'Classical'],
      
      // ==================== CLASSICAL AGE BONUSES ====================
      ['bonus', 'bonus_retelling', 'Pandora', 'Pandora Retelling', 20,
        'Use one of the paintings in the provided link that you find the most expressive and make a retelling of Pandora\'s myth that matches the tone and idea of the painting. Write your story based on the painting you choose.',
        JSON.stringify([{label: "Pandora Paintings (Link Coming Soon)", url: null}]), 1, 'Classical'],
      ['bonus', 'bonus_box2026', 'Pandora (Box)', 'Pandora\'s Box 2026', 50,
        'Create a new box that will release emotion into the world. Follow the directions to earn credit for your Pandora\'s Box 2026. This is a major creative project worth 50 points.',
        JSON.stringify([{label: "Pandora's Box Directions (Link Coming Soon)", url: null}]), 1, 'Classical'],
      ['bonus', 'bonus_caution_poem', 'Phaethon', 'Phaethon\'s Caution', 15,
        'A cautionary poem tells a story with dire consequences in order to show readers what to avoid. Write a cautionary poem about Phaethon\'s ride across the sky in his father\'s sun chariot. Your poem should warn readers about the dangers of hubris and ignoring wise counsel.',
        JSON.stringify([{label: "Assignment Instructions (Link Coming Soon)", url: null}]), 1, 'Classical'],
      ['bonus', 'bonus_new_ending', 'Orpheus', 'Orpheus New Ending', 20,
        'Have you ever wished that you could undo something that you had done? Would you do it differently if you had another opportunity to try again? Give Orpheus a second chance by changing the outcome of his tragic trip through Tartarus. Write a new ending for Orpheus and Eurydice.',
        JSON.stringify([{label: "Assignment Instructions (Link Coming Soon)", url: null}]), 1, 'Classical'],
      ['bonus', 'bonus_i_icarus', 'Icarus', 'I, Icarus', 20,
        'Pass the challenge of I, Icarus and create a new myth for your land. Use the story of Icarus and Daedalus as inspiration to craft an original myth about innovation, ambition, and the limits of human achievement.',
        JSON.stringify([{label: "I, Icarus Challenge (Link Coming Soon)", url: null}]), 1, 'Classical'],
      ['bonus', 'bonus_char_study', 'Eros and Psyche', 'Eros and Psyche Character Study', 15,
        'Using a chart, list 10 Greek gods, goddesses or other characters you learned about in your readings and generalize, or draw a conclusion, about the qualities of each. Choose three words to describe each character and use details from the text to support your thinking.',
        JSON.stringify([{label: "Assignment Instructions (Link Coming Soon)", url: null}]), 1, 'Classical'],
      ['bonus', 'bonus_constellation', 'Constellations', 'Constellation Story', 20,
        'Using the questions at the bottom of your note taking sheet you will write the story of your constellation. Create an original myth explaining how a constellation came to be in the night sky.',
        JSON.stringify([{label: "Note Taking Sheet (Link Coming Soon)", url: null}]), 1, 'Classical'],
      ['bonus', 'bonus_metamorphosis', 'Echo and Narcissus', 'Echo and Narcissus Metamorphosis', 15,
        'Greek myths, like Athena and Arachne, often feature a mortal who is transformed into a nonhuman creature because of pride. Into what would you turn a person who is spiteful? lazy? loud? Read the directions so that you understand how to present your ideas and make it clear what you are showing.',
        JSON.stringify([{label: "Assignment Instructions (Link Coming Soon)", url: null}]), 1, 'Classical'],
      ['bonus', 'bonus_morals_cross', 'Morals', 'Morals', 5,
        '"Arachne" has a clear moral, best summed up in Athena\'s final statement to Arachne: "...it is not wise to strive with [gods/goddesses]." Look at the myths about Persephone trapped in the Underworld and Narcissus and Echo and write a moral that best states the themes of these two tales. Explain how the story creates this moral.',
        JSON.stringify([{label: "Assignment Instructions (Link Coming Soon)", url: null}]), 1, 'Classical'],
      ['bonus', 'bonus_ct_narcissus', 'Echo and Narcissus', 'Narcissus Cautionary Tale', 15,
        'A cautionary tale tells a story with dire consequences to warn readers about dangerous behavior. Write a cautionary tale inspired by the myth of Echo and Narcissus that warns about the dangers of self-obsession and ignoring the people who care about you.',
        JSON.stringify([{label: "Assignment Instructions (Link Coming Soon)", url: null}]), 1, 'Classical'],
      ['bonus', 'bonus_ct_icarus', 'Icarus', 'Icarus Cautionary Tale', 15,
        'A cautionary tale tells a story with dire consequences to warn readers about dangerous behavior. Write a cautionary tale inspired by the myth of Icarus that warns about the dangers of ignoring wise counsel and pushing past safe limits.',
        JSON.stringify([{label: "Assignment Instructions (Link Coming Soon)", url: null}]), 1, 'Classical'],
      ['bonus', 'bonus_ct_psyche', 'Eros and Psyche', 'Eros and Psyche Cautionary Tale', 15,
        'A cautionary tale tells a story with dire consequences to warn readers about dangerous behavior. Write a cautionary tale inspired by the myth of Eros and Psyche that warns about the dangers of jealousy, distrust, or letting fear destroy something good.',
        JSON.stringify([{label: "Assignment Instructions (Link Coming Soon)", url: null}]), 1, 'Classical'],
      ['bonus', 'bonus_three_word', 'Eros and Psyche', 'Three Word Description', 15,
        'Choose 10 Greek gods, goddesses, or other characters you learned about in your readings. For each character, choose three words that describe them and use specific details from the text to support your thinking. Defend your word choices with evidence.',
        JSON.stringify([{label: "Assignment Instructions (Link Coming Soon)", url: null}]), 1, 'Classical'],
      ['bonus', 'bonus_morals_ep', 'Eros and Psyche', 'Eros and Psyche Morals', 10,
        'Analyze the moral lessons found in the myth of Eros and Psyche. What does the story teach us about love, trust, jealousy, and forgiveness? Write a clear explanation of at least two morals from this myth using evidence from the text.',
        JSON.stringify([{label: "Assignment Instructions (Link Coming Soon)", url: null}]), 1, 'Classical']
    ];
    
    assignments.forEach(a => {
      db.run(`INSERT INTO assignments_ref (section, assignment_type, myth_god, display_name, max_points, description, resource_links, is_bonus, age) 
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, a);
    });
    
    console.log('✅ Assignments seeded');
  } else {
    console.log('✅ Assignments already exist');
    
    // Check if Classical assignments need to be added (they may not exist if Archaic was seeded before Classical code)
    try {
      const classicalCheck = db.exec("SELECT COUNT(*) FROM assignments_ref WHERE section = 'classical'");
      const classicalExists = classicalCheck[0] && classicalCheck[0].values[0][0] > 0;
      
      if (!classicalExists) {
        console.log('📚 Seeding Classical Age assignments...');
        const classicalAssignments = [
          ['classical', 'comp_conn', 'Pandora', 'Pandora Reading Guide', 12, 'Reading guide on the myth of Pandora', null, 0, 'Classical'],
          ['classical', 'comp_conn', 'Phaethon', 'Phaethon Reading Guide', 12, 'Reading guide on the myth of Phaethon', null, 0, 'Classical'],
          ['classical', 'comp_conn', 'Orpheus', 'Orpheus Reading Guide', 12, 'Reading guide on the myth of Orpheus and Eurydice', null, 0, 'Classical'],
          ['classical', 'comp_conn', 'Echo and Narcissus', 'Echo and Narcissus Reading Guide', 12, 'Reading guide on the myth of Echo and Narcissus', null, 0, 'Classical'],
          ['classical', 'comp_conn', 'Icarus', 'Icarus and Daedalus Reading Guide', 5, 'Reading guide on the myth of Icarus and Daedalus', null, 0, 'Classical'],
          ['classical', 'comp_conn', 'Eros and Psyche', 'Eros and Psyche Reading Guide', 12, 'Reading guide on the myth of Eros and Psyche', null, 0, 'Classical'],
          ['classical', 'comp_conn', 'Constellations', 'Constellations Reading Guide', 12, 'Reading guide on the constellation myths (Callisto, Orion, Andromeda)', null, 0, 'Classical'],
          ['classical', 'quiz', 'Pandora', 'Pandora Quiz', 10, 'Quiz on Pandora', null, 0, 'Classical'],
          ['classical', 'quiz', 'Phaethon', 'Phaethon Quiz', 10, 'Quiz on Phaethon', null, 0, 'Classical'],
          ['classical', 'quiz', 'Orpheus', 'Orpheus Quiz', 10, 'Quiz on Orpheus and Eurydice', null, 0, 'Classical'],
          ['classical', 'quiz', 'Echo and Narcissus', 'Echo and Narcissus Quiz', 10, 'Quiz on Echo and Narcissus', null, 0, 'Classical'],
          ['classical', 'quiz', 'Icarus', 'Icarus and Daedalus Quiz', 10, 'Quiz on Icarus and Daedalus', null, 0, 'Classical'],
          ['classical', 'quiz', 'Eros and Psyche', 'Eros and Psyche Quiz', 10, 'Quiz on Eros and Psyche', null, 0, 'Classical'],
          ['classical', 'quiz', 'Constellations', 'Constellations Quiz', 10, 'Quiz on the constellation myths', null, 0, 'Classical'],
          ['classical_creative', 'mural', 'Phaethon', 'Phaethon Pixton', 16, 'Comic retelling of the Phaethon myth using Pixton', null, 0, 'Classical'],
          ['classical_creative', 'mural', 'Echo and Narcissus', 'Echo and Narcissus Pixton', 16, 'Comic retelling of Echo and Narcissus using Pixton', null, 0, 'Classical'],
          ['classical_creative', 'mural', 'Icarus', 'Icarus Pixton', 16, 'Comic retelling of Icarus and Daedalus using Pixton', null, 0, 'Classical'],
          ['classical_creative', 'mural', 'Constellations', 'Constellations Pixton', 16, 'Comic retelling of a constellation myth using Pixton', null, 0, 'Classical'],
          ['classical_creative', 'word_cloud', 'Pandora', 'Pandora Word Cloud', 12, 'Word cloud for Pandora myth', null, 0, 'Classical'],
          ['classical_creative', 'word_cloud', 'Phaethon', 'Phaethon Word Cloud', 12, 'Word cloud for Phaethon myth', null, 0, 'Classical'],
          ['classical_creative', 'word_cloud', 'Orpheus', 'Orpheus Word Cloud', 15, 'Word cloud for Orpheus myth', null, 0, 'Classical'],
          ['classical_creative', 'word_cloud', 'Echo and Narcissus', 'Echo and Narcissus Word Cloud', 12, 'Word cloud for Echo and Narcissus', null, 0, 'Classical'],
          ['classical_creative', 'word_cloud', 'Icarus', 'Icarus Word Cloud', 12, 'Word cloud for Icarus myth', null, 0, 'Classical'],
          ['classical_creative', 'word_cloud', 'Eros and Psyche', 'Eros and Psyche Word Cloud', 12, 'Word cloud for Eros and Psyche', null, 0, 'Classical'],
          ['classical_creative', 'word_cloud', 'Constellations', 'Constellations Word Cloud', 12, 'Word cloud for constellation myths', null, 0, 'Classical'],
          // Creative option
          ['classical_creative', 'creative', 'Pandora', 'Pandora Creative', 15, 'Creative project for Pandora', null, 0, 'Classical'],
          ['classical_creative', 'creative', 'Phaethon', 'Phaethon Creative', 15, 'Creative project for Phaethon', null, 0, 'Classical'],
          ['classical_creative', 'creative', 'Orpheus', 'Orpheus Creative', 15, 'Creative project for Orpheus', null, 0, 'Classical'],
          ['classical_creative', 'creative', 'Echo and Narcissus', 'Echo and Narcissus Creative', 15, 'Creative project for Echo and Narcissus', null, 0, 'Classical'],
          ['classical_creative', 'creative', 'Icarus', 'Icarus Creative', 20, 'Creative project for Icarus', null, 0, 'Classical'],
          ['classical_creative', 'creative', 'Eros and Psyche', 'Eros and Psyche Creative', 15, 'Creative project for Eros and Psyche', null, 0, 'Classical'],
          ['classical_creative', 'creative', 'Constellations', 'Constellations Creative', 15, 'Creative project for Constellations', null, 0, 'Classical'],
          // CER option
          ['classical_creative', 'cer', 'Pandora', 'Pandora CER', 15, 'CER essay for Pandora', null, 0, 'Classical'],
          ['classical_creative', 'cer', 'Phaethon', 'Phaethon CER', 15, 'CER essay for Phaethon', null, 0, 'Classical'],
          ['classical_creative', 'cer', 'Orpheus', 'Orpheus CER', 15, 'CER essay for Orpheus', null, 0, 'Classical'],
          ['classical_creative', 'cer', 'Echo and Narcissus', 'Echo and Narcissus CER', 15, 'CER essay for Echo and Narcissus', null, 0, 'Classical'],
          ['classical_creative', 'cer', 'Icarus', 'Icarus CER', 20, 'CER essay for Icarus', null, 0, 'Classical'],
          ['classical_creative', 'cer', 'Eros and Psyche', 'Eros and Psyche CER', 15, 'CER essay for Eros and Psyche', null, 0, 'Classical'],
          ['classical_creative', 'cer', 'Constellations', 'Constellations CER', 15, 'CER essay for Constellations', null, 0, 'Classical']
        ];
        classicalAssignments.forEach(a => {
          db.run(`INSERT OR IGNORE INTO assignments_ref (section, assignment_type, myth_god, display_name, max_points, description, resource_links, is_bonus, age) 
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, a);
        });
        console.log('✅ Classical assignments seeded (' + classicalAssignments.length + ' assignments)');
      }
    } catch (err) {
      console.log('Classical assignments seed note:', err.message);
    }
  }

  // Seed Battle Arena Questions
  const existingQuestions = db.exec("SELECT COUNT(*) FROM battle_questions");
  const questionCount = existingQuestions[0] ? existingQuestions[0].values[0][0] : 0;
  
  if (questionCount === 0) {
    console.log('🎮 Seeding Battle Arena questions...');
    
    const battleQuestions = [
      ['Zeus', 'What did Zeus give Cronus to make Cronus throw up Zeus\'s brothers and sisters?', 'Mustard and Salt with Nectar', 'Pepto Bismol', 'Wine', 'Sea Salt and Vinegar', 'medium'],
      ['Zeus', 'How did Rhea trick Cronus into thinking he was swallowing Zeus?', 'Wrapped a stone in a blanket', 'Wrapped a baby doll in a blanket', 'Wrapped a piglet in a blanket', 'Fed him a potion that made him see an illusion', 'easy'],
      ['Zeus', 'How does Zeus finally defeat The Titans?', 'He ambushes The Titans with the help of The Hundred Handed Men', 'Zeus traps the Titans in a labyrinth they can never escape', 'He drops a mountain on top of them', 'He drives them all into the ocean with the help of Poseidon', 'medium'],
      ['Poseidon', 'How was the newly won empire split between the three sons of Cronus?', 'They played dice', 'Zeus was the youngest so he was able to choose first', 'They threw darts', 'Zeus divided it based on each brother\'s strengths', 'medium'],
      ['Poseidon', 'How do we know that Poseidon was a difficult god to deal with?', 'He was changeful and quarrelsome and did bear grudges', 'He would not leave Demeter alone', 'He was a world traveler and had many children', 'He liked to startle nymphs with monsters', 'medium'],
      ['Poseidon', 'What line from the text suggests that Hades may not have been happy with his winning the Underworld?', 'Hades, who was unlucky, had to take the underworld', 'The earth was held as a commonwealth and left to the goddesses to manage', 'Poseidon chose the sea', 'Zeus gave his brothers the realms they deserved', 'hard'],
      ['Poseidon', 'The main idea of the Poseidon myth is to show...', 'examples of Poseidon\'s behavior', 'how the gods divided up their responsibilities', 'how horses were created', 'the relationship of the gods with man', 'medium'],
      ['Hera', 'How long did the gods reign on Mount Olympus?', '3,000 years', '10,000 years', '100 years', '1,000 years', 'easy'],
      ['Hera', 'Zeus was tied down. How come he could not break free?', 'The other gods had stolen his thunderbolt', 'The straps were made of a special material created by Hephaestus', 'He could not untie the knots that Hephaestus had tied', 'Poseidon had bound him with enchanted chains from the sea', 'medium'],
      ['Hera', 'Who set Zeus free?', 'Briareus, a hundred handed man', 'Hermes', 'The cyclops', 'Uranus', 'medium'],
      ['Hera', 'Why did Zeus finally set Hera free after hanging her in the sky?', 'She cried so much that Zeus could not sleep', 'Ares talked him into letting her down if she promised not to rebel again', 'The other gods rescued her. Zeus would have left her there for eternity', 'He realized how much he loved her and needed her', 'medium'],
      ['Athena', 'Who is Athena\'s mother?', 'The Titaness Metis', 'The goddess Hera', 'The goddess Aphrodite', 'The Titaness Leto', 'easy'],
      ['Athena', 'Why did Zeus swallow Athena\'s mother?', 'Animals had prophesized that she would have a son that would overthrow Zeus', 'She was plotting to help Hera overthrow Zeus', 'She turned into a bird and Zeus became a snake and captured her', 'She disguised herself as an apple and Zeus ate her by mistake', 'medium'],
      ['Athena', 'What was Athena\'s worst character trait?', 'Jealousy', 'Selfishness', 'Anger', 'Greed', 'easy'],
      ['Athena', 'Which god did Athena hate the most and enjoyed beating in battles?', 'Ares', 'Poseidon', 'Zeus', 'Apollo', 'easy'],
      ['Athena', 'Why did Athena feel the need to visit Arachne?', 'Arachne was bragging she was better than Athena at weaving', 'Zeus was their father', 'Arachne was inventing spiders', 'Ares kidnapped Arachne and Arachne prayed for Athena to save her', 'medium'],
      ['Apollo and Artemis', 'Who are the parents of these twin gods?', 'Leto and Zeus', 'Hera and Zeus', 'Aphrodite and Ares', 'Demeter and Zeus', 'easy'],
      ['Apollo and Artemis', 'Artemis is famous for shooting her silver bow four times. What can we tell from the text about the bow?', 'It was powerful', 'The golden bow and arrows were a special gift from Zeus and Hephaestus', 'The bow was so beautiful that her foes would fall in awe of its great beauty', 'She used it to destroy the mortal Actaeon', 'medium'],
      ['Apollo and Artemis', 'What did Pan give Artemis?', 'Hunting dogs', 'Silver bow and arrows', 'Golden chariot drawn by golden ponies', 'White stags', 'medium'],
      ['Apollo and Artemis', 'Artemis tells Zeus, "I wish to be your maiden always, never a woman." This shows Artemis\'s refusal to...', 'Grow up and become an adult', 'Give up her divinity and become a mortal', 'Stop hunting and learn to cook', 'Give her toys away', 'medium'],
      ['Aphrodite', 'Aphrodite thinks of nothing but...', 'love', 'work', 'beauty', 'revenge', 'easy'],
      ['Aphrodite', 'What two things mixed together to form Aphrodite?', 'Uranus\'s blood and sea water', 'Cronus\'s blood and sea water', 'Zeus\'s blood and sea water', 'Athena\'s wisdom and an olive tree', 'medium'],
      ['Aphrodite', 'Who forced Hephaestus to step up and try and woo Aphrodite?', 'Hera', 'Zeus', 'Poseidon', 'Artemis', 'medium'],
      ['Aphrodite', 'What was Aphrodite\'s reaction when Poseidon "claimed" her?', 'She smiled and said nothing', 'She was so happy she cried', 'She yelled and begged Zeus not to let Poseidon take her away', 'She fell into a deep sleep', 'medium'],
      ['Aphrodite', 'How did Aphrodite show she would marry Hephaestus?', 'She kissed him', 'She said yes', 'She walked away', 'She told the other gods she would marry him', 'easy'],
      ['Ares', 'When Hera and Zeus realized baby Ares was a handful, how did they handle his upbringing?', 'Found a mountain nymph named Thero to be his nanny', 'Sent him to be raised by the titan Thanos', 'They tossed him down Mt. Olympus, where he fell into the sea and was raised by sea nymphs', 'Gave him to the Spartans to raise as a warrior', 'medium'],
      ['Ares', 'Why was it ironic that Ares was considered the god of courage?', 'In one on one combat he runs away like a coward', 'He was the god of so many other things', 'He is really very peaceful at heart and is misunderstood', 'He always needed other gods to fight his battles for him', 'medium'],
      ['Ares', 'What do Ares\' sons Phobos and Deimos represent?', 'Fear and panic', 'End and beginning', 'Death and destruction', 'War and peace', 'easy'],
      ['Ares', 'Which of these groups really did not worship Ares?', 'Greeks', 'Spartans', 'Amazons', 'Thracians', 'hard'],
      ['Ares', 'What happened to Cadmus after he killed one of Ares\' dragons?', 'Ares transformed Cadmus and his wife Harmonia into snakes', 'Cadmus became king of the dragons', 'Cadmus was placed in the sky as a constellation', 'Ares transformed him into a dragon as a replacement', 'hard'],
      ['Ares', 'Ares and Poseidon get in a big fight. What was the outcome?', 'Ares is put on trial for killing Poseidon\'s son, Ares is found innocent', 'Poseidon and Ares are put in timeout in Tartarus', 'Ares writes an apology note to Poseidon', 'Ares is beat up and vanquished from Mt. Olympus', 'hard'],
      ['Ares', 'What happened to Ares when he went to stop the giants from destroying the world?', 'The giants destroyed Ares\' chariot and kidnapped the god of war', 'He won the heart of Aphrodite for his bravery', 'Ares took a vacation and let Athena clean up the mess', 'He defeated all the giants single-handedly', 'medium'],
      ['Ares', 'Who finally rescued Ares from his captors?', 'Hermes', 'Hephaestus', 'Hera', 'Zeus', 'medium'],
      ['Ares', 'Ares\' second dragon son was sent to Colchis to guard what magical item?', 'Golden Fleece', 'Artemis\'s Bow', 'Hydra\'s Crown', 'Zeus\'s Lightning Bolt', 'medium'],
      ['Ares', 'How did Athena try to protect Cadmus from Ares?', 'Showed him how to make fighters by planting dragon teeth', 'Taught him to fight like a god', 'Gave him a shield and sword', 'Showed him how to disguise the bushes to look like a dragon', 'hard'],
      ['Hephaestus', 'What did Hera hope for with the birth of Hephaestus?', 'A child, so beautiful and gifted, Zeus would forget about other women', 'A great warrior to destroy the Titans', 'A wise scholar to outwit all of Zeus\'s enemies', 'A master craftsman who would amaze the gods with his creations', 'medium'],
      ['Hephaestus', 'What did Hera do to Hephaestus when he was born?', 'Tossed him down Mt. Olympus, where he fell for a night and a day', 'Tossed him into the sea where Poseidon found him and cared for him', 'Tossed him into the Underworld with Hades', 'Had Hermes fly him to the other side of the world where he was raised by druids', 'easy'],
      ['Hephaestus', 'How did Hephaestus\'s handiwork become known to the gods?', 'He made a necklace for Thetis, which was noticed by Hera', 'He made Poseidon a new trident for a battle with The Titans', 'Hephaestus found Zeus\'s thunderbolt after Hera had hidden it', 'He crafted a golden throne that trapped Hera when she sat on it', 'medium'],
      ['Hephaestus', 'What natural phenomena is a result of Hephaestus\'s work?', 'Volcanoes', 'Tsunamis', 'Droughts', 'Asteroids impacting earth', 'easy'],
      ['Hermes', 'Who tried to tell Apollo that his cows had been stolen?', 'Crows', 'An old farmer', 'Nobody, Apollo found them in a cave', 'A shepherd tending his flock nearby', 'medium'],
      ['Hermes', 'What character archetype does Hermes represent?', 'Herald', 'Shadow', 'Hero', 'Ally', 'hard'],
      ['Hermes', 'What is the best trait to describe Hermes\' behavior throughout the myth?', 'Witty', 'Dimwitted', 'Jealous', 'Honest', 'easy'],
      ['Hermes', 'What devious idea did Hermes give Zeus?', 'Disguise himself and mingle with the mortals', 'Hide Apollo\'s cows', 'Hermes wished to answer the pantheon', 'That Hermes was so smart that he could be the messenger god', 'medium'],
      ['Hermes', 'What did Hermes trade Apollo for his golden staff?', 'Pipes', 'Lyre', 'Cows', 'His winged sandals', 'medium'],
      ['Demeter', 'The main purpose of the Demeter myth is to...', 'tell the story of why we have the seasons', 'show how important Demeter was to growing things', 'show how much Zeus loved her', 'tell the story of fruit in the Underworld', 'easy'],
      ['Demeter', 'Who stole Persephone from Demeter?', 'Hades', 'Poseidon', 'Zeus', 'Ares', 'easy'],
      ['Demeter', 'What is the Law of the Abode?', 'If you eat food in the Underworld you have to stay in the Underworld', 'If you pick flowers in the Underworld you have to stay in the Underworld', 'If you sleep in the Underworld you have to stay in the Underworld', 'If you take your shoes off in the Underworld you have to stay in the Underworld', 'medium'],
      ['Demeter', 'What did Zeus see and hear that made him realize that he needed to settle the dispute over Persephone?', 'He looked down upon the earth. Nothing grew', 'Demeter was running away from Poseidon', 'Hera would not stop crying', 'Hephaestus was making noise making lightning bolts', 'medium'],
      ['Demeter', 'Persephone and Demeter view the outcome of this myth in different ways. How did they differ?', 'Persephone told Demeter be happy for the time we have together while Demeter cried, "I suffer!"', 'Demeter organized a revolt against Hades while Persephone begged her mother not to hurt Hades', 'Demeter rejoiced that Persephone found a husband while Persephone was sad to be married to Hades', 'Both were equally happy with the compromise Zeus created', 'hard'],
      ['Prometheus', 'What does Prometheus do to annoy Zeus at the beginning of the myth?', 'Ask questions', 'Teach man to melt metal', 'Steal food from the gods\' table', 'Refuse to bow before Zeus', 'easy'],
      ['Prometheus', 'What was Zeus\'s reason for keeping man hidden in "ignorance and darkness?"', 'Man was innocent and happy', 'Man was not mature enough to handle the responsibility', 'Man needed darkness to rest', 'Zeus feared man would become more powerful than the gods', 'medium'],
      ['Prometheus', 'Why was man made?', 'To worship the Gods', 'To build ships and cities', 'To occupy the empty lands', 'To hunt the animals that overpopulated the earth', 'easy'],
      ['Prometheus', 'In what mountain range was Prometheus dragged off to?', 'Caucasus', 'Appalachian', 'Alps', 'Olympus', 'medium'],
      ['Prometheus', 'At the beginning of the myth, Prometheus was...', 'a young Titan, no great admirer of Zeus', 'an old Titan, tired of Hera', 'a loyal servant of Zeus who later rebelled', 'a god who had been banished from Olympus', 'medium'],
      ['Prometheus', 'What was man\'s initial reaction to the gift of fire?', 'They were frightened of the fire and asked for Prometheus to take it away', 'They danced and created many stories about fire\'s magic properties', 'Man hid the fire because they knew the gods would be angry', 'They immediately began cooking food and forging tools', 'medium'],
      ['Prometheus', 'Who made the chains that bound Prometheus to the mountain?', 'Hephaestus', 'Zeus', 'Hercules', 'The Cyclopes', 'medium'],
      ['Prometheus', 'How does Prometheus describe fire to man?', 'It is an ill-natured spirit, a little brother of the sun', 'It is a demon from the center of the earth', 'It is a friend of your home', 'It is the center of your universe', 'hard'],
      ['Prometheus', 'Who finally freed Prometheus from his imprisonment and torture?', 'Hercules', 'Hermes', 'Aphrodite', 'Zeus, after Prometheus revealed a prophecy', 'easy'],
      ['Prometheus', 'Prometheus is a symbol of...', 'sacrifice', 'arrogance', 'envy', 'selfishness', 'easy'],
      ['Hades', 'The main idea of this myth is...', 'to describe Greeks\' ideas of the afterlife', 'to teach others how to prepare the dead for their trip to the Underworld', 'to share stories about Hades', 'to help you understand why Hades hates his brothers', 'easy'],
      ['Hades', 'Why did you have to leave a coin under the tongue of the deceased?', 'To pay Charon to carry the dead across the River Styx', 'To pay for the burial', 'To pay Hades for keeping the dead', 'To bribe Cerberus to let them pass', 'easy'],
      ['Hades', 'Where did those judged to be of "unusual virtue" spend their time in the Underworld?', 'Elysian Fields', 'Tartarus', 'Erebus', 'Field of Asphodel', 'medium'],
      ['Hades', 'How is Tantalus\' punishment tied to Sisyphus\' punishment?', 'Tantalus is stuck for as long as Sisyphus has to roll his stone', 'They are not tied together, this is a trick question', 'Sisyphus is pushing the rock away from Tantalus', 'Tantalus has to drink away the river blocking Sisyphus', 'hard']
    ];
    
    battleQuestions.forEach(q => {
      db.run(`INSERT INTO battle_questions (god_associated, question_text, correct_answer, wrong_answer_1, wrong_answer_2, wrong_answer_3, difficulty) 
              VALUES (?, ?, ?, ?, ?, ?, ?)`, q);
    });
    
    console.log(`✅ Battle Arena questions seeded (${battleQuestions.length} questions)`);
  } else {
    console.log(`✅ Battle Arena questions already exist (${questionCount} questions)`);
  }

  console.log('✅ Reference data seeded successfully');
}

function seedBadges() {
  const badgeCount = db.exec('SELECT COUNT(*) FROM badges_ref');
  const count = badgeCount[0] ? badgeCount[0].values[0][0] : 0;
  
  if (count > 0) {
    console.log(`✅ Hall of Honor badges already exist (${count} badges)`);
    return;
  }

  console.log('🏅 Seeding Hall of Honor badges...');

  // [badge_id, name, description, category, row, col, icon, unlock_type, unlock_value, age, is_ring]
  const badges = [
    // Row 1: Curriculum Foundations
    ['found_pantheon', 'Pantheon', 'Unlock all 13 gods in the Archaic Age.', 'foundations', 1, 1, '🏛️', 'god_unlock_count', '13', 'archaic', 0],
    ['found_cartographer', 'Cartographer', 'Upload a hand-drawn map of your civilization.', 'foundations', 1, 2, '🗺️', 'map_uploaded', '1', 'archaic', 0],
    ['found_scholar', 'Scholar', 'Earn 45 or more points in Membean.', 'foundations', 1, 3, '📖', 'membean_points', '45', 'archaic', 1],
    ['found_developer', 'Developer', 'Build every building available in your current Age.', 'foundations', 1, 4, '🔨', 'building_count', 'all_archaic', 'archaic', 1],
    ['found_adventurer', 'Adventurer', 'Complete the Hephaestus, Artemis, and Demeter side quests.', 'foundations', 1, 5, '🧭', 'side_quest_count', 'archaic_all', 'archaic', 1],
    ['found_citizen', 'Citizen', 'Earn citizenship points from your teacher for outstanding character.', 'foundations', 1, 6, '🏅', 'citizenship_points', '1', 'any', 0],

    // Row 2: Olympian Mastery I
    ['god_zeus', 'Zeus', 'Complete the Zeus bonus assignment.', 'olympian_1', 2, 1, '⚡', 'god_bonus', 'zeus', 'archaic', 0],
    ['god_poseidon', 'Poseidon', 'Complete the Poseidon bonus assignment.', 'olympian_1', 2, 2, '🔱', 'god_bonus', 'poseidon', 'archaic', 0],
    ['god_hera', 'Hera', 'Complete the Hera bonus assignment.', 'olympian_1', 2, 3, '👑', 'god_bonus', 'hera', 'archaic', 0],
    ['god_athena', 'Athena', 'Complete the Athena bonus assignment.', 'olympian_1', 2, 4, '🦉', 'god_bonus', 'athena', 'archaic', 0],
    ['god_apollo', 'Apollo', 'Complete the Apollo bonus assignment.', 'olympian_1', 2, 5, '☀️', 'god_bonus', 'apollo', 'archaic', 0],
    ['god_artemis', 'Artemis', 'Complete the Artemis bonus assignment.', 'olympian_1', 2, 6, '🏹', 'god_bonus', 'artemis', 'archaic', 0],

    // Row 3: Olympian Mastery II
    ['god_ares', 'Ares', 'Complete the Ares bonus assignment.', 'olympian_2', 3, 1, '⚔️', 'god_bonus', 'ares', 'archaic', 0],
    ['god_aphrodite', 'Aphrodite', 'Complete the Aphrodite bonus assignment.', 'olympian_2', 3, 2, '🐚', 'god_bonus', 'aphrodite', 'archaic', 0],
    ['god_hephaestus', 'Hephaestus', 'Complete the Hephaestus bonus assignment.', 'olympian_2', 3, 3, '🔨', 'god_bonus', 'hephaestus', 'archaic', 0],
    ['god_hermes', 'Hermes', 'Complete the Hermes bonus assignment.', 'olympian_2', 3, 4, '👟', 'god_bonus', 'hermes', 'archaic', 0],
    ['god_demeter', 'Demeter', 'Complete the Demeter bonus assignment.', 'olympian_2', 3, 5, '🌾', 'god_bonus', 'demeter', 'archaic', 0],
    ['god_hades', 'Hades', 'Complete the Hades bonus assignment.', 'olympian_2', 3, 6, '💀', 'god_bonus', 'hades', 'archaic', 0],

    // Row 4: Classical Age Content — one badge per myth (85% threshold: quiz + reading guide + creative/CER)
    ['class_pandora', 'Pandora', "Earn 85% or more of total points across the Pandora's Box reading guide, quiz, and creative assignment.", 'classical', 4, 1, '🏺', 'myth_score_85', 'Pandora', 'classical', 0],
    ['class_phaethon', 'Phaethon', "Earn 85% or more of total points across the Phaethon's Chariot reading guide, quiz, and creative assignment.", 'classical', 4, 2, '☀️', 'myth_score_85', 'Phaethon', 'classical', 0],
    ['class_orpheus', 'Orpheus', 'Earn 85% or more of total points across the Orpheus & Eurydice reading guide, quiz, and creative assignment.', 'classical', 4, 3, '🎵', 'myth_score_85', 'Orpheus', 'classical', 0],
    ['class_echo', 'Echo & Narcissus', 'Earn 85% or more of total points across the Echo & Narcissus reading guide, quiz, and creative assignment.', 'classical', 4, 4, '🪞', 'myth_score_85', 'Echo and Narcissus', 'classical', 0],
    ['class_icarus', 'Icarus', 'Earn 85% or more of total points across the Icarus & Daedalus reading guide, quiz, and creative assignment.', 'classical', 4, 5, '🪶', 'myth_score_85', 'Icarus', 'classical', 0],
    ['class_psyche', 'Eros & Psyche', 'Earn 85% or more of total points across the Eros & Psyche reading guide, quiz, and creative assignment.', 'classical', 4, 6, '🦋', 'myth_score_85', 'Eros and Psyche', 'classical', 0],
    ['class_constellations', 'Constellations', 'Earn 85% or more of total points across the Constellations reading guide, quiz, and creative assignment.', 'classical', 4, 7, '⭐', 'myth_score_85', 'Constellations', 'classical', 0],

    // Row 5: Battle Arena Glory
    ['battle_warrior', 'Warrior', 'Win your first battle in the Arena.', 'battle', 5, 1, '🗡️', 'battle_wins', '1', 'archaic', 0],
    ['battle_champion', 'Champion', 'Win 5 battles in the Arena.', 'battle', 5, 2, '⚔️', 'battle_wins', '5', 'archaic', 0],
    ['battle_gladiator', 'Gladiator', 'Win 10 battles in the Arena.', 'battle', 5, 3, '🪖', 'battle_wins', '10', 'archaic', 0],
    ['battle_sudden_death', 'Sudden Death Victor', 'Win a sudden death round in the Arena.', 'battle', 5, 4, '⚡', 'battle_sudden_death', '1', 'archaic', 0],
    ['battle_comeback', 'Comeback Kid', 'Win a battle after falling behind 0-2.', 'battle', 5, 5, '🔥', 'battle_comeback', '1', 'archaic', 0],
    ['battle_streak', 'Streak Master', 'Win 5 battles in a row without losing.', 'battle', 5, 6, '🔥', 'battle_streak', '5', 'archaic', 0],

    // Row 6: Heroes & Legends
    ['hero_theseus', 'Conqueror of the Labyrinth', 'Reach the top hero rank on the Theseus Labyrinth voyage.', 'heroes', 6, 1, '🌀', 'heroic_journey_rank', 'theseus', 'heroic', 0],
    ['hero_perseus', 'Master of Medusa', 'Reach the top hero rank on the Perseus Monster voyage.', 'heroes', 6, 2, '🐍', 'heroic_journey_rank', 'perseus', 'heroic', 0],
    ['hero_jason', 'Hero of the Argo', 'Reach the top hero rank on the Jason Voyage Log.', 'heroes', 6, 3, '⚓', 'heroic_journey_rank', 'jason', 'heroic', 0],
    ['hero_hercules', 'Champion of the Labors', 'Reach the top hero rank on the Hercules 12 Labors.', 'heroes', 6, 4, '💪', 'heroic_journey_rank', 'hercules', 'heroic', 0],
    ['special_pioneer', 'Pioneer', 'Be the first student in your class period to reach the Classical Age.', 'heroes', 6, 5, '🚩', 'first_to_classical', '1', 'archaic', 0],
    ['special_legend', 'Legend', 'Earn all other badges in the Hall of Honor.', 'heroes', 6, 6, '👑', 'all_badges', 'all', 'any', 0],

    // Row 7: Honors & Distinctions
    ['honor_fate_breaker', 'Fate Breaker', 'Your alliance uses a Reverse Card to cancel a negative Fate.', 'honors', 7, 1, '🔄', 'reverse_card_used', '1', 'any', 0],
    ['honor_trader', 'Trader', 'Complete a trade in the Trade System.', 'honors', 7, 2, '⚖️', 'trade_completed', '1', 'classical', 0],
    ['god_prometheus', 'Prometheus', 'Complete the Prometheus bonus assignment with 70% or higher.', 'honors', 7, 3, '🔥', 'god_bonus', 'prometheus', 'archaic', 0],
  ];

  const stmt = 'INSERT INTO badges_ref (badge_id, badge_name, description, category, row_number, col_number, icon, unlock_type, unlock_value, age_available, is_ring_badge) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)';
  
  badges.forEach(b => {
    db.run(stmt, b);
  });

  console.log(`✅ Hall of Honor badges seeded (${badges.length} badges)`);
}

function seedClassicalData() {
  console.log('🏛️ Checking Classical Age data...');
  
  // === CLASSICAL BUILDINGS ===
  try {
    const classicalBuildingsCheck = db.exec("SELECT COUNT(*) FROM buildings_ref WHERE age_available = 'Classical'");
    const classicalBuildingsExist = classicalBuildingsCheck[0] && classicalBuildingsCheck[0].values[0][0] > 0;
    
    if (!classicalBuildingsExist) {
      console.log('🏗️ Seeding Classical buildings...');
      // Need to get the building IDs for prerequisites
      // Town Center = 1, Library = 2, House = 3, Wooden Wall = 4, Stone Wall = 5, Dock = 6
      const classicalBuildings = [
        // Transport Ship: 382 pts (was 220, +55% +12% rebalance), requires Dock (6), Poseidon themed
        ['Transport Ship', 382, 6, 'Poseidon', 0, 1, 'Classical', 0, 0, 0, 0, 0, 0, 'Ocean-going vessel for trade and exploration. Requires Dock. Enables Classical trade routes.'],
        // Armory: 521 pts (was 300, +55% +12% rebalance), requires Library (2), Hephaestus themed, +150 battle bonus
        ['Armory', 521, 2, 'Hephaestus', 0, 1, 'Classical', 150, 0, 0, 0, 1, 0, 'Weapons and armor forge. +150 battle bonus. Always active. Requires Library.'],
        // Theater: 208 pts (was 120, +55% +12% rebalance), requires Library (2), Apollo themed, +4% points (was 8%, V92 nerf)
        ['Theater', 208, 2, 'Apollo', 0, 1, 'Classical', 0, 0.04, 48, 72, 0, 0, 'Cultural center for drama and music. +4% point bonus when active. Requires Library.'],
        // Agora: 139 pts (was 80, +55% +12% rebalance), requires Town Center (1), Hermes themed, +2% (was 5%, V92 nerf)
        ['Agora', 139, 1, 'Hermes', 0, 1, 'Classical', 0, 0.02, 48, 48, 0, 0, 'Marketplace and civic center. +2% point bonus when active. Requires Town Center.'],
        // Oracle: 260 pts (was 150, +55% +12% rebalance), requires Stone Wall (5), Apollo themed
        ['Oracle', 260, 5, 'Apollo', 0, 1, 'Classical', 0, 0, 0, 0, 0, 0, 'Sacred prophecy site. Grants 1 free fate re-spin per week. Requires Stone Wall.']
      ];

      classicalBuildings.forEach(b => {
        db.run(`INSERT INTO buildings_ref (building_name, cost_points, prerequisite_building_id, god_associated, requires_god_assignment, max_per_alliance, age_available, battle_bonus, point_bonus, active_duration_hours, cooldown_hours, always_active, required_for_age, description) 
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, b);
      });
      console.log('✅ Classical buildings seeded (5 buildings)');
    }
  } catch (err) {
    console.log('Classical buildings seed note:', err.message);
  }

  // === HEROIC AGE BUILDINGS ===
  try {
    const heroicBuildingsCheck = db.exec("SELECT COUNT(*) FROM buildings_ref WHERE age_available = 'Heroic'");
    const heroicBuildingsExist = heroicBuildingsCheck[0] && heroicBuildingsCheck[0].values[0][0] > 0;
    
    if (!heroicBuildingsExist) {
      console.log('🏗️ Seeding Heroic buildings...');
      // Look up prerequisite IDs by name (safer than hardcoded IDs)
      const getIdByName = (name) => {
        const row = db.exec(`SELECT building_id FROM buildings_ref WHERE building_name = '${name}'`);
        return row[0] && row[0].values[0] ? row[0].values[0][0] : null;
      };
      const armoryId = getIdByName('Armory');
      const dockId = getIdByName('Dock');
      const theaterId = getIdByName('Theater');
      const oracleId = getIdByName('Oracle');

      // Format: [name, cost, prereq_id, god, requires_god_assignment, max_per_alliance, age, battle_bonus, point_bonus, active_hours, cooldown_hours, always_active, required_for_age, description]
      const heroicBuildings = [
        // Hero's Forge: 600 pts, requires Armory, Hephaestus, +200 battle bonus, always active
        ["Hero's Forge", 600, armoryId, 'Hephaestus', 0, 1, 'Heroic', 200, 0, 0, 0, 1, 0, "Where legendary weapons are crafted for heroes who dare to face the impossible. +200 battle bonus. Always active. Requires Armory."],
        // Harbor of the Argo: 525 pts, requires Dock, Poseidon, +6% points, 48h/48h activation
        ['Harbor of the Argo', 525, dockId, 'Poseidon', 0, 1, 'Heroic', 0, 0.06, 48, 48, 0, 0, "A grand harbor where the Argo was built. +6% point bonus when active. +1 Reverse Card on purchase. Requires Dock."],
        // Labyrinth Arena: 450 pts, requires Theater, Athena, +5% points, 36h/60h activation
        ['Labyrinth Arena', 450, theaterId, 'Athena', 0, 1, 'Heroic', 0, 0.05, 36, 60, 0, 0, "A training ground modeled after the Cretan Labyrinth. +5% point bonus when active. Requires Theater."],
        // Shrine of the Fates: 675 pts, requires Oracle, The Moirai, -35% negative fates, always active
        ['Shrine of the Fates', 675, oracleId, 'The Moirai', 0, 1, 'Heroic', 0, 0, 0, 0, 1, 0, "A sacred shrine where the three Fates weave destiny. -35% on negative fate outcomes (overrides Granary). Always active. Requires Oracle."]
      ];

      heroicBuildings.forEach(b => {
        db.run(`INSERT INTO buildings_ref (building_name, cost_points, prerequisite_building_id, god_associated, requires_god_assignment, max_per_alliance, age_available, battle_bonus, point_bonus, active_duration_hours, cooldown_hours, always_active, required_for_age, description) 
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, b);
      });
      console.log('✅ Heroic buildings seeded (4 buildings)');
    }
  } catch (err) {
    console.log('Heroic buildings seed note:', err.message);
  }

  // === MYTH PORTALS ===
  try {
    // Migrate myth_portals: add virtue columns if they don't exist
    try {
      db.exec("SELECT virtue_english FROM myth_portals LIMIT 0");
    } catch (e) {
      console.log('📜 Adding virtue columns to myth_portals...');
      try { db.run("ALTER TABLE myth_portals ADD COLUMN virtue_greek TEXT"); } catch(e2) {}
      try { db.run("ALTER TABLE myth_portals ADD COLUMN virtue_english TEXT"); } catch(e2) {}
      try { db.run("ALTER TABLE myth_portals ADD COLUMN virtue_description TEXT"); } catch(e2) {}
      try { db.run("ALTER TABLE myth_portals ADD COLUMN virtue_emoji TEXT"); } catch(e2) {}
      console.log('✅ Virtue columns added to myth_portals');
      // Force re-seed since old data won't have virtue info
      db.run('DELETE FROM myth_portals');
      console.log('📜 Cleared old portals for re-seed with virtue data');
    }

    const portalsCheck = db.exec('SELECT COUNT(*) FROM myth_portals');
    const portalsExist = portalsCheck[0] && portalsCheck[0].values[0][0] > 0;
    
    // Check if virtue columns exist and have data
    let needsReseed = !portalsExist;
    if (portalsExist) {
      try {
        const virtueCheck = db.exec("SELECT virtue_english FROM myth_portals LIMIT 1");
        if (!virtueCheck[0] || !virtueCheck[0].values[0][0]) needsReseed = true;
      } catch (e) {
        // Column doesn't exist yet — need to re-seed
        needsReseed = true;
      }
    }
    
    if (needsReseed) {
      // Clear old data if it exists without virtue columns
      if (portalsExist) {
        console.log('📜 Myth portals missing virtue data — re-seeding...');
        db.run('DELETE FROM myth_portals');
      }
      console.log('📜 Seeding myth portals...');
      const mythPortals = [
        [1, 'Pandora', "Pandora's Box", '🏺', '/images/classical/myths/Pandora.png', '#FFD700', 'The story of the first woman and the jar that unleashed suffering upon the world — yet Hope remained.', 'Σωφροσύνη', 'Temperance', 'She opened the jar on impulse — temperance is the restraint she lacked.', '🏺'],
        [2, 'Phaethon', "Phaethon's Chariot", '☀️', '/images/classical/myths/Phaethon.png', '#FF8C00', 'The tale of the boy who drove the sun chariot across the sky — and the catastrophe that followed.', 'Ταπεινοφροσύνη', 'Humility', 'He demanded the sun chariot beyond his ability — humility is knowing your limits.', '☀️'],
        [3, 'Orpheus & Eurydice', 'Orpheus & Eurydice', '🎵', '/images/classical/myths/Orpheus.png', '#8B5CF6', 'The greatest musician who descended into the Underworld to bring back his beloved — if only he could resist looking back.', 'Καρτερία', 'Resolve', 'He looked back and lost everything — resolve is the strength to trust the path.', '🎵'],
        [4, 'Echo & Narcissus', 'Echo & Narcissus', '🪞', '/images/classical/myths/Narcissus.png', '#EC4899', 'The nymph cursed to repeat others\' words and the beautiful youth who fell in love with his own reflection.', 'Γνῶθι Σαυτόν', 'Self-Knowledge', '"Know Thyself" — inscribed at Delphi. Narcissus was destroyed by not truly knowing himself.', '🪞'],
        [5, 'Icarus & Daedalus', 'Icarus & Daedalus', '🪶', '/images/classical/myths/Icarus.png', '#3B82F6', 'The master craftsman and his son who escaped the labyrinth on wings of wax — but flew too close to the sun.', 'Φρόνησις', 'Prudence', 'He ignored his father\'s wisdom — prudence is wisdom in the face of freedom.', '🪶'],
        [6, 'Eros & Psyche', 'Eros & Psyche', '💘', '/images/classical/myths/Psyche.png', '#EF4444', 'The mortal woman so beautiful she rivaled Aphrodite, and the god of love who fell for her.', 'Πίστις', 'Faith', 'She endured impossible trials — faith is trust through the darkness.', '🦋'],
        [7, 'Constellations', 'Callisto, Orion & Andromeda', '⭐', '/images/classical/myths/Orion.png', '#C0C0C0', 'The myths behind the stars — hunters, bears, and princesses placed in the heavens by the gods.', 'Κλέος', 'Glory', 'Heroes immortalized in the stars — glory that outlasts death, the ultimate Greek value.', '⭐']
      ];

      mythPortals.forEach(p => {
        db.run(`INSERT INTO myth_portals (myth_number, myth_name, display_name, icon_placeholder, icon_url, glow_color, description, virtue_greek, virtue_english, virtue_description, virtue_emoji)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, p);
      });
      console.log('✅ Myth portals seeded (7 portals)');
    }
  } catch (err) {
    console.log('Myth portals seed note:', err.message);
  }

  // === CLASSICAL MYTH QUIZ QUESTIONS ===
  // Portal IDs: 1=Pandora, 2=Phaethon, 3=Orpheus, 4=Echo&Narcissus, 5=Icarus, 6=Eros&Psyche, 7=Constellations
  try {
    const quizCheck = db.exec("SELECT COUNT(*) FROM myth_quiz_questions");
    const quizCount = quizCheck[0] ? quizCheck[0].values[0][0] : 0;
    
    if (quizCount === 0) {
      console.log('📝 Seeding myth quiz questions...');
      
      // Format: [portal_id, question_text, answer_a, answer_b, answer_c, answer_d, correct_answer]
      const quizQuestions = [
        // ==================== PANDORA (portal_id = 1) ====================
        [1, 'What is inside Pandora\'s box? p.64', 'Food and drink', 'Happiness, Joy and Cheer', 'Pain, Sorrow and Death', 'Gold, Silver and Jewels', 'c'],
        [1, 'What happens after Pandora opens the box? p.64', 'She is no longer hungry or thirsty', 'Everyone in the world is happy', 'Pandora becomes the most beautiful woman in the world', 'Trouble and woe comes into the world, as well as hope.', 'd'],
        [1, 'Pandora means... p.62', '"all knowing"', '"bringer of misfortune"', '"all-giving" or "all-gifted"', '"into darkness"', 'c'],
        [1, 'Who did Zeus send Pandora to? p.61', 'Prometheus', 'Hermes', 'Epimetheus', 'Hephaestus', 'c'],
        [1, 'What did Hermes tell Pandora when he gave her the box? p.61', '"Don\'t tell anybody about the box."', '"Open it when I tell you to."', '"Open it on a special day."', '"Never open it."', 'd'],
        [1, 'Finish this line: For though he can bear endless trouble... p.64', 'he cannot live with no hope at all.', 'he will have detention.', 'he will have to reset the wifi router.', 'he will be reborn in a heroic form.', 'a'],
        [1, 'After Zeus had condemned Prometheus for giving fire to man, he.... p.61', 'took a week off and went on vacation', 'ordered Hephaestus to make a girl out of clay', 'flew the sun chariot across the sky', 'sent a storm to earth to punish man', 'b'],
        [1, 'What was the most dangerous creature Pandora was able to shut in the box? p.64', 'Ignorance', 'Foreboding', 'Fear', 'Anger', 'b'],
        [1, 'Which god gave Pandora a golden box? p.61', 'Apollo', 'Hermes', 'Athena', 'Hestia', 'b'],
        [1, 'Which gift did Hera give to Pandora? p.61', 'Beauty', 'Wisdom', 'Curiosity', 'Strength', 'c'],

        // ==================== PHAETHON (portal_id = 2) ====================
        [2, 'In the Evslin book, why does Phaethon go to find his father? p.65', 'Phaethon is lost and asks to be saved by Apollo', 'Zeus wants to destroy Phaethon', 'Apollo calls for Phaethon to come see him', 'Epaphus, the son of Zeus, does not believe that Phaethon is the son of Apollo', 'd'],
        [2, 'According to Evslin, Phaethon does not make it to the palace of his father on his own, he needs help. How is Phaethon helped? p.68', 'Apollo sends his chariot to pick up Phaethon', 'Poseidon sends a helpful wave to lift Phaethon up to the sun', 'Four sun hawks carried Phaethon who laid on a rug', 'Hephaestus builds a floating disc to carry the young traveler to his father', 'c'],
        [2, 'Phaethon\'s father makes an unbreakable promise. What does the father figure swear to that makes it impossible to take his word back? p.70', 'The Elysian Fields', 'Zeus\'s name', 'Poseidon\'s Trident', 'The River Styx', 'd'],
        [2, 'How was the chariot finally stopped? p.76', 'Zeus struck the chariot down with a lightning bolt', 'The chariot crashed on the moon', 'Apollo took over and reined the horses in', 'Phaethon returned the chariot to the stable', 'a'],
        [2, 'Who came to mourn Phaethon and what did they become? p.76', 'Narcissus (brother); flower', 'Echo (sister); disappeared', 'Actaeon (cousin); stag', 'Heliades (yellow haired sisters); poplar trees', 'd'],
        [2, 'Phaethon\'s father felt ______________ when he realized the promise he agreed to would kill Phaethon. p.71', 'Joy', 'Envy', 'Regret', 'Pride', 'c'],
        [2, 'Which of these describes the horses that pull the sun chariot? p.71', 'Jet black with hot yellow eyes', 'Giant fire white with golden manes and golden hooves', 'Gray with black smoke from their noses', 'Small brown ponies with silver wings', 'b'],
        [2, 'What color are the nostrils of the chariot horses? p.71', 'Golden', 'Fire red', 'Ice blue', 'Jet black', 'b'],
        [2, 'What was Apollo\'s reaction to Phaethon\'s request to drive the chariot? p.70', 'He laughed and agreed', 'He yelled that it was impossible', 'He calmly said no', 'He offered to teach him first', 'b'],
        [2, 'What was the job of Apollo\'s birds? p.68', 'To pull the sun chariot', 'To guard the palace gates', 'To gather gossip', 'To deliver messages to Zeus', 'c'],

        // ==================== ORPHEUS & EURYDICE (portal_id = 3) — 10 questions (Verbal Reasoning v2) ====================
        // Q1-Q4: Analogies
        [3, 'ORPHEUS : LYRE :: ARCHER : ____________', 'Arrow', 'Bow', 'Target', 'Quiver', 'b', 'analogy', null, null],
        [3, 'MELODY : SILENCE :: LIGHT : ____________', 'Brightness', 'Candle', 'Darkness', 'Flame', 'c', 'analogy', null, null],
        [3, 'ORPHEUS : EURYDICE :: PROTECTOR : ____________', 'Warrior', 'Stranger', 'Beloved', 'Rival', 'c', 'analogy', null, null],
        [3, 'DESCENT : ASCENT :: TRUST : ____________', 'Faith', 'Loyalty', 'Doubt', 'Hope', 'c', 'analogy', null, null],
        // Q5-Q7: Reading Comprehension (passage_group = 1 links them together)
        [3, 'Based on the passage, why does the author describe the shades as having "hollow eyes empty of recognition"?', 'The dead no longer experience the emotions of the living', 'The shades have been in the Underworld so long they have forgotten Orpheus\'s world', 'The dead are angry at Orpheus for entering their world', 'The shades are trying to frighten Orpheus away', 'a', 'comprehension', 'Orpheus stood at the gates of the Underworld, his lyre clutched against his chest. The shades of the dead drifted past him like smoke, their hollow eyes empty of recognition. Cerberus, the three-headed guardian, lowered his massive heads and whimpered as Orpheus began to play. The music that poured from the strings was unlike anything heard in the land of the dead — it carried the warmth of sunlight, the scent of open meadows, and the memory of every joy Eurydice had ever brought him. Even Charon, the old ferryman who had carried a thousand souls without a flicker of emotion, paused at his oar and wept.', 1],
        [3, 'The passage states that Charon "had carried a thousand souls without a flicker of emotion." What does Charon\'s reaction to the music tell us?', 'Charon is easily distracted from his duties', 'Orpheus\'s music is powerful enough to reach even the most hardened heart', 'Charon secretly wanted to help Orpheus all along', 'The ferryman was tired and needed a reason to stop rowing', 'b', 'comprehension', null, 1],
        [3, 'The author describes Orpheus\'s music as carrying "the warmth of sunlight" and "the scent of open meadows." These details are most likely included to show the difference between ____________.', 'Orpheus\'s talent and Eurydice\'s beauty', 'the world of the living and the Underworld', 'music and silence', 'Cerberus and Charon', 'b', 'comprehension', null, 1],
        // Q8-Q10: Sentence Completion
        [3, 'Orpheus\'s music was so __________ that even the rivers stopped flowing to listen.', 'mournful', 'enchanting', 'thunderous', 'peculiar', 'b', 'sentence_completion', null, null],
        [3, 'After losing Eurydice a second time, Orpheus wandered in __________, refusing all comfort.', 'rage', 'confusion', 'grief', 'terror', 'c', 'sentence_completion', null, null],
        [3, 'The tale of Orpheus teaches that even the deepest love can be undone by a single moment of __________.', 'doubt', 'anger', 'pride', 'greed', 'a', 'sentence_completion', null, null],

        // ==================== ECHO & NARCISSUS (portal_id = 4) — 5 questions ====================
        [4, 'What did Narcissus hope to find as he wandered through the woods?', 'His way home', 'The Golden Fleece', 'The Minotaur', 'Someone as beautiful as himself', 'd'],
        [4, 'Which goddess enjoyed talking with Echo?', 'Hera', 'Hestia', 'Aphrodite', 'Demeter', 'a'],
        [4, 'Why was Echo punished?', 'She lied to Zeus about where Hera really was', 'She lied to Hera about where Zeus really was', 'She offended Aphrodite by hiding her water nymph', 'She tricked Narcissus into following her', 'b'],
        [4, 'Why was Echo so sad after Narcissus left her?', 'She could not hunt for food without him', 'She had lost her only friend', 'She could not call to him because of Hera\'s curse', 'She was lost in the forest', 'c'],
        [4, 'What happened to Narcissus?', 'He became king of Athens', 'He married Echo and they lived happily ever after', 'He fell in love with his own reflection and died', 'He was turned into a statue by Athena', 'c'],

        // ==================== ICARUS (portal_id = 5) ====================
        [5, 'Who built the Labyrinth? p.87', 'Zeus', 'Theseus', 'Daedalus', 'Minos', 'c'],
        [5, 'Why were Daedalus and Icarus imprisoned? p.88', 'They stole from the king', 'King Minos wanted to keep Daedalus\'s genius trapped on Crete', 'They tried to kill the Minotaur', 'They refused to build a temple', 'b'],
        [5, 'What did Daedalus use to build the wings? p.89', 'Metal and leather', 'Feathers and wax', 'Silk and wood', 'Leaves and clay', 'b'],
        [5, 'What warning did Daedalus give Icarus? p.89', 'Don\'t fly at night', 'Don\'t fly over the sea', 'Don\'t fly too close to the sun or too close to the sea', 'Don\'t fly faster than the birds', 'c'],
        [5, 'What happened to Icarus? p.90', 'He made it to safety', 'He flew too high, the wax melted, and he fell into the sea', 'He was caught by King Minos', 'He landed on Mount Olympus', 'b'],
        [5, 'What was the Minotaur? p.87', 'A giant snake', 'A three-headed dog', 'Half man, half bull', 'A flying horse', 'c'],
        [5, 'Who was King Minos? p.87', 'King of Athens', 'King of Sparta', 'King of Crete', 'King of Troy', 'c'],
        [5, 'Why didn\'t Daedalus and Icarus escape by boat? p.88', 'They couldn\'t swim', 'Minos controlled all the ships and searched them', 'The sea was too rough', 'There were sea monsters', 'b'],
        [5, 'What sea is named after Icarus? p.90', 'The Aegean Sea', 'The Mediterranean Sea', 'The Icarian Sea', 'The Red Sea', 'c'],
        [5, 'What is the main lesson of Icarus\'s story?', 'Never try to fly', 'Prudence — know the limits and find the wise middle path', 'Always obey your father', 'Technology is dangerous', 'b'],

        // ==================== EROS & PSYCHE (portal_id = 6) ====================
        [6, 'Which goddess was jealous of Psyche?', 'Athena', 'Aphrodite', 'Hera', 'Demeter', 'b'],
        [6, 'The goddess, insulted by Psyche\'s beauty, came up with a plan. What was her plan?', 'Send the giant Python to eat Psyche', 'Send her son Eros to pierce Psyche with an arrow', 'Trick Psyche into falling in love with a statue', 'Lock Psyche in a castle tower', 'b'],
        [6, 'What is Eros\' reaction to Aphrodite\'s plan?', 'He says its the best plan ever', 'It\'s a boring plan and he wants to do something better', 'He thinks it is a cruel trick', 'He tells Zeus about the plan', 'c'],
        [6, 'Eros finds Psyche to be beautiful. What happens when she opens her eyes and startles him?', 'He pokes her shoulder and she falls in love with the gardener.', 'He scratches his own hand.', 'He drops the arrow and flies away.', 'He disguises himself as a donkey.', 'b'],
        [6, 'What was Aphrodite\'s reaction to Eros\' mistake?', 'She praised Eros and said he was a good boy', 'She sent him to timeout in Tartarus', 'She sent Eros away and cast a curse on Psyche', 'She shrugged her shoulders and said, "Better luck next time."', 'c'],
        [6, 'What was the curse that Aphrodite put on Psyche?', 'Cast an invisible hedge of thorns around Psyche, so no suitor would come close', 'Turned her invisible', 'Made Psyche jealous of her own reflection', 'Turned Psyche into a bear and left her in the forest', 'a'],
        [6, 'What was Eros\' response to Aphrodite\'s curse?', 'He celebrated her wise decision.', 'He became angry and refused to fire any more arrows.', 'He left Mount Olympus.', 'He went to sit with Psyche and console her.', 'b'],
        [6, 'What idea did Psyche\'s sisters place in her head?', 'Eros was a monster', 'Eros was just her imagination', 'Eros was a mortal', 'Eros was tricking her', 'a'],
        [6, 'What were the consequences of Psyche shining a lamp on Eros?', 'Eros smiles and hugs her', 'Eros yells, "Wretched girl - you are not ready to accept love."', 'Eros is blinded by the mortal light.', 'Eros cries and sacrifices Psyche to Aphrodite', 'b'],
        [6, 'According to the book, which is NOT a possible ending for Psyche\'s story?', 'Everything disappears and she wanders forever, transforming into an owl', 'She turned into a bat and lives in old ruins', 'Eros forgives her and she helps him create love in the world', 'She lives to be an old lady in a castle, never finding love', 'd'],

        // ==================== CONSTELLATIONS (portal_id = 7) ====================
        [7, 'Who shot Orion?', 'Artemis', 'Apollo', 'Athena', 'Ares', 'a'],
        [7, 'What special ability did Orion possess?', 'He was a great hunter', 'He was friends with Apollo', 'He could fly', 'He walked on water', 'a'],
        [7, 'Which animal chased Orion?', 'Scorpion', 'Python', 'Ram', 'Dog', 'a'],
        [7, 'What is Callisto?', 'Nymph', 'Fairy', 'Elf', 'Hobbit', 'a'],
        [7, 'Who turned Callisto into a she-bear?', 'Zeus', 'Hera', 'Athena', 'Aphrodite', 'b'],
        [7, 'What scene depicts Callisto\'s fate in the woods?', 'Callisto\'s son about to shoot her in the woods.', 'Apollo hunting in the woods.', 'A bear about to attack Orion.', 'The original ending of the three little bears story', 'a'],
        [7, 'Cassiopeia gets in trouble because...', 'she brags about her daughter\'s beauty.', 'she hides seeds from Demeter.', 'she steals Poseidon\'s trident.', 'she shoots her husband with Eros\'s love arrows.', 'a'],
        [7, 'Andromeda has to pay the price. What is her punishment?', 'Get eaten by Cetus the sea monster', 'Leave the country forever', 'No dessert after dinner', 'Get locked in a tower for twenty years', 'a'],
        [7, 'Who saves Andromeda from her punishment?', 'Perseus', 'Theseus', 'Daedalus', 'Icarus', 'a'],
        [7, 'What happens to Cassiopeia?', 'She is placed upside down in the sky', 'She is honored as a wonderful mother', 'She dies from sadness', 'She marries Poseidon', 'a']
      ];

      quizQuestions.forEach(q => {
        if (q.length > 7) {
          // New format with question_type, passage_text, passage_group
          db.run(`INSERT INTO myth_quiz_questions (portal_id, question_text, option_a, option_b, option_c, option_d, correct_answer, question_type, passage_text, passage_group)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, q);
        } else {
          // Legacy format (7 columns)
          db.run(`INSERT INTO myth_quiz_questions (portal_id, question_text, option_a, option_b, option_c, option_d, correct_answer)
                  VALUES (?, ?, ?, ?, ?, ?, ?)`, q);
        }
      });
      console.log('✅ Myth quiz questions seeded (' + quizQuestions.length + ' questions)');
    } else {
      // Check for missing questions and add them (handles new questions added after initial seed)
      console.log(`📝 Quiz questions exist (${quizCount}), checking for missing questions...`);
      
      // Detect column names (live DB may use answer_a vs option_a)
      let colA = 'option_a', colB = 'option_b', colC = 'option_c', colD = 'option_d';
      try {
        const tableInfo = db.exec("PRAGMA table_info(myth_quiz_questions)");
        const colNames = tableInfo[0] ? tableInfo[0].values.map(r => r[1]) : [];
        if (colNames.includes('answer_a')) {
          colA = 'answer_a'; colB = 'answer_b'; colC = 'answer_c'; colD = 'answer_d';
          console.log('  Using answer_a/b/c/d column names');
        } else {
          console.log('  Using option_a/b/c/d column names');
        }
      } catch(e) { console.log('  Column detection fallback:', e.message); }
      
      const allExpectedQuestions = [
        // Phaethon Q9 & Q10 (added Feb 25)
        [2, "What was Apollo's reaction to Phaethon's request to drive the chariot? p.70", 'He laughed and agreed', 'He yelled that it was impossible', 'He calmly said no', 'He offered to teach him first', 'b'],
        [2, "What was the job of Apollo's birds? p.68", 'To pull the sun chariot', 'To guard the palace gates', 'To gather gossip', 'To deliver messages to Zeus', 'c'],
      ];
      
      let added = 0;
      allExpectedQuestions.forEach(q => {
        const qText = q[1].replace(/'/g, "''");
        try {
          const exists = db.exec(`SELECT COUNT(*) FROM myth_quiz_questions WHERE portal_id = ${q[0]} AND question_text = '${qText}'`);
          const count = exists[0] ? exists[0].values[0][0] : 0;
          if (count === 0) {
            db.run(`INSERT INTO myth_quiz_questions (portal_id, question_text, ${colA}, ${colB}, ${colC}, ${colD}, correct_answer)
                    VALUES (?, ?, ?, ?, ?, ?, ?)`, q);
            added++;
            console.log(`  + Added missing question for portal ${q[0]}: "${q[1].substring(0, 50)}..."`);
          }
        } catch(e) {
          console.log(`  Quiz question insert error: ${e.message}`);
        }
      });
      if (added > 0) console.log(`✅ Added ${added} missing quiz questions`);
      else console.log('✅ All quiz questions up to date');
    }
  } catch (err) {
    console.log('Quiz questions seed note:', err.message);
  }

  // === ORPHEUS QUIZ V2 MIGRATION: Replace old standard questions with Verbal Reasoning format ===
  try {
    // Check if Orpheus already has the new format by looking for question_type column and analogy questions
    let needsOrpheusV2 = false;
    try {
      const orpheusCheck = db.exec("SELECT COUNT(*) FROM myth_quiz_questions WHERE portal_id = 3 AND question_type = 'analogy'");
      const analogyCount = orpheusCheck[0] ? orpheusCheck[0].values[0][0] : 0;
      if (analogyCount === 0) needsOrpheusV2 = true;
    } catch(e) {
      // question_type column might not exist yet on first run — migration above handles that
      needsOrpheusV2 = false; // Fresh DB will get new questions from seed
    }

    if (needsOrpheusV2) {
      console.log('📝 Migrating Orpheus quiz to Verbal Reasoning v2...');
      // Delete old Orpheus questions
      db.run('DELETE FROM myth_quiz_questions WHERE portal_id = 3');
      
      // Detect column names
      let colA = 'option_a', colB = 'option_b', colC = 'option_c', colD = 'option_d';
      try {
        const tableInfo = db.exec("PRAGMA table_info(myth_quiz_questions)");
        const colNames = tableInfo[0] ? tableInfo[0].values.map(r => r[1]) : [];
        if (colNames.includes('answer_a')) {
          colA = 'answer_a'; colB = 'answer_b'; colC = 'answer_c'; colD = 'answer_d';
        }
      } catch(e) {}

      const orpheusPassage = 'Orpheus stood at the gates of the Underworld, his lyre clutched against his chest. The shades of the dead drifted past him like smoke, their hollow eyes empty of recognition. Cerberus, the three-headed guardian, lowered his massive heads and whimpered as Orpheus began to play. The music that poured from the strings was unlike anything heard in the land of the dead — it carried the warmth of sunlight, the scent of open meadows, and the memory of every joy Eurydice had ever brought him. Even Charon, the old ferryman who had carried a thousand souls without a flicker of emotion, paused at his oar and wept.';

      const orpheusV2 = [
        [3, 'ORPHEUS : LYRE :: ARCHER : ____________', 'Arrow', 'Bow', 'Target', 'Quiver', 'b', 'analogy', null, null],
        [3, 'MELODY : SILENCE :: LIGHT : ____________', 'Brightness', 'Candle', 'Darkness', 'Flame', 'c', 'analogy', null, null],
        [3, 'ORPHEUS : EURYDICE :: PROTECTOR : ____________', 'Warrior', 'Stranger', 'Beloved', 'Rival', 'c', 'analogy', null, null],
        [3, 'DESCENT : ASCENT :: TRUST : ____________', 'Faith', 'Loyalty', 'Doubt', 'Hope', 'c', 'analogy', null, null],
        [3, 'Based on the passage, why does the author describe the shades as having "hollow eyes empty of recognition"?', 'The dead no longer experience the emotions of the living', 'The shades have been in the Underworld so long they have forgotten Orpheus\'s world', 'The dead are angry at Orpheus for entering their world', 'The shades are trying to frighten Orpheus away', 'a', 'comprehension', orpheusPassage, 1],
        [3, 'The passage states that Charon "had carried a thousand souls without a flicker of emotion." What does Charon\'s reaction to the music tell us?', 'Charon is easily distracted from his duties', 'Orpheus\'s music is powerful enough to reach even the most hardened heart', 'Charon secretly wanted to help Orpheus all along', 'The ferryman was tired and needed a reason to stop rowing', 'b', 'comprehension', null, 1],
        [3, 'The author describes Orpheus\'s music as carrying "the warmth of sunlight" and "the scent of open meadows." These details are most likely included to show the difference between ____________.', 'Orpheus\'s talent and Eurydice\'s beauty', 'the world of the living and the Underworld', 'music and silence', 'Cerberus and Charon', 'b', 'comprehension', null, 1],
        [3, 'Orpheus\'s music was so __________ that even the rivers stopped flowing to listen.', 'mournful', 'enchanting', 'thunderous', 'peculiar', 'b', 'sentence_completion', null, null],
        [3, 'After losing Eurydice a second time, Orpheus wandered in __________, refusing all comfort.', 'rage', 'confusion', 'grief', 'terror', 'c', 'sentence_completion', null, null],
        [3, 'The tale of Orpheus teaches that even the deepest love can be undone by a single moment of __________.', 'doubt', 'anger', 'pride', 'greed', 'a', 'sentence_completion', null, null],
      ];

      orpheusV2.forEach(q => {
        db.run(`INSERT INTO myth_quiz_questions (portal_id, question_text, ${colA}, ${colB}, ${colC}, ${colD}, correct_answer, question_type, passage_text, passage_group)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, q);
      });
      console.log('✅ Orpheus quiz migrated to Verbal Reasoning v2 (10 questions)');
    }
  } catch (err) {
    console.log('Orpheus V2 migration note:', err.message);
  }
  try {
    const classicalFatesCheck = db.exec("SELECT COUNT(*) FROM fates_ref WHERE age_available = 'Classical'");
    const classicalFatesCount = classicalFatesCheck[0] ? classicalFatesCheck[0].values[0][0] : 0;
    
    if (classicalFatesCount !== 24) {
      if (classicalFatesCount > 0) {
        console.log(`⚠️ Found ${classicalFatesCount} Classical fates (expected 24), re-seeding...`);
        db.run("DELETE FROM fates_ref WHERE age_available = 'Classical'");
        db.run("DELETE FROM fate_choices WHERE fate_id NOT IN (SELECT fate_id FROM fates_ref)");
      }
      console.log('🎲 Seeding Classical fates...');
      
      const classicalFates = [
        // Fate 21: Artemis Forest Fires (STEAL-CHOICE NEGATIVE — give pts to each)
        [21, "Artemis Forest Fires", 'steal_choice', "Forest fires in your land have angered Artemis. She is enraged and crushes your economy. You give points to each country.", 'Artemis', null, null, 0, 0, null, 0, null, null, null, null, 'Classical'],
        // Fate 22: Poseidon Fishing Storms (CHOICE NEGATIVE)
        [22, "Poseidon Fishing Storms", 'choice', "Your fishing boats have been very productive. So productive that Poseidon is getting upset with the amount of fish taken from the sea. Frequent storms damage your boats.", 'Poseidon', null, null, 0, 0, null, 0, null, null, null, null, 'Classical'],
        // Fate 23: Athena/Arachne Disorder (CHOICE NEGATIVE)
        [23, "Athena/Arachne Disorder", 'choice', "Your people are angry with Athena for her treatment of Arachne. The split between supporters and protesters is causing disorder.", 'Athena', null, null, 0, 0, null, 0, null, null, null, null, 'Classical'],
        // Fate 24: Ares Wild Boar Battle (BATTLE — 95% threat, ±40)
        [24, "Ares Wild Boar Battle", 'battle', "Ares sends wild boars to attack your village! Their tusks could do up to 40 points of damage. The boar's power is 95% of your country's total points.", 'Ares', null, null, 0, 0, null, 1, 0.95, 40, -40, "Wild boars with razor tusks charge through your village!", 'Classical'],
        // Fate 25: Hephaestus Ichor Discovery (CHOICE POSITIVE)
        [25, "Hephaestus Ichor Discovery", 'choice', "The lava from Hephaestus's forge has created a new scientific element, Ichor. It is an excellent new source of power.", 'Hephaestus', null, null, 0, 0, null, 0, null, null, null, null, 'Classical'],
        // Fate 26: Demeter's Depression (CHOICE NEGATIVE)
        [26, "Demeter's Depression", 'choice', "Persephone has disappeared, Demeter is depressed. Crops are failing across the land.", 'Demeter', null, null, 0, 0, null, 0, null, null, null, null, 'Classical'],
        // Fate 27: Kobalos Attack (BATTLE — 95% threat, Armory +10%)
        [27, "Kobalos Attack", 'battle', "Dionysus has been checking on his grapes. The mischievous Kobalos are running free through your village! They have 95% of your power. If you have an armory you get a bonus.", 'Dionysus', null, null, 0, 0, null, 1, 0.95, 35, -35, "Mischievous Kobalos steal everything in sight!", 'Classical'],
        // Fate 28: Constellation Blessing (STEAL-CHOICE POSITIVE — steal from each)
        [28, "Constellation Blessing", 'steal_choice', "Your land is favored by the gods and you have been granted a constellation in the sky! You gain points from each country.", 'Zeus', null, null, 0, 0, null, 0, null, null, null, null, 'Classical'],
        // Fate 29: Countdown Your Fate (SPECIAL — teacher input)
        [29, "Countdown Your Fate", 'special', "The fates have decreed a game of wit and strategy! The citizen that wins shall gain the points.", 'The Moirai', null, null, 0, 0, null, 0, null, null, null, null, 'Classical'],
        // Fate 30: Power of Prometheus (SPECIAL — stored card)
        [30, "Power of Prometheus", 'special', "Prometheus stole fire from the gods — you now have the power to steal a fate from another country! Save this card.", 'Prometheus', null, null, 0, 0, null, 0, null, null, null, null, 'Classical'],
        // Fate 31: Hera Marriage Laws (CHOICE POSITIVE)
        [31, "Hera Marriage Laws", 'choice', "New laws make it easier for people to get married and give equal rights. Hera is ecstatic with your land!", 'Hera', null, null, 0, 0, null, 0, null, null, null, null, 'Classical'],
        // Fate 32: Reverse Card (SPECIAL — stored card)
        [32, "Reverse Card", 'special', "Reverse the points of any fate played against you! Turn the negative points into positive points.", 'The Moirai', null, null, 0, 0, null, 0, null, null, null, null, 'Classical'],
        // Fate 33: Hermes on Strike (CHOICE NEGATIVE)
        [33, "Hermes on Strike", 'choice', "Hermes is on strike! Angered by Hades, he will no longer conduct souls to the Underworld. Spirits roam your cities.", 'Hermes', null, null, 0, 0, null, 0, null, null, null, null, 'Classical'],
        // Fate 34: Giant Echion (BATTLE — 95% threat, -40 on loss, Armory bonus)
        [34, "Giant Echion", 'battle', "The giant Echion has found his way to your island! Using his great strength, he threatens your fishing fleet. His power is 95% of yours.", 'Prometheus', null, null, 0, 0, null, 1, 0.95, 40, -40, "Giant Echion towers over your village!", 'Classical'],
        // Fate 35: Dionysus Drought (STEAL-CHOICE NEGATIVE — lose to each)
        [35, "Dionysus Drought", 'steal_choice', "A severe drought has killed off many grape vines. Dionysus is upset. You lose points to each country.", 'Dionysus', null, null, 0, 0, null, 0, null, null, null, null, 'Classical'],
        // Fate 36: Cerastes Vipers (BATTLE — 95% threat, ±35)
        [36, "Cerastes Vipers", 'battle', "Cerastes, horned vipers, are causing chaos in your village! Many villagers have been bitten. Their attack is 95% of your power.", 'Ares', null, null, 0, 0, null, 1, 0.95, 35, -35, "Horned vipers slither through your streets!", 'Classical'],
        // Fate 37: Hestia's Blessing (CHOICE POSITIVE)
        [37, "Hestia's Blessing", 'choice', "Hestia has favored your land because it is so peaceful and welcoming. As the Goddess of the Hearth, she appreciates your balanced environment.", 'Hestia', null, null, 0, 0, null, 0, null, null, null, null, 'Classical'],
        // Fate 38: River Nymphs (CHOICE NEGATIVE)
        [38, "River Nymphs", 'choice', "River nymphs are causing chaos along your waterways. Boats are unable to move due to the nymphs playing rough with sailors.", 'Poseidon', null, null, 0, 0, null, 0, null, null, null, null, 'Classical'],
        // Fate 39: Athena's Olive Tree (CHOICE POSITIVE)
        [39, "Athena's Olive Tree", 'choice', "Athena has blessed your land with a sacred olive tree. Its fruit brings prosperity and its oil is prized across all of Greece.", 'Athena', null, null, 0, 0, null, 0, null, null, null, null, 'Classical'],
        // Fate 40: Dionysus Party Chaos (CHOICE NEGATIVE)
        [40, "Dionysus Party Chaos", 'choice', "Dionysus has caused chaos within your land with all of the partying. Large parties are disrupting your cities.", 'Dionysus', null, null, 0, 0, null, 0, null, null, null, null, 'Classical'],
        // Fate 41: Swamp Reptile (SPECIAL — teacher input, like Countdown)
        [41, "Swamp Reptile", 'special', "A massive reptile emerges from the swamps near your village! The fates decree a challenge to drive it away.", 'The Moirai', null, null, 0, 0, null, 0, null, null, null, null, 'Classical'],
        // Fate 42: Phaethon's Chariot (CHOICE — high swing +/-) 
        [42, "Phaethon's Chariot", 'choice', "Phaethon has lost control of the sun chariot and it races across your sky! The heat scorches your crops but the light reveals hidden treasures.", 'Apollo', null, null, 0, 0, null, 0, null, null, null, null, 'Classical'],
        // Fate 43: Orpheus's Lament (CHOICE NEGATIVE)
        [43, "Orpheus's Lament", 'choice', "The grief of Orpheus echoes through your land. His music is so sorrowful that your workers stop to weep, halting all productivity.", 'Apollo', null, null, 0, 0, null, 0, null, null, null, null, 'Classical'],
        // Fate 44: Pandora's Echo (STEAL-CHOICE POSITIVE — steal from each)
        [44, "Pandora's Echo", 'steal_choice', "A fragment of Pandora's box washes ashore. Inside, a wisp of Hope remains. You may share it with others or try to keep it all.", 'Athena', null, null, 0, 0, null, 0, null, null, null, null, 'Classical']
      ];

      classicalFates.forEach(f => {
        db.run(`INSERT INTO fates_ref (fate_number, fate_name, fate_type, description, god_associated, icon_url, point_effect, steals_from_others, gives_to_others, transfer_amount, is_battle, battle_threat_percent, battle_win_points, battle_lose_points, battle_description, age_available) 
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, f);
      });
      console.log('✅ Classical fates seeded (24 fates)');

      // === CLASSICAL FATE CHOICES (3 tiers per fate) ===
      console.log('🎲 Seeding Classical fate choices...');
      
      // Get the fate_ids for Classical fates (they may not be 21-44 if auto-increment differs)
      const classicalFateIds = {};
      const fateRows = db.exec("SELECT fate_id, fate_number FROM fates_ref WHERE age_available = 'Classical'");
      if (fateRows[0]) {
        fateRows[0].values.forEach(row => {
          classicalFateIds[row[1]] = row[0]; // fate_number -> fate_id
        });
      }

      const classicalChoices = [
        // === STEAL-CHOICE FATES (amounts are PER ALLIANCE from spinner's perspective) ===
        // Positive value = spinner steals FROM each other alliance
        // Negative value = spinner gives TO each other alliance
        
        // Fate 21: Artemis Forest Fires (NEGATIVE steal — you're in trouble, limit the damage)
        // Conservative: safe damage control. Moderate: chance to escape. Aggressive: hero play or disaster.
        [classicalFateIds[21], 'conservative', "Offer tribute to calm Artemis — limit the damage", 0.85, -8, -15],
        [classicalFateIds[21], 'moderate', "Rally firefighting crews — might turn the tide", 0.55, 3, -18],
        [classicalFateIds[21], 'aggressive', "Harness the flames to forge new weapons!", 0.30, 12, -23],
        
        // Fate 28: Constellation Blessing (POSITIVE steal — you're blessed, how greedy will you be?)
        // Conservative: safe win. Moderate: bigger haul. Aggressive: massive or painful reversal.
        [classicalFateIds[28], 'conservative', "Accept the stars' modest gift", 0.85, 12, -6],
        [classicalFateIds[28], 'moderate', "Claim a greater constellation for your people", 0.55, 18, -9],
        [classicalFateIds[28], 'aggressive', "Demand the grandest constellation in the heavens!", 0.30, 27, -18],
        
        // Fate 35: Dionysus Drought (NEGATIVE steal — worse than Artemis, higher stakes)
        // Conservative: contained loss. Moderate: almost escaped. Aggressive: forgiven or catastrophic.
        [classicalFateIds[35], 'conservative', "Ration remaining wine and pray for rain", 0.85, -9, -18],
        [classicalFateIds[35], 'moderate', "Send scouts to find hidden springs", 0.55, 3, -23],
        [classicalFateIds[35], 'aggressive', "Steal wine reserves from neighboring lands!", 0.30, 8, -27],
        
        // Fate 44: Pandora's Echo (POSITIVE steal — similar to Constellation but different theme)
        [classicalFateIds[44], 'conservative', "Carefully contain the fragment of Hope", 0.85, 12, -6],
        [classicalFateIds[44], 'moderate', "Use Hope to inspire your people to greatness", 0.55, 18, -9],
        [classicalFateIds[44], 'aggressive', "Open the fragment fully and release all of Hope!", 0.30, 27, -18],

        // === STANDARD CHOICE FATES ===
        
        // Fate 22: Poseidon Fishing Storms (-15 base)
        [classicalFateIds[22], 'conservative', "Dock your boats and wait out the storms", 0.85, -8, -20],
        [classicalFateIds[22], 'moderate', "Send scouts to negotiate with Poseidon", 0.55, 3, -26],
        [classicalFateIds[22], 'aggressive', "Sail into the storm to prove your worth!", 0.30, 20, -35],
        
        // Fate 23: Athena/Arachne Disorder (-25 base)
        [classicalFateIds[23], 'conservative', "Call for unity and peaceful dialogue", 0.85, -12, -28],
        [classicalFateIds[23], 'moderate', "Host a weaving contest to honor both sides", 0.55, 0, -35],
        [classicalFateIds[23], 'aggressive', "Side with Arachne against Athena!", 0.30, 25, -45],
        
        // Fate 25: Hephaestus Ichor Discovery (+20 base)
        [classicalFateIds[25], 'conservative', "Carefully study the new element", 0.85, 15, -5],
        [classicalFateIds[25], 'moderate', "Build a laboratory to harness Ichor's power", 0.55, 28, -12],
        [classicalFateIds[25], 'aggressive', "Attempt to forge divine weapons with Ichor!", 0.30, 50, -25],
        
        // Fate 26: Demeter's Depression (-20 base)
        [classicalFateIds[26], 'conservative', "Plant emergency crops and pray for Persephone's return", 0.85, -10, -24],
        [classicalFateIds[26], 'moderate', "Send search parties to find Persephone", 0.55, 0, -30],
        [classicalFateIds[26], 'aggressive', "Storm the Underworld gates to retrieve Persephone!", 0.30, 22, -40],
        
        // Fate 31: Hera Marriage Laws (+25 base)
        [classicalFateIds[31], 'conservative', "Accept Hera's blessing with gratitude", 0.85, 18, -5],
        [classicalFateIds[31], 'moderate', "Declare a grand wedding festival in Hera's honor", 0.55, 32, -12],
        [classicalFateIds[31], 'aggressive', "Claim your marriages are blessed by ALL the gods!", 0.30, 55, -28],
        
        // Fate 33: Hermes on Strike (-15 base)
        [classicalFateIds[33], 'conservative', "Hire mortal guides for lost spirits", 0.85, -8, -18],
        [classicalFateIds[33], 'moderate', "Negotiate Hermes's return to duty", 0.55, 5, -24],
        [classicalFateIds[33], 'aggressive', "Build your own path to the Underworld!", 0.30, 22, -35],
        
        // Fate 37: Hestia's Blessing (+25 base)
        [classicalFateIds[37], 'conservative', "Welcome Hestia's warmth into your homes", 0.85, 18, -5],
        [classicalFateIds[37], 'moderate', "Build a grand hearth temple in her honor", 0.55, 32, -12],
        [classicalFateIds[37], 'aggressive', "Declare your hearth the center of ALL Greece!", 0.30, 55, -28],
        
        // Fate 38: River Nymphs (-20 base)
        [classicalFateIds[38], 'conservative', "Offer flowers and songs to calm the nymphs", 0.85, -10, -24],
        [classicalFateIds[38], 'moderate', "Send diplomats to negotiate river passage", 0.55, 2, -28],
        [classicalFateIds[38], 'aggressive', "Challenge the nymphs to a swimming race!", 0.30, 22, -38],
        
        // Fate 39: Athena's Olive Tree (+20 base)
        [classicalFateIds[39], 'conservative', "Harvest the olives and share with your people", 0.85, 15, -5],
        [classicalFateIds[39], 'moderate', "Trade olive oil to neighboring villages for profit", 0.55, 28, -12],
        [classicalFateIds[39], 'aggressive', "Claim the tree grants you divine wisdom over all!", 0.30, 50, -25],
        
        // Fate 40: Dionysus Party Chaos (-20 base)
        [classicalFateIds[40], 'conservative', "Establish curfews and restore order", 0.85, -10, -24],
        [classicalFateIds[40], 'moderate', "Channel the chaos into organized festivals", 0.55, 2, -28],
        [classicalFateIds[40], 'aggressive', "Join the party and try to impress Dionysus!", 0.30, 22, -38],
        
        // Fate 42: Phaethon's Chariot (high swing)
        [classicalFateIds[42], 'conservative', "Take shelter from the sun's heat", 0.85, 15, -5],
        [classicalFateIds[42], 'moderate', "Search for treasures revealed by the light", 0.55, 30, -15],
        [classicalFateIds[42], 'aggressive', "Try to catch the chariot reins yourself!", 0.30, 50, -30],
        
        // Fate 43: Orpheus's Lament (negative)
        [classicalFateIds[43], 'conservative', "Play cheerful music to counter the grief", 0.85, -8, -18],
        [classicalFateIds[43], 'moderate', "Challenge Orpheus to a musical contest", 0.55, 5, -22],
        [classicalFateIds[43], 'aggressive', "Journey to the Underworld to reunite Orpheus with Eurydice!", 0.30, 20, -35],

        // === SPECIAL FATES (placeholder choices — handled by special mechanics) ===
        
        // Fate 24: Ares Wild Boar Battle
        [classicalFateIds[24], 'conservative', "Battle — handled by battle system", 0.85, 0, 0],
        [classicalFateIds[24], 'moderate', "Battle — handled by battle system", 0.55, 0, 0],
        [classicalFateIds[24], 'aggressive', "Battle — handled by battle system", 0.30, 0, 0],
        
        // Fate 27: Kobalos Attack
        [classicalFateIds[27], 'conservative', "Battle — handled by battle system", 0.85, 0, 0],
        [classicalFateIds[27], 'moderate', "Battle — handled by battle system", 0.55, 0, 0],
        [classicalFateIds[27], 'aggressive', "Battle — handled by battle system", 0.30, 0, 0],
        
        // Fate 29: Countdown Your Fate
        [classicalFateIds[29], 'conservative', "Countdown — handled by teacher input", 0.85, 0, 0],
        [classicalFateIds[29], 'moderate', "Countdown — handled by teacher input", 0.55, 0, 0],
        [classicalFateIds[29], 'aggressive', "Countdown — handled by teacher input", 0.30, 0, 0],
        
        // Fate 30: Power of Prometheus (stored card)
        [classicalFateIds[30], 'conservative', "Prometheus Card — goes to inventory", 0.85, 0, 0],
        [classicalFateIds[30], 'moderate', "Prometheus Card — goes to inventory", 0.55, 0, 0],
        [classicalFateIds[30], 'aggressive', "Prometheus Card — goes to inventory", 0.30, 0, 0],
        
        // Fate 32: Reverse Card (stored card)
        [classicalFateIds[32], 'conservative', "Reverse Card — goes to inventory", 0.85, 0, 0],
        [classicalFateIds[32], 'moderate', "Reverse Card — goes to inventory", 0.55, 0, 0],
        [classicalFateIds[32], 'aggressive', "Reverse Card — goes to inventory", 0.30, 0, 0],
        
        // Fate 34: Giant Echion
        [classicalFateIds[34], 'conservative', "Battle — handled by battle system", 0.85, 0, 0],
        [classicalFateIds[34], 'moderate', "Battle — handled by battle system", 0.55, 0, 0],
        [classicalFateIds[34], 'aggressive', "Battle — handled by battle system", 0.30, 0, 0],
        
        // Fate 36: Cerastes Vipers
        [classicalFateIds[36], 'conservative', "Battle — handled by battle system", 0.85, 0, 0],
        [classicalFateIds[36], 'moderate', "Battle — handled by battle system", 0.55, 0, 0],
        [classicalFateIds[36], 'aggressive', "Battle — handled by battle system", 0.30, 0, 0],
        
        // Fate 41: Swamp Reptile
        [classicalFateIds[41], 'conservative', "Swamp challenge — handled by teacher input", 0.85, 0, 0],
        [classicalFateIds[41], 'moderate', "Swamp challenge — handled by teacher input", 0.55, 0, 0],
        [classicalFateIds[41], 'aggressive', "Swamp challenge — handled by teacher input", 0.30, 0, 0]
      ];

      classicalChoices.forEach(choice => {
        db.run(`INSERT INTO fate_choices (fate_id, risk_level, description, success_chance, success_points, failure_points)
                VALUES (?, ?, ?, ?, ?, ?)`, choice);
      });
      console.log('✅ Classical fate choices seeded (72 choices)');
      
      // Force save and verify
      saveDatabaseNow();
      const verifyCount = db.exec("SELECT COUNT(*) FROM fates_ref WHERE age_available = 'Classical'");
      console.log('🔍 Verification - Classical fates in DB:', verifyCount[0] ? verifyCount[0].values[0][0] : 'QUERY FAILED');
    }
  } catch (err) {
    console.error('❌ Classical fates seed ERROR:', err.message);
    console.error('❌ Full error:', err.stack || err);
  }

  // === HEROIC AGE FATES (20 fates, 30% above Classical values) ===
  try {
    const heroicFatesCheck = db.exec("SELECT COUNT(*) FROM fates_ref WHERE age_available = 'Heroic'");
    const heroicFatesCount = heroicFatesCheck[0] ? heroicFatesCheck[0].values[0][0] : 0;

    if (heroicFatesCount !== 20) {
      if (heroicFatesCount > 0) {
        console.log(`⚠️ Found ${heroicFatesCount} Heroic fates (expected 20), re-seeding...`);
        db.run("DELETE FROM fates_ref WHERE age_available = 'Heroic'");
        db.run("DELETE FROM fate_choices WHERE fate_id NOT IN (SELECT fate_id FROM fates_ref)");
      }
      console.log('🎲 Seeding Heroic fates...');

      const heroicFates = [
        // Simple/Choice Positive
        [51, "The Golden Fleece Glimmers", 'choice', "Word reaches your crew that the Golden Fleece is near. Inspired by hope, your heroes push forward with renewed strength.", 'Jason', null, null, 0, 0, null, 0, null, null, null, null, 'Heroic'],
        [52, "Chiron's Wisdom", 'choice', "The centaur Chiron visits your camp and shares ancient knowledge. Your heroes grow wiser and stronger from his teachings.", 'Chiron', null, null, 0, 0, null, 0, null, null, null, null, 'Heroic'],
        [53, "Atalanta's Hunt", 'choice', "The swift huntress Atalanta joins your quest and returns with game and glory. Your people feast tonight.", 'Artemis', null, null, 0, 0, null, 0, null, null, null, null, 'Heroic'],
        // Simple/Choice Negative
        [54, "The Sirens' Song", 'choice', "Your crew hears the Sirens' call and nearly steers into the rocks. You lose supplies and time recovering from the distraction.", 'The Sirens', null, null, 0, 0, null, 0, null, null, null, null, 'Heroic'],
        [55, "Hera's Grudge", 'choice', "Hera has not forgotten an old slight. She sends storms and misfortune upon your alliance as punishment.", 'Hera', null, null, 0, 0, null, 0, null, null, null, null, 'Heroic'],
        // Simple/Choice Positive
        [56, "Prophecy of the Oracle", 'choice', "The Oracle at Delphi delivers a favorable prophecy. Your heroes gain confidence and the people rally behind them.", 'Apollo', null, null, 0, 0, null, 0, null, null, null, null, 'Heroic'],
        // Simple/Choice Negative
        [57, "The Hydra Strikes", 'choice', "A Hydra emerges from the swamp and attacks your outpost. For every head you cut, two more grow back. Your heroes barely escape.", 'Heracles', null, null, 0, 0, null, 0, null, null, null, null, 'Heroic'],
        // Simple/Choice Positive
        [58, "Pegasus Sighting", 'choice', "A winged horse is spotted near your territory. Its divine presence brings good fortune and inspires your warriors.", 'Poseidon', null, null, 0, 0, null, 0, null, null, null, null, 'Heroic'],
        // Interactive/Steal-Choice Positive
        [59, "Hermes' Trickery", 'steal_choice', "Hermes, the trickster god, favors your cunning. He sneaks into rival camps and diverts their resources to you. You steal points from each country.", 'Hermes', null, null, 0, 0, null, 0, null, null, null, null, 'Heroic'],
        [60, "The Trojan Horse", 'steal_choice', "Your heroes construct a cunning deception. Rival alliances fall for the ruse and you raid their supplies. You steal points from each country.", 'Athena', null, null, 0, 0, null, 0, null, null, null, null, 'Heroic'],
        // Interactive/Steal-Choice Negative
        [61, "Prometheus' Sacrifice", 'steal_choice', "Following the example of Prometheus, your heroes choose to share their fire with others. Selfless, but costly. You give points to each country.", 'Prometheus', null, null, 0, 0, null, 0, null, null, null, null, 'Heroic'],
        // Interactive/Steal-Choice Positive (underdog)
        [62, "Medusa's Gaze", 'steal_choice', "Medusa's gaze turns fortune to stone. The mighty fall and the underdog rises. You steal points from each country.", 'Perseus', null, null, 0, 0, null, 0, null, null, null, null, 'Heroic'],
        [63, "The Argonauts Recruit", 'steal_choice', "Your fame attracts rival warriors. They defect to your cause, bringing resources with them. You steal points from each country.", 'Jason', null, null, 0, 0, null, 0, null, null, null, null, 'Heroic'],
        // Special
        [64, "Circe's Enchantment", 'special', "Circe's magic transforms your crew into animals. You lose resources breaking the spell, but the experience teaches your heroes to resist future enchantments. You lose 13 points but receive a Reverse Card.", 'Circe', null, -13, 0, 0, null, 0, null, null, null, null, 'Heroic'],
        [65, "Athena's Challenge", 'special', "Athena descends from Olympus and challenges your wisest hero. Choose your difficulty — the harder the question, the greater the reward... and the risk.", 'Athena', null, null, 0, 0, null, 0, null, null, null, null, 'Heroic'],
        [66, "The Fates Themselves", 'special', "The three Fates — Clotho, Lachesis, and Atropos — take notice of your journey. They weave a thread of protection into your destiny. You receive a Reverse Card.", 'The Moirai', null, null, 0, 0, null, 0, null, null, null, null, 'Heroic'],
        // Battle Events (95% threat, 30% above Classical ±40)
        [67, "The Minotaur's Labyrinth", 'battle', "Your heroes enter the Labyrinth. The Minotaur awaits in the darkness. Will your courage and cunning be enough to survive?", 'Theseus', null, null, 0, 0, null, 1, 0.95, 52, -52, "The Minotaur charges from the shadows of the Labyrinth!", 'Heroic'],
        [68, "Cerberus Guards the Gate", 'battle', "To continue your quest, you must pass Cerberus, the three-headed guardian of the Underworld. Distract him or face his wrath.", 'Hades', null, null, 0, 0, null, 1, 0.95, 46, -46, "Cerberus snarls with all three heads!", 'Heroic'],
        [69, "The Nemean Lion", 'battle', "The Nemean Lion — whose hide no weapon can pierce — blocks your path. Only a true hero can defeat it. The stakes are high.", 'Heracles', null, null, 0, 0, null, 1, 0.95, 52, -52, "The Nemean Lion roars and charges!", 'Heroic'],
        // Choice Event (Scylla & Charybdis)
        [70, "Scylla & Charybdis", 'choice', "Your ship approaches the narrow strait. Scylla lurks above, Charybdis churns below. Choose your peril: lose a little for certain, or gamble everything on the whirlpool.", 'Poseidon', null, null, 0, 0, null, 0, null, null, null, null, 'Heroic']
      ];

      heroicFates.forEach(f => {
        db.run(`INSERT INTO fates_ref (fate_number, fate_name, fate_type, description, god_associated, icon_url, point_effect, steals_from_others, gives_to_others, transfer_amount, is_battle, battle_threat_percent, battle_win_points, battle_lose_points, battle_description, age_available) 
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, f);
      });
      console.log('✅ Heroic fates seeded (20 fates)');

      // === HEROIC FATE CHOICES (3 tiers per fate, 30% above Classical) ===
      console.log('🎲 Seeding Heroic fate choices...');

      const heroicFateIds = {};
      const heroicFateRows = db.exec("SELECT fate_id, fate_number FROM fates_ref WHERE age_available = 'Heroic'");
      if (heroicFateRows[0]) {
        heroicFateRows[0].values.forEach(row => {
          heroicFateIds[row[1]] = row[0];
        });
      }

      const heroicChoices = [
        // === CHOICE FATES (positive) ===
        // Fate 51: Golden Fleece Glimmers (+)
        [heroicFateIds[51], 'conservative', "Accept the omen and press onward carefully", 0.85, 23, -7],
        [heroicFateIds[51], 'moderate', "Push the crew harder to reach the Fleece first", 0.55, 42, -16],
        [heroicFateIds[51], 'aggressive', "Sail through the night — the Fleece WILL be yours!", 0.30, 72, -33],

        // Fate 52: Chiron's Wisdom (+)
        [heroicFateIds[52], 'conservative', "Listen humbly and take notes", 0.85, 20, -7],
        [heroicFateIds[52], 'moderate', "Ask Chiron to train your best warriors", 0.55, 36, -16],
        [heroicFateIds[52], 'aggressive', "Challenge Chiron to share ALL his secrets!", 0.30, 65, -36],

        // Fate 53: Atalanta's Hunt (+)
        [heroicFateIds[53], 'conservative', "Accept her help and share the bounty", 0.85, 20, -7],
        [heroicFateIds[53], 'moderate', "Join the hunt to double the haul", 0.55, 36, -16],
        [heroicFateIds[53], 'aggressive', "Hunt the legendary Calydonian Boar itself!", 0.30, 65, -33],

        // === CHOICE FATES (negative) ===
        // Fate 54: The Sirens' Song (-)
        [heroicFateIds[54], 'conservative', "Plug your ears with wax and row past", 0.85, -10, -26],
        [heroicFateIds[54], 'moderate', "Tie yourself to the mast and listen for wisdom", 0.55, 4, -34],
        [heroicFateIds[54], 'aggressive', "Sing louder than the Sirens to break their spell!", 0.30, 26, -46],

        // Fate 55: Hera's Grudge (-)
        [heroicFateIds[55], 'conservative', "Build a shrine and beg forgiveness", 0.85, -16, -36],
        [heroicFateIds[55], 'moderate', "Send diplomats to plead your case on Olympus", 0.55, 0, -46],
        [heroicFateIds[55], 'aggressive', "Defy Hera and rally your people against the storms!", 0.30, 33, -59],

        // Fate 56: Prophecy of the Oracle (+)
        [heroicFateIds[56], 'conservative', "Follow the prophecy's safest interpretation", 0.85, 20, -7],
        [heroicFateIds[56], 'moderate', "Seek deeper meaning in the Oracle's riddles", 0.55, 36, -16],
        [heroicFateIds[56], 'aggressive', "Bet everything on the prophecy's boldest promise!", 0.30, 65, -33],

        // Fate 57: The Hydra Strikes (-)
        [heroicFateIds[57], 'conservative', "Retreat and fortify your defenses", 0.85, -10, -23],
        [heroicFateIds[57], 'moderate', "Cauterize the stumps to stop the regrowth", 0.55, 7, -29],
        [heroicFateIds[57], 'aggressive', "Charge into the swamp and take the Hydra head-on!", 0.30, 29, -46],

        // Fate 58: Pegasus Sighting (+)
        [heroicFateIds[58], 'conservative', "Admire from afar and accept the blessing", 0.85, 23, -7],
        [heroicFateIds[58], 'moderate', "Approach carefully and offer it food", 0.55, 42, -16],
        [heroicFateIds[58], 'aggressive', "Attempt to tame Pegasus and ride it!", 0.30, 72, -36],

        // === STEAL-CHOICE FATES ===
        // Fate 59: Hermes' Trickery (steal positive)
        [heroicFateIds[59], 'conservative', "Accept Hermes' small gift of cunning", 0.85, 16, -8],
        [heroicFateIds[59], 'moderate', "Let Hermes raid their supply carts", 0.55, 23, -12],
        [heroicFateIds[59], 'aggressive', "Have Hermes steal their most prized treasures!", 0.30, 35, -23],

        // Fate 60: The Trojan Horse (steal positive)
        [heroicFateIds[60], 'conservative', "Send a small raiding party inside the horse", 0.85, 16, -8],
        [heroicFateIds[60], 'moderate', "Fill the horse with your best warriors", 0.55, 23, -12],
        [heroicFateIds[60], 'aggressive', "Launch a full invasion under cover of the horse!", 0.30, 35, -23],

        // Fate 61: Prometheus' Sacrifice (steal negative — you give to others)
        [heroicFateIds[61], 'conservative', "Share a small flame with neighboring lands", 0.85, -10, -20],
        [heroicFateIds[61], 'moderate', "Teach others to forge their own fire", 0.55, 4, -23],
        [heroicFateIds[61], 'aggressive', "Give away your finest weapons to prove your honor!", 0.30, 16, -30],

        // Fate 62: Medusa's Gaze (steal positive — underdog mechanic)
        [heroicFateIds[62], 'conservative', "Use Medusa's power cautiously", 0.85, 16, -8],
        [heroicFateIds[62], 'moderate', "Turn her gaze toward the strongest rival", 0.55, 23, -12],
        [heroicFateIds[62], 'aggressive', "Unleash the full power of the Gorgon!", 0.30, 35, -23],

        // Fate 63: Argonauts Recruit (steal positive)
        [heroicFateIds[63], 'conservative', "Welcome a few defectors into your crew", 0.85, 16, -8],
        [heroicFateIds[63], 'moderate', "Offer gold and glory to attract more recruits", 0.55, 23, -12],
        [heroicFateIds[63], 'aggressive', "Promise legendary status to anyone who joins!", 0.30, 35, -23],

        // === SPECIAL FATES ===
        // Fate 64: Circe's Enchantment (special — -13 pts + Reverse Card, no choices needed)
        [heroicFateIds[64], 'conservative', "Circe's Enchantment — accept the trade", 0.85, -13, -13],
        [heroicFateIds[64], 'moderate', "Circe's Enchantment — accept the trade", 0.55, -13, -13],
        [heroicFateIds[64], 'aggressive', "Circe's Enchantment — accept the trade", 0.30, -13, -13],

        // Fate 65: Athena's Challenge (special — handled by trivia system)
        [heroicFateIds[65], 'conservative', "Easy question — lower reward, lower risk", 0.85, 23, -10],
        [heroicFateIds[65], 'moderate', "Medium question — balanced risk and reward", 0.55, 42, -20],
        [heroicFateIds[65], 'aggressive', "Hard question — massive reward or painful loss", 0.30, 65, -40],

        // Fate 66: The Fates Themselves (special — Reverse Card, no choices)
        [heroicFateIds[66], 'conservative', "The Fates grant protection", 0.85, 0, 0],
        [heroicFateIds[66], 'moderate', "The Fates grant protection", 0.55, 0, 0],
        [heroicFateIds[66], 'aggressive', "The Fates grant protection", 0.30, 0, 0],

        // === BATTLE FATES (handled by battle system) ===
        [heroicFateIds[67], 'conservative', "Battle — handled by battle system", 0.85, 0, 0],
        [heroicFateIds[67], 'moderate', "Battle — handled by battle system", 0.55, 0, 0],
        [heroicFateIds[67], 'aggressive', "Battle — handled by battle system", 0.30, 0, 0],

        [heroicFateIds[68], 'conservative', "Battle — handled by battle system", 0.85, 0, 0],
        [heroicFateIds[68], 'moderate', "Battle — handled by battle system", 0.55, 0, 0],
        [heroicFateIds[68], 'aggressive', "Battle — handled by battle system", 0.30, 0, 0],

        [heroicFateIds[69], 'conservative', "Battle — handled by battle system", 0.85, 0, 0],
        [heroicFateIds[69], 'moderate', "Battle — handled by battle system", 0.55, 0, 0],
        [heroicFateIds[69], 'aggressive', "Battle — handled by battle system", 0.30, 0, 0],

        // Fate 70: Scylla & Charybdis (choice — safe path OR gamble)
        [heroicFateIds[70], 'conservative', "Hug the cliffs past Scylla — lose a few sailors but survive", 0.85, -13, -13],
        [heroicFateIds[70], 'moderate', "Try to thread the needle between both monsters", 0.55, 42, -20],
        [heroicFateIds[70], 'aggressive', "Sail straight into Charybdis — all or nothing!", 0.30, 65, -40]
      ];

      heroicChoices.forEach(choice => {
        db.run(`INSERT INTO fate_choices (fate_id, risk_level, description, success_chance, success_points, failure_points)
                VALUES (?, ?, ?, ?, ?, ?)`, choice);
      });
      console.log('✅ Heroic fate choices seeded (60 choices)');

      saveDatabaseNow();
      const verifyHeroic = db.exec("SELECT COUNT(*) FROM fates_ref WHERE age_available = 'Heroic'");
      console.log('🔍 Verification - Heroic fates in DB:', verifyHeroic[0] ? verifyHeroic[0].values[0][0] : 'QUERY FAILED');
    }
  } catch (err) {
    console.error('❌ Heroic fates seed ERROR:', err.message);
    console.error('❌ Full error:', err.stack || err);
  }

  // === ATHENA'S CHALLENGE QUESTIONS (30 questions, 3 difficulties) ===
  try {
    db.run(`CREATE TABLE IF NOT EXISTS athena_challenge_questions (
      question_id INTEGER PRIMARY KEY AUTOINCREMENT,
      difficulty TEXT NOT NULL,
      question TEXT NOT NULL,
      option_a TEXT NOT NULL,
      option_b TEXT NOT NULL,
      option_c TEXT NOT NULL,
      option_d TEXT NOT NULL,
      correct_answer TEXT NOT NULL,
      myth_source TEXT
    )`);

    const athenaCheck = db.exec("SELECT COUNT(*) FROM athena_challenge_questions");
    const athenaCount = athenaCheck[0] ? athenaCheck[0].values[0][0] : 0;

    if (athenaCount !== 30) {
      if (athenaCount > 0) {
        console.log(`⚠️ Found ${athenaCount} Athena questions (expected 30), re-seeding...`);
        db.run("DELETE FROM athena_challenge_questions");
      }
      console.log('🎲 Seeding Athena Challenge questions...');

      const athenaQuestions = [
        // CONSERVATIVE (easy) — 10 questions
        ['conservative', 'Who is the king of the Greek gods?', 'Poseidon', 'Hades', 'Zeus', 'Ares', 'C', 'Pantheon'],
        ['conservative', 'What flew too close to the sun and melted?', "Daedalus's wings", "Icarus's wings", "Phaethon's chariot", "Hermes' sandals", 'B', 'Icarus & Daedalus'],
        ['conservative', 'Who is the goddess of wisdom and war strategy?', 'Aphrodite', 'Artemis', 'Hera', 'Athena', 'D', 'Pantheon'],
        ['conservative', "What was inside Pandora's box after everything escaped?", 'Hope', 'Love', 'Wisdom', 'Fire', 'A', 'Pandora'],
        ['conservative', 'Who looked back and lost Eurydice forever?', 'Perseus', 'Narcissus', 'Orpheus', 'Theseus', 'C', 'Orpheus & Eurydice'],
        ['conservative', 'Narcissus fell in love with what?', 'A nymph', 'His own reflection', 'A flower', 'A goddess', 'B', 'Echo & Narcissus'],
        ['conservative', 'Who stole fire from the gods and gave it to humans?', 'Hermes', 'Hephaestus', 'Prometheus', 'Apollo', 'C', 'Prometheus'],
        ['conservative', 'Phaethon lost control of whose chariot?', 'Zeus', 'Ares', 'Poseidon', 'Apollo (Helios)', 'D', 'Phaethon'],
        ['conservative', 'Who is the god of the sea?', 'Zeus', 'Poseidon', 'Hades', 'Apollo', 'B', 'Pantheon'],
        ['conservative', 'What did Daedalus build to escape the island of Crete?', 'A boat', 'Wings of feathers and wax', 'A tunnel', 'A bridge', 'B', 'Icarus & Daedalus'],

        // MODERATE (medium) — 10 questions
        ['moderate', 'Why did the gods punish Prometheus?', 'He killed a mortal', 'He stole fire for humans', 'He challenged Zeus to battle', 'He freed the Titans', 'B', 'Prometheus'],
        ['moderate', "What was Echo's curse from Hera?", "She could only repeat others' words", 'She turned invisible', 'She could never sing', 'She forgot her own name', 'A', 'Echo & Narcissus'],
        ['moderate', 'In the myth of Eros and Psyche, what task did Aphrodite NOT give Psyche?', 'Sorting a mountain of seeds', 'Retrieving golden fleece from dangerous sheep', 'Capturing Cerberus alive', 'Fetching beauty from the Underworld', 'C', 'Eros & Psyche'],
        ['moderate', 'What warning did Daedalus give Icarus before flying?', "Don't look down", "Don't fly at night", "Don't fly too close to the sun or the sea", "Don't fly over the ocean", 'C', 'Icarus & Daedalus'],
        ['moderate', 'How was the constellation Callisto created?', 'Hera turned her into a bear, then Zeus placed her in the sky', 'She climbed Mount Olympus and became a star', 'Artemis shot her into the heavens', 'She wished upon a star and became one', 'A', 'Constellations'],
        ['moderate', 'Why did Orpheus travel to the Underworld?', 'To steal treasure', 'To challenge Hades', 'To bring back Eurydice', 'To rescue Prometheus', 'C', 'Orpheus & Eurydice'],
        ['moderate', 'What was Pandora told about the box (jar) she was given?', 'To open it on her wedding day', 'To never open it', 'To share its contents with others', 'To guard it for Zeus', 'B', 'Pandora'],
        ['moderate', "Who is Phaethon's father in the myth?", 'Zeus', 'Apollo (Helios, the sun god)', 'Poseidon', 'Ares', 'B', 'Phaethon'],
        ['moderate', 'What happened to Narcissus at the end of his myth?', 'He became a god', 'He married Echo', 'He wasted away staring at his reflection and became a flower', 'He drowned in the river', 'C', 'Echo & Narcissus'],
        ['moderate', 'What is Hephaestus the god of?', 'War', 'The forge and fire', 'Music', 'The harvest', 'B', 'Pantheon'],

        // AGGRESSIVE (hard) — 10 questions
        ['aggressive', 'What do the myths of Icarus and Phaethon have in common?', 'Both involve betraying the gods', 'Both feature young men destroyed by ignoring warnings about their limits', 'Both take place in the Underworld', 'Both heroes survive in the end', 'B', 'Icarus & Phaethon'],
        ['aggressive', "In the myth of Eros and Psyche, why did Psyche's sisters convince her to look at Eros while he slept?", 'They wanted to protect her', 'They were jealous and wanted to ruin her happiness', 'Aphrodite told them to', 'They thought Eros was a monster who would hurt her', 'B', 'Eros & Psyche'],
        ['aggressive', "Prometheus and Pandora's myths are connected. How does Pandora's story serve as Zeus's revenge?", "Pandora stole fire back from humans", 'Pandora was sent to release suffering on humanity as punishment for receiving fire', 'Pandora imprisoned Prometheus', 'Pandora destroyed the fire Prometheus gave', 'B', 'Prometheus & Pandora'],
        ['aggressive', "What makes Orpheus's failure in the Underworld tragic rather than simply foolish?", 'He never loved Eurydice', 'He succeeded at the impossible task but failed at the simplest one — trusting the gods', 'Hades tricked him with a fake Eurydice', 'He forgot why he came', 'B', 'Orpheus & Eurydice'],
        ['aggressive', 'The constellation myths often involve transformation as mercy. Why did Zeus place Callisto in the sky?', 'To punish her for angering Hera', 'To preserve her from being hunted forever after Hera turned her into a bear', 'To show off his power', 'To make Artemis jealous', 'B', 'Constellations'],
        ['aggressive', 'Aphrodite punished Psyche for receiving worship meant for a goddess. Which other myth shows a god punishing a mortal for a similar reason?', 'Pandora', 'Athena punishing Arachne for rivaling her skill', 'Orpheus and Eurydice', 'Icarus and Daedalus', 'B', 'Eros & Psyche / Arachne'],
        ['aggressive', "How does Daedalus's role change between creating the Labyrinth and creating the wings?", 'He goes from serving a king to defying one', 'He goes from being a hero to being a villain', 'He learns to stop building things', 'He becomes a god', 'A', 'Icarus & Daedalus'],
        ['aggressive', 'Echo and Narcissus both suffer from isolation. What is the key difference in why each is alone?', 'Echo chose to be alone; Narcissus did not', 'Echo was cursed by a god; Narcissus was trapped by his own flaw', 'Both were cursed by Aphrodite', 'Neither was truly alone', 'B', 'Echo & Narcissus'],
        ['aggressive', "Only Hope remained in Pandora's box. Why is Hope considered both a blessing and a curse by some scholars?", 'Because hope can keep people going but can also prevent them from accepting reality', 'Because hope is actually an evil', 'Because Pandora hid it on purpose', 'Because Zeus wanted hope destroyed', 'A', 'Pandora'],
        ['aggressive', 'Hermes serves as messenger, guide of souls, and god of thieves. Why would the Greeks give one god so many roles?', 'They ran out of gods', 'All these roles involve crossing boundaries between worlds, places, or rules', 'Hermes demanded more power', 'The other gods refused these jobs', 'B', 'Pantheon']
      ];

      athenaQuestions.forEach(q => {
        db.run(`INSERT INTO athena_challenge_questions (difficulty, question, option_a, option_b, option_c, option_d, correct_answer, myth_source)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, q);
      });
      console.log('✅ Athena Challenge questions seeded (30 questions)');
      saveDatabaseNow();
    }
  } catch (err) {
    console.error('❌ Athena questions seed ERROR:', err.message);
  }

  // Double-check: verify total fates counts
  try {
    const allFatesCheck = db.exec("SELECT age_available, COUNT(*) as cnt FROM fates_ref GROUP BY age_available");
    if (allFatesCheck[0]) {
      const cols = allFatesCheck[0].columns;
      const vals = allFatesCheck[0].values;
      console.log('📊 Fates summary:', vals.map(v => `${v[0]}: ${v[1]}`).join(', '));
    }
  } catch (e) {
    console.log('Fates summary check failed:', e.message);
  }

  // === CLASSICAL BATTLE QUESTIONS (converted from myth quiz questions) ===
  // Add age and myth_name columns if they don't exist (migration for existing DBs)
  try {
    const cols = db.exec("PRAGMA table_info(battle_questions)");
    const colNames = cols[0] ? cols[0].values.map(c => c[1]) : [];
    if (!colNames.includes('age')) {
      db.run("ALTER TABLE battle_questions ADD COLUMN age TEXT DEFAULT 'Archaic'");
      console.log('✅ Added age column to battle_questions');
    }
    if (!colNames.includes('myth_name')) {
      db.run("ALTER TABLE battle_questions ADD COLUMN myth_name TEXT");
      console.log('✅ Added myth_name column to battle_questions');
    }
  } catch (e) {
    console.log('battle_questions column migration note:', e.message);
  }

  // Sync Classical battle questions from myth_quiz_questions
  // ALWAYS re-sync to ensure battle_questions stays current
  try {
    const classicalBattleCheck = db.exec("SELECT COUNT(*) FROM battle_questions WHERE age = 'Classical'");
    const classicalBattleCount = classicalBattleCheck[0] ? classicalBattleCheck[0].values[0][0] : 0;
    
    const quizCountCheck = db.exec("SELECT COUNT(*) FROM myth_quiz_questions");
    const totalQuizQuestions = quizCountCheck[0] ? quizCountCheck[0].values[0][0] : 0;
    
    console.log(`📊 Classical sync check: ${classicalBattleCount} battle Qs, ${totalQuizQuestions} quiz Qs`);
    
    // Always delete and re-sync to ensure accuracy
    if (classicalBattleCount > 0) {
      db.run("DELETE FROM battle_questions WHERE age = 'Classical'");
      console.log(`🔄 Cleared ${classicalBattleCount} old Classical battle questions for re-sync`);
    }
    
    if (totalQuizQuestions === 0) {
      console.log('⚠️ No myth_quiz_questions found — Classical battle questions cannot be synced');
    } else {
      // Portal ID to myth name mapping
      const portalNames = {
        1: 'Pandora', 2: 'Phaethon', 3: 'Orpheus', 4: 'Echo & Narcissus',
        5: 'Icarus', 6: 'Eros & Psyche', 7: 'Constellations'
      };
      
      // Detect column names (live DB may use answer_a vs option_a)
      let syncColA = 'option_a', syncColB = 'option_b', syncColC = 'option_c', syncColD = 'option_d';
      try {
        const tableInfo = db.exec("PRAGMA table_info(myth_quiz_questions)");
        const colNames = tableInfo[0] ? tableInfo[0].values.map(r => r[1]) : [];
        console.log(`📊 myth_quiz_questions columns: ${colNames.join(', ')}`);
        if (colNames.includes('answer_a')) {
          syncColA = 'answer_a'; syncColB = 'answer_b'; syncColC = 'answer_c'; syncColD = 'answer_d';
          console.log('📊 Using answer_a/b/c/d column names for sync');
        } else {
          console.log('📊 Using option_a/b/c/d column names for sync');
        }
      } catch(e) { 
        console.log('📊 Column detection error, using defaults:', e.message);
      }
      
      const quizRows = db.exec(`SELECT portal_id, question_text, ${syncColA}, ${syncColB}, ${syncColC}, ${syncColD}, correct_answer FROM myth_quiz_questions`);
      if (quizRows[0]) {
        let inserted = 0;
        const mythCounts = {};
        quizRows[0].values.forEach(row => {
          const [portalId, questionText, optA, optB, optC, optD, correctLetter] = row;
          const mythName = portalNames[portalId] || 'Unknown';
          mythCounts[mythName] = (mythCounts[mythName] || 0) + 1;
          
          // Convert letter answer to actual text values for battle format
          const answers = { a: optA, b: optB, c: optC, d: optD };
          const correctAnswer = answers[correctLetter] || optA;
          
          // Get wrong answers (all options except the correct one)
          const wrongAnswers = Object.entries(answers)
            .filter(([letter]) => letter !== correctLetter)
            .map(([, text]) => text);
          
          db.run(`INSERT INTO battle_questions (god_associated, question_text, correct_answer, wrong_answer_1, wrong_answer_2, wrong_answer_3, difficulty, age, myth_name)
                  VALUES (?, ?, ?, ?, ?, ?, 'medium', 'Classical', ?)`,
            [mythName, questionText, correctAnswer, wrongAnswers[0], wrongAnswers[1], wrongAnswers[2], mythName]);
          inserted++;
        });
        console.log(`✅ Classical battle questions synced: ${inserted} total`);
        console.log(`📊 By myth: ${Object.entries(mythCounts).map(([k,v]) => `${k}=${v}`).join(', ')}`);
      } else {
        console.log('⚠️ db.exec returned no rows from myth_quiz_questions despite count > 0');
      }
      saveDatabaseNow();
    }
  } catch (err) {
    console.error('❌ Classical battle questions sync error:', err.message);
  }

  console.log('🏛️ Classical Age data check complete');
}

// ── Saving the database to disk ──────────────────────────────────────────────
// sql.js keeps the whole database in memory. A save writes ALL of it to one file,
// and nothing else can be answered while that happens. The file holds the map
// photos, so with a full roster one save is tens of megabytes.
//
// Pacing (launch set, December 2026): a save happens at most once every
// SAVE_INTERVAL_MS. When the game has been quiet, a change is on disk about a
// tenth of a second later, as before. When a class is typing and submitting,
// their changes are gathered into one save every couple of seconds instead of
// up to ten a second. flushDatabase() writes anything still waiting; server.js
// calls it when Railway stops the server, so a deploy or restart loses nothing.
const SAVE_INTERVAL_MS = Math.max(100, parseInt(process.env.SAVE_INTERVAL_MS, 10) || 2000);
const QUIET_SAVE_DELAY_MS = 100;
let saveTimeout = null;
let pendingSave = false;
let lastSaveAt = 0;

// One write of the whole database to its file
function writeDatabaseFile() {
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(DB_PATH, buffer);
  pendingSave = false;
  lastSaveAt = Date.now();
}

function saveDatabase() {
  // Mark that we need to save
  pendingSave = true;

  // A save is already scheduled; it will include this change
  if (saveTimeout) return;

  // Soon if it has been quiet; otherwise when the interval since the last save is up
  const sinceLast = Date.now() - lastSaveAt;
  const delay = Math.max(QUIET_SAVE_DELAY_MS, SAVE_INTERVAL_MS - sinceLast);
  saveTimeout = setTimeout(() => {
    saveTimeout = null;
    if (!pendingSave) return;
    try {
      writeDatabaseFile();
    } catch (err) {
      if (err.code === 'EBUSY') {
        // File is busy, retry after a short delay
        console.log('Database busy, retrying save in 200ms...');
        setTimeout(saveDatabase, 200);
      } else {
        console.error('Save database error:', err);
        // Still unsaved: try again at the next interval rather than waiting for the next change
        lastSaveAt = Date.now();
        saveDatabase();
      }
    }
  }, delay);
}

// Force immediate save (use sparingly)
function saveDatabaseNow() {
  if (saveTimeout) {
    clearTimeout(saveTimeout);
    saveTimeout = null;
  }
  try {
    writeDatabaseFile();
  } catch (err) {
    if (err.code === 'EBUSY') {
      console.log('Database busy on immediate save, will retry...');
      pendingSave = true;
      saveDatabase(); // Queue a debounced save
    } else {
      console.error('Save database error:', err);
      throw err;
    }
  }
}

// Write anything still waiting, right now. Returns true if the file is up to date.
// Used at shutdown; never throws, because the server is on its way out.
function flushDatabase() {
  if (!db || !pendingSave) return true;
  if (saveTimeout) { clearTimeout(saveTimeout); saveTimeout = null; }
  try { writeDatabaseFile(); return true; }
  catch (err) { console.error('Final database save failed:', err); return false; }
}

function getDatabase() {
  if (!db) {
    throw new Error('Database not initialized. Call initDatabase() first.');
  }
  return db;
}

// Helper functions for common queries
function query(sql, params = []) {
  try {
    const results = db.exec(sql, params);
    return results[0] ? results[0].values.map(row => {
      const obj = {};
      results[0].columns.forEach((col, i) => {
        obj[col] = row[i];
      });
      return obj;
    }) : [];
  } catch (err) {
    console.error('Query error:', err);
    throw err;
  }
}

function run(sql, params = []) {
  try {
    db.run(sql, params);
    saveDatabase();
    return { changes: db.getRowsModified() };
  } catch (err) {
    console.error('Run error:', err);
    throw err;
  }
}

module.exports = {
  DATA_DIR,
  initDatabase,
  getDatabase,
  saveDatabase,
  saveDatabaseNow,
  flushDatabase,
  query,
  run
};
