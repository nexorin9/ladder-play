# Ladder Play — Antimicrobial Stewardship Ladder-Based Serious Game

## Introduction

**Ladder Play** is a serious game based on the three-tier antimicrobial stewardship system, abstracting clinical antimicrobial decision-making into a ladder-board exercise.

The game is designed for hospital pharmacists, clinicians, resident trainees, and medical students. Through turn-based case simulations, players can master:

- Three-tier antimicrobial classification (non-restricted, restricted, special-use)
- Prescription authority scope for different physician titles
- Rational antimicrobial selection (spectrum coverage, combination rationality)
- Bypass-use rules and emergency resuscitation medication protocols
- De-escalation therapy strategies

> **Design Context**: Antimicrobial stewardship is a core requirement of China's "Administrative Measures for Clinical Application of Antimicrobial Agents" (Ministry of Health Decree No. 84). Ladder Play transforms this regulation into an interactive decision-making training tool, helping clinical practitioners practice medication decisions repeatedly in a safe environment.

## Features

- 🎮 **CLI Interactive Mode** — Turn-based terminal gameplay with colored output and instant feedback
- 🌐 **Web Frontend** — React-based ladder board visual interaction
- ⚙️ **REST API Service** — Backend rules engine API, integrable with other systems
- 📊 **Player Profiling System** — Automatic medication style analysis (conservative/precise/aggressive, etc.)
- 📈 **Leaderboard & Statistics** — Individual and department-level statistical comparison
- 📝 **Game Report Export** — JSON/CSV format replay data
- 🤖 **LLM-Assisted Case Generation** (Optional) — AI-generated diverse training scenarios

## Screenshots

> TODO: Add screenshots
>
> - CLI game interface
> - Web ladder board
> - Feedback and scoring interface
> - Player profile radar chart

## Tech Stack

- **Language/Runtime**: TypeScript 6 / Node.js (ESM)
- **Frontend**: React 19 + React Router 7 + Vite 8
- **Backend**: Express 5
- **Charting**: Recharts 3
- **Testing**: Vitest 4 + Testing Library + Supertest
- **CLI Interaction**: Commander.js + Chalk (colored output)
- **Data Validation**: Zod 4
- **Build**: TypeScript compilation + Vite build

## Quick Start

### Installation

```bash
# Clone or enter the project directory
cd ladder-play

# Install dependencies
npm install
```

### Running CLI Mode

```bash
# Quick mode (default 5 cases)
npm run cli -- play

# Full mode — 10 cases, intermediate title (attending physician)
npm run cli -- play --mode full --cases 10 --level intermediate

# Senior title (chief physician), with player name
npm run cli -- play --level senior --player ZhangSan

# Enable reasoning input
npm run cli -- play --bypass-reason
```

### Running API Server

```bash
# Start API server (default port 3001)
npm run api

# Specify port
npm run start:api -- --port 4000 --host 0.0.0.0
```

The API server runs at `http://localhost:3001` by default.

### Running Frontend Dev Server

```bash
# Start Vite frontend (API server must be running first)
npm run dev
```

The frontend dev server runs at `http://localhost:5173` by default, with API requests proxied to `http://localhost:3001`.

> **Note**: The frontend requires the API server to be running simultaneously. Start `npm run api` in one terminal, then `npm run dev` in another.

### Running Tests

```bash
# Run all tests
npm test

# Watch mode
npm run test:watch
```

### Production Build

```bash
npm run build
```

Build output goes to the `dist/` directory.

## CLI Usage

Ladder Play provides a full CLI interactive mode for quick training and demonstrations.

### Global Options

```bash
npm run cli -- [command] [options]
```

### Commands

#### play — Start game (default command)

```bash
npm run cli -- play [options]
```

| Option | Description | Default |
|--------|-------------|---------|
| `--mode <mode>` | Game mode: `quick` or `full` | `quick` |
| `--cases <n>` | Number of cases (1-30) | `5` |
| `--level <level>` | Doctor title: `junior` (resident) / `intermediate` (attending) / `senior` (chief) | `junior` |
| `--player <name>` | Player name | `Unknown` |
| `--bypass-reason` | Whether to input bypass-use reason | `false` |

**Examples**:

```bash
# Resident quick training (5 cases)
npm run cli -- play --level junior --player InternXiaoWang

# Attending full training (15 cases)
npm run cli -- play --mode full --cases 15 --level intermediate --player DrLi

# Chief with reasoning input
npm run cli -- play --level senior --player ChiefZhang --bypass-reason
```

#### history — View game history

```bash
npm run cli -- history
```

Lists all historical game records including player name, date, score, accuracy, etc.

#### replay — Replay a specific game

