export function formatClock(totalSeconds) {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export class HudLedgerController {
  constructor() {
    this.elApp = document.getElementById('app-shell');
    this.elWingBadge = document.getElementById('wing-badge');
    this.elSeedBadge = document.getElementById('seed-badge');
    this.elTime = document.getElementById('stat-time');
    this.elSteps = document.getElementById('stat-steps');
    this.elSeals = document.getElementById('stat-seals');
    this.elPenalties = document.getElementById('stat-penalties');
    this.elMapped = document.getElementById('stat-mapped');

    this.elGateStatus = document.getElementById('gate-status');
    this.elGateText = document.getElementById('gate-status-text');
    this.elWingProgress = document.getElementById('wing-progress-tag');
    this.elEchoCue = document.getElementById('echo-cue');
    this.elEchoText = document.getElementById('echo-cue-text');

    this.elToolCompass = document.getElementById('tool-compass');
    this.elToolCompassState = document.getElementById('tool-compass-state');
    this.elToolPrism = document.getElementById('tool-prism');
    this.elToolPrismState = document.getElementById('tool-prism-state');

    this.elFolioWing = document.getElementById('folio-wing-title');
    this.elFolioPct = document.getElementById('folio-mapped-pct');
    this.elMappedFill = document.getElementById('mapped-progress-fill');
    this.elLogList = document.getElementById('expedition-log');

    this.elBlueprintModal = document.getElementById('blueprint-modal');
    this.elBlueprintTitle = document.getElementById('blueprint-title');
    this.elBlueprintStats = document.getElementById('blueprint-stats');

    this.elVictoryModal = document.getElementById('victory-modal');
    this.elVictoryMap = document.getElementById('victory-map-canvas');
    this.elLedgerGrade = document.getElementById('ledger-grade');
    this.elLedgerSummary = document.getElementById('ledger-summary');
    this.elLedgerSplits = document.getElementById('ledger-splits');
  }

  /** Synchronize header telemetry, tool pills, Echo indicator, and gate banner. */
  update(state, breachTarget) {
    const maze = state.maze;
    const totalTime = state.elapsed + state.penaltySeconds;
    const sealsTotal = maze.seals.length;
    const exitOpen = state.sealsCollected >= sealsTotal;

    this.elApp.dataset.wing = String(maze.config.id);
    this.elApp.dataset.screen = state.victory ? 'victory' : state.folioOpen ? 'folio' : 'play';

    this.elWingBadge.textContent = maze.config.name.toUpperCase();
    this.elSeedBadge.textContent = state.dailyMode ? `DAILY #${state.seed}` : `SEED #${state.seed}`;
    this.elTime.textContent = formatClock(totalTime);
    this.elSteps.textContent = `${state.steps} / ${state.cumulativePar}`;
    this.elSeals.textContent = `${state.sealsCollected} / ${sealsTotal}`;
    this.elPenalties.textContent = String(state.penalties);
    this.elMapped.textContent = `${state.mappedPct}%`;

    this.elFolioWing.textContent = maze.config.name;
    this.elFolioPct.textContent = `${state.mappedPct}%`;
    this.elMappedFill.style.width = `${state.mappedPct}%`;
    this.elWingProgress.textContent = `WING ${maze.config.id} OF 3 · ${maze.size}×${maze.size}`;

    if (exitOpen) {
      this.elGateStatus.classList.remove('status-sealed');
      this.elGateStatus.classList.add('status-open');
      this.elGateText.textContent = 'ASTROLABE EXIT OPEN — PROCEED TO PORTAL';
    } else {
      this.elGateStatus.classList.remove('status-open');
      this.elGateStatus.classList.add('status-sealed');
      this.elGateText.textContent = `SUN SEALS ${state.sealsCollected}/${sealsTotal} — ASTROLABE SEALED`;
    }

    if (state.echoIntensity > 0.35 && state.echoDistance > 0) {
      this.elEchoCue.classList.remove('hidden');
      const unit = state.echoDistance === 1 ? 'TILE' : 'TILES';
      this.elEchoText.textContent = `DEAD-END ECHO · SEALED ALCOVE (${state.echoDistance} ${unit})`;
    } else {
      this.elEchoCue.classList.add('hidden');
    }

    // Tool pill states.
    this.elToolCompass.classList.toggle('is-active', state.compassTimer > 0);
    this.elToolCompass.classList.toggle('is-cooldown', state.compassCooldown > 0 && state.compassTimer <= 0);
    if (state.compassTimer > 0) {
      this.elToolCompassState.textContent = `ACTIVE ${state.compassTimer.toFixed(1)}s`;
    } else if (state.compassCooldown > 0) {
      this.elToolCompassState.textContent = `${state.compassCooldown.toFixed(1)}s`;
    } else {
      this.elToolCompassState.textContent = 'READY';
    }

    const canPhase = breachTarget !== null && state.prismCharges >= breachTarget.cost;
    this.elToolPrism.classList.toggle('is-phase-ready', canPhase);
    if (canPhase) {
      this.elToolPrismState.textContent = breachTarget.isPrismRift ? 'FREE RIFT [E]' : 'BREACH [E]';
    } else {
      this.elToolPrismState.textContent = `${state.prismCharges} CHARGE${state.prismCharges === 1 ? '' : 'S'}`;
    }

    this.elBlueprintModal.classList.toggle('hidden', !state.folioOpen || state.victory);
    if (state.folioOpen) {
      this.elBlueprintTitle.textContent = `${maze.config.name} — Architect's Survey Blueprint`;
      const exitTag = exitOpen ? 'EXIT OPEN' : `SEALS ${state.sealsCollected}/${sealsTotal}`;
      this.elBlueprintStats.textContent = `${state.mappedPct}% MAPPED · ${exitTag} · TIME ${formatClock(totalTime)}`;
    }
  }

  /** Render compact 4-line Expedition Log safely without innerHTML. */
  renderLogs(logs) {
    this.elLogList.replaceChildren();
    const visible = logs.slice(0, 4);
    for (const item of visible) {
      const li = document.createElement('li');
      if (item.tone) li.classList.add(`log-${item.tone}`);
      const tSpan = document.createElement('span');
      tSpan.className = 'log-time';
      tSpan.textContent = `[${item.time}]`;
      const mSpan = document.createElement('span');
      mSpan.textContent = item.text;
      li.append(tSpan, mSpan);
      this.elLogList.appendChild(li);
    }
  }

  /** Show the Victory Cartographer's Ledger with Wing splits and route efficiency comparison. */
  showVictoryLedger(state, splits, mapRenderer, finalWingSnapshot) {
    const totalTime = state.elapsed + state.penaltySeconds;
    const totalPar = splits.reduce((acc, s) => acc + s.parSteps, 0);
    const totalSteps = splits.reduce((acc, s) => acc + s.steps, 0);
    const eff = Math.min(125, Math.round((totalPar / Math.max(1, totalSteps)) * 100));

    let grade = 'C';
    if (eff >= 95 && state.penalties === 0) grade = 'S';
    else if (eff >= 72 && state.penalties <= 2) grade = 'A';
    else if (eff >= 52) grade = 'B';

    this.elLedgerGrade.textContent = grade;

    const summaryCards = [
      { label: 'FINAL TIME', value: formatClock(totalTime), accent: false },
      { label: 'TOTAL STEPS / PAR', value: `${totalSteps} / ${totalPar}`, accent: false },
      { label: 'ROUTE EFFICIENCY', value: `${eff}%`, accent: true },
      { label: 'PENALTIES / BREACHES', value: `${state.penalties} / ${state.totalBreaches}`, accent: false },
    ];

    this.elLedgerSummary.replaceChildren();
    for (const card of summaryCards) {
      const box = document.createElement('div');
      box.className = card.accent ? 'summary-box summary-box-accent' : 'summary-box';
      const lbl = document.createElement('div');
      lbl.className = 'summary-box-label';
      lbl.textContent = card.label;
      const val = document.createElement('div');
      val.className = 'summary-box-val';
      val.textContent = card.value;
      box.append(lbl, val);
      this.elLedgerSummary.appendChild(box);
    }

    this.elLedgerSplits.replaceChildren();
    for (const sp of splits) {
      const tr = document.createElement('tr');
      const cells = [
        sp.name,
        formatClock(sp.time),
        `${sp.steps} / ${sp.parSteps}`,
        String(sp.penalties),
        `${sp.mappedPct}%`,
      ];
      for (const text of cells) {
        const td = document.createElement('td');
        td.textContent = text;
        tr.appendChild(td);
      }
      this.elLedgerSplits.appendChild(tr);
    }

    mapRenderer.renderVictoryComparison(this.elVictoryMap, state, finalWingSnapshot);
    this.elVictoryModal.classList.remove('hidden');
  }

  hideVictoryLedger() {
    this.elVictoryModal.classList.add('hidden');
  }
}