```bash
npm run cli -- replay <gameId>
```

Step-by-step replay of each case selection and judgment result.

#### export — Export game records

```bash
npm run cli -- export <gameId> [options]
```

| Option | Description | Default |
|--------|-------------|---------|
| `--format <format>` | Export format: `json` or `csv` | `json` |
| `--output <path>` | Output file path | `data/games/{gameId}.json` |

#### leaderboard — View leaderboard

```bash
npm run cli -- leaderboard
```

Displays player-aggregated rankings (total score, average accuracy, games played, best score).

### CLI Game Flow

1. Set player name, title, and number of cases
2. Each round presents a case (patient info, symptoms, signs, lab results)
3. Select appropriate antimicrobial(s) from the drug list (organized by tier)
4. Selecting restricted or special-use drugs triggers prescription authority confirmation/bypass confirmation
5. Submit to receive instant multi-dimensional feedback (tier match, authority, spectrum, combination, contraindications, etc.)
6. After all cases, view total score, accuracy, medication style profile, and improvement suggestions

## API Documentation

Start the API server to access full functionality via REST endpoints:

```bash
# Start API
npm run api
```

### API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| **Game** | | |
| `GET` | `/api/health` | Health check |
| `POST` | `/api/games` | Create new game session |
| `GET` | `/api/games` | List games (filterable by player name) |
| `GET` | `/api/games/:id` | Get game state |
| `DELETE` | `/api/games/:id` | Delete game record |
| `POST` | `/api/games/:id/actions` | Submit drug selection for current case |
| `POST` | `/api/games/:id/next` | Advance to next case |
| `GET` | `/api/games/:id/result` | Get game result and profile |
| **Drugs** | | |
| `GET` | `/api/games/:id/drugs` | List available drugs for current game |
| `GET` | `/api/games/:id/drugs/:drugId` | Get drug details |
| `GET` | `/api/drugs` | Get all drugs |
| **Cases** | | |
| `GET` | `/api/cases` | List cases (with filter parameters) |
| `GET` | `/api/cases/stats` | Case statistics |
| `GET` | `/api/cases/random` | Random case selection |
| `GET` | `/api/cases/:id` | Case details |
| `POST` | `/api/cases` | Add custom case |
| `PUT` | `/api/cases/:id` | Update case |
| `DELETE` | `/api/cases/:id` | Delete case |
| **Players** | | |
| `GET` | `/api/players/:name/profile` | Get player profile |
| `GET` | `/api/players/:name/history` | Player history |
| `GET` | `/api/players/leaderboard` | Leaderboard |
| **Reports / Statistics** | | |
| `GET` | `/api/reports/accuracy` | Accuracy distribution statistics |
| `GET` | `/api/reports/tier-distribution` | Drug tier selection distribution |
| `GET` | `/api/reports/common-errors` | Common error rankings |
| `GET` | `/api/reports/department/:name` | Department-level aggregated statistics |
| `GET` | `/api/reports/dashboard` | Global overview statistics |
| `GET` | `/api/reports/export/:gameId` | Export report (supports `?format=csv`) |
| **LLM (Optional)** | | |
| `GET` | `/api/llm/status` | LLM service status |
| `POST` | `/api/llm/generate` | Generate case scenario |
| `POST` | `/api/llm/generate-variation` | Generate case variation |
| `POST` | `/api/llm/validate` | Validate generated case |

### Create Game Example

```bash
curl -X POST http://localhost:3001/api/games \
  -H "Content-Type: application/json" \
  -d '{
    "doctorLevel": "intermediate",
    "caseCount": 5,
    "playerName": "DrLi"
  }'
```

### Submit Answer Example

```bash
curl -X POST http://localhost:3001/api/games/{gameId}/actions \
  -H "Content-Type: application/json" \
  -d '{
    "selectedDrugIds": ["amoxicillin"],
    "reasoning": "Community-acquired pneumonia, mild, no allergy history",
    "bypassRequested": false
  }'
```

## Game Rules

### Three-Tier Antimicrobial Classification

| Tier | Color | Description | Prescription Authority |
|------|-------|-------------|------------------------|
| **Non-Restricted** | 🟢 Green | Clinically proven safe and effective, relatively low cost | Junior physician and above |
| **Restricted** | 🟠 Orange | Limited efficacy/safety evidence, or higher cost | Intermediate physician and above |
| **Special-Use** | 🔴 Red | Significant adverse effects, resistance-prone, or high cost | Senior physician + consultation |

### Prescription Authority Rules

| Physician Title | Non-Restricted | Restricted | Special-Use |
|-----------------|----------------|------------|-------------|
| Resident (Junior) | ✅ Allowed | ❌ Not allowed | ❌ Not allowed |
| Attending (Intermediate) | ✅ Allowed | ✅ Allowed | ❌ Not allowed |
| Chief (Senior) | ✅ Allowed | ✅ Allowed | ✅ Allowed (requires consultation) |

### Bypass-Use Rules

In emergency resuscitation situations, **bypass use** is permitted under the following conditions:
- Limited to a 1-day supply
- Consultation and approval procedures must be completed within 24 hours
- Inpatients only; bypass use of special-use drugs is prohibited in outpatient settings

### Scoring Dimensions

| Dimension | Description | Score Impact |
|-----------|-------------|--------------|
| Tier Match | Whether drug tier matches disease severity | Base score + bonus |
| Prescription Authority | Whether physician title meets drug tier requirements | Penalty if unmet |
| Bypass Use | Whether bypass is compliant | No change if compliant, penalty if not |
| Combination Rationality | Whether combination is synergistic/antagonistic/redundant | Bonus if rational, penalty if not |
| Spectrum Coverage | Whether selected drugs cover likely pathogens | Score if covered, penalty if not |
| Contraindications | Whether patient allergies/comorbidities match | Penalty if triggered |
| De-escalation | Downgrading from higher to appropriate tier | Bonus points |
| Time Bonus | Fast response bonus | Bonus points |

## Project Architecture

```
ladder-play/
│
├── src/
│   ├── shared/              # Shared type definitions and constants
│   │   ├── types.ts         # All TypeScript types/interfaces/enums
│   │   └── constants.ts     # Drug database (30+ antimicrobials), constants
│   │
│   ├── engine/              # Core rules engine (independently runnable)
│   │   ├── classification.ts  # Tier classification, authority checks, bypass judgment
│   │   ├── rules.ts           # Medication rationality rules (tier match/combination/spectrum/contraindications)
│   │   ├── scoring.ts         # Multi-dimensional scoring engine
│   │   ├── profiling.ts       # Player profiling (medication style clustering)
│   │   └── game-state.ts      # Turn-based game state machine
│   │
│   ├── cases/               # Case management
│   │   ├── preset-cases.ts    # 22 preset typical cases
│   │   └── case-manager.ts    # Case selection/filtering/random pick
│   │
│   ├── cli/                 # CLI interactive mode
│   │   ├── play.ts            # Terminal game main loop (colored output)
│   │   └── report.ts          # History/replay/export/leaderboard
│   │
│   ├── api/                 # Express REST API
│   │   ├── server.ts          # Server config (CORS/middleware/route registration/error handling)
│   │   ├── index.ts           # API service entry point
│   │   ├── engine-instance.ts # Engine singleton
│   │   ├── routes/            # Route definitions
│   │   ├── controllers/       # Request handling logic
│   │   └── validation/        # Request validation (Zod)
│   │
│   ├── frontend/            # React frontend application
│   │   └── src/
│   │       ├── main.tsx        # Entry point
│   │       ├── App.tsx         # Route configuration
│   │       ├── components/     # Reusable components
│   │       │   ├── GameBoard.tsx             # Ladder board (three-tier visualization)
│   │       │   ├── DrugCard.tsx              # Drug card
│   │       │   ├── CasePanel.tsx             # Case information panel
│   │       │   ├── FeedbackPanel.tsx         # Feedback display panel
│   │       │   ├── BypassConfirmationModal.tsx # Bypass confirmation modal
│   │       │   └── Layout.tsx                # Page layout (navbar/footer)
│   │       ├── pages/          # Page components
│   │       │   ├── HomePage.tsx              # Home page
│   │       │   ├── GamePage.tsx              # Main game page
│   │       │   ├── ResultPage.tsx            # Game results
│   │       │   ├── ProfilePage.tsx           # Player profile (radar chart)
│   │       │   ├── CasesPage.tsx             # Case browsing & management
│   │       │   ├── HistoryPage.tsx           # History records
│   │       │   ├── LeaderboardPage.tsx       # Leaderboard
│   │       │   ├── ReportsPage.tsx           # Statistical reports
│   │       │   └── DashboardPage.tsx         # Global dashboard
│   │       └── services/      # Frontend services
│   │           └── storage.ts # localStorage wrapper
│   │
│   └── llm/                 # LLM auxiliary module (optional)
│       ├── generator.ts       # Case scenario generation
│       └── feedback.ts        # Personalized feedback explanation generation
│
├── data/                     # Runtime data (game records, not versioned)
├── dist/                     # Build output
├── tests/                    # Test files
│   ├── engine/               # Engine unit tests
│   └── api/                  # API integration tests
│
├── package.json
├── tsconfig.json
├── vite.config.ts
├── vitest.config.ts
├── .gitignore
├── README.md                 # This document (Chinese)
└── buymeacoffee.png          # Donation QR code
```

### Core Module Relationships

```
┌──────────┐    ┌──────────────┐    ┌────────────┐
│ Case     │───▶│ Game State   │───▶│ Rules      │
│ Library  │    │ Machine      │    │ Engine     │
│ cases/   │    │ engine/      │    │ rules/     │
└──────────┘    └──────┬───────┘    └──────┬─────┘
                       │                   │
                       ▼                   ▼
                ┌──────────────┐    ┌────────────┐
                │ Scoring      │    │ Class-     │
                │ Engine       │    │ ification  │
                │ scoring/     │    │ Engine     │
                └──────┬───────┘    │ class-     │
                       │            │ ification/ │
                       │            └────────────┘
                       ▼
                ┌──────────────┐
                │ Profiling    │
                │ profiling/   │
                └──────┬───────┘
                       │
         ┌─────────────┼─────────────┐
         ▼             ▼             ▼
    ┌────────┐   ┌──────────┐  ┌──────────┐
    │ CLI    │   │ API      │  │ Frontend │
    │ play.ts│   │ server.ts│  │ pages/   │
    └────────┘   └──────────┘  └──────────┘
```

### Data Flow

1. **Game Flow**: Case manager selects cases from preset library → Game state machine initializes session → Frontend/CLI displays case info → User selects drugs → Rules engine validates rationality → Scoring engine computes score → Multi-dimensional feedback returned
2. **Persistence**: Game records saved as JSON files → Queryable via CLI or API for history/export
3. **Profile Generation**: Multi-game data aggregation → Medication pattern analysis → Style classification (conservative/precise/aggressive/empirical)

## Player Profiling System

Ladder Play generates personalized medication style profiles based on players' historical choices:

| Style | Characteristics | Typical Behavior |
|-------|-----------------|------------------|
| **Conservative** | Prefers lower-tier drugs | Always uses non-restricted for mild cases, avoids escalation |
| **Precise** | High match rate, appropriate dosing | Drug selection closely matches disease severity |
| **Aggressive** | Tends toward higher-tier drugs | Chooses restricted or special-use for mild-to-moderate cases |
| **Empirical** | Relies on experience, occasional mismatches | Accurate for common infections, prone to errors on rare cases |
| **Volatile** | Unstable choices, unclear pattern | Inconsistent selections for same-tier cases, fluctuating accuracy |

The profiling system provides personalized improvement suggestions and comparative analysis against peers at the same level.

## Preset Case Library

The project includes **22 typical antimicrobial treatment cases** covering the following scenarios:

| Category | Count | Examples |
|----------|-------|----------|
| Community-Acquired Pneumonia | 4 | Mild CAP, Severe CAP, Mycoplasma Pneumonia |
| Urinary Tract Infection | 3 | Uncomplicated UTI, Complicated UTI, Catheter-Associated UTI |
| Intra-Abdominal Infection | 3 | Appendicitis, Biliary Infection, Pancreatitis |
| Skin & Soft Tissue Infection | 3 | Cellulitis, Diabetic Foot, Post-op Wound Infection |
| Bacteremia/Sepsis | 3 | Various pathogen scenarios |
| Post-op Prophylaxis | 3 | Clean/Clean-Contaminated/Contaminated Surgery |
| Special Populations | 3 | Elderly/Children/Pregnant/Renal/Hepatic Impairment |

## Backend Mode Comparison

| Mode | Command | Port | Use Case |
|------|---------|------|----------|
| CLI Interactive | `npm run cli -- play` | Terminal | Quick training, demo |
| API Service | `npm run api` | 3001 | Frontend dev, system integration |
| Production Build | `npm run build` + `npm run start` | Custom | Production deployment |

## Contributing

Contributions on cases, rule improvements, and UI enhancements are welcome!

1. Fork this repository
2. Create a feature branch: `git checkout -b feature/your-feature`
3. Commit changes: `git commit -m 'feat: add new feature'`
4. Push to branch: `git push origin feature/your-feature`
5. Open a Pull Request

### Development Conventions

- Code uses TypeScript strict mode
- Rules engine logic remains side-effect-free (pure function style)
- New cases should follow the format in `src/cases/preset-cases.ts`
- Run `npm test` before committing to ensure tests pass
- Run `npm run build` before committing to ensure build succeeds

## License

ISC

---

## 支持作者

如果您觉得这个项目对您有帮助，欢迎打赏支持！
Wechat:gdgdmp
![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| 币种 | 地址 |
|------|------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |
