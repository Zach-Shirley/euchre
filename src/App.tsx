import { useEffect, useMemo, useState } from "react";
import type { Difficulty } from "./bots/bots";
import { CLUBS, HEARTS, DIAMONDS, ACE, JACK, makeCard } from "./engine/cards";
import { CardDefs, PlayingCard } from "./ui/Card";
import { Dialog, RecordDialog, RulesDialog } from "./ui/panels";
import { bowerOf } from "./ui/model";
import { getRecord } from "./ui/record";
import { load, save } from "./ui/storage";
import { Table } from "./ui/Table";
import { resetTips } from "./ui/coach";
import { getVolume, isMuted, onSoundChange, setMuted, setVolume, sfx } from "./ui/sound";
import { savedGame, useLocalGame, type Settings } from "./ui/useLocalGame";

type Screen = { name: "home" } | { name: "game"; resume: boolean };

const SETTINGS_KEY = "euchre.settings";
const PLAYING_FLAG = "euchre.playing";

function loadSettings(): Settings {
  const s = load<Partial<Settings>>(SETTINGS_KEY, {});
  return {
    difficulty: s.difficulty === "easy" || s.difficulty === "hard" ? s.difficulty : "normal",
    rules: { stickDealer: s.rules?.stickDealer === true },
    pace: s.pace === 0.5 ? 0.5 : 1
  };
}

function initialScreen(): Screen {
  // A refresh during a game goes straight back to the table.
  try {
    if (sessionStorage.getItem(PLAYING_FLAG) === "1" && savedGame()) return { name: "game", resume: true };
  } catch {
    /* storage unavailable */
  }
  return { name: "home" };
}

export default function App() {
  const [screen, setScreen] = useState<Screen>(initialScreen);
  const [settings, setSettings] = useState<Settings>(loadSettings);
  useEffect(() => save(SETTINGS_KEY, settings), [settings]);
  useEffect(() => {
    try {
      sessionStorage.setItem(PLAYING_FLAG, screen.name === "game" ? "1" : "0");
    } catch {
      /* storage unavailable */
    }
  }, [screen.name]);
  return (
    <>
      <CardDefs />
      {screen.name === "home" ? (
        <Home settings={settings} setSettings={setSettings} onPlay={(resume) => setScreen({ name: "game", resume })} />
      ) : (
        <Game settings={settings} setSettings={setSettings} resume={screen.resume} onExit={() => setScreen({ name: "home" })} />
      )}
    </>
  );
}

function Home({ settings, setSettings, onPlay }: { settings: Settings; setSettings: (s: Settings) => void; onPlay: (resume: boolean) => void }) {
  const saved = useMemo(() => savedGame(), []);
  const record = useMemo(() => getRecord(), []);
  const [dialog, setDialog] = useState<null | "rules" | "record">(null);
  const [confirmNew, setConfirmNew] = useState(false);
  const fan = [makeCard(CLUBS, ACE), makeCard(HEARTS, ACE), makeCard(DIAMONDS, JACK), makeCard(HEARTS, JACK)];
  return (
    <div className="home">
      <div className="home-hero">
        <div className="hero-fan" aria-hidden="true">
          {fan.map((c, i) => (
            <PlayingCard key={c} card={c} bower={bowerOf(c, HEARTS)} className="hero-card" style={{ "--i": i } as React.CSSProperties} />
          ))}
        </div>
        <h1>Euchre</h1>
        <p className="tagline">Five cards, one trump suit, and two jacks that rule the table. First team to ten.</p>
      </div>
      <div className="home-panels one">
        <section className="panel">
          {saved && (
            <button className="primary-btn wide" onClick={() => onPlay(true)}>
              Resume game <small>{saved.state.scores[0]} to {saved.state.scores[1]} · {saved.difficulty}</small>
            </button>
          )}
          <button className={saved ? "secondary-btn wide" : "primary-btn wide"} onClick={() => (saved && !confirmNew ? setConfirmNew(true) : onPlay(false))}>
            {confirmNew ? "Tap again to drop the saved game" : "New game"}
          </button>
          <DifficultyPicker value={settings.difficulty} onChange={(difficulty) => setSettings({ ...settings, difficulty })} />
          <label className="toggle">
            <input type="checkbox" checked={settings.rules.stickDealer} onChange={(e) => setSettings({ ...settings, rules: { stickDealer: e.target.checked } })} />
            <span>Stick the dealer <small className="muted">(if everyone passes, the dealer must call)</small></span>
          </label>
          <label className="toggle">
            <input type="checkbox" checked={settings.pace === 0.5} onChange={(e) => setSettings({ ...settings, pace: e.target.checked ? 0.5 : 1 })} />
            <span>Fast bots</span>
          </label>
          <div className="home-links">
            <button className="link-btn" onClick={() => setDialog("rules")}>How to play</button>
            <button className="link-btn" onClick={() => setDialog("record")}>
              Your record{record.games > 0 ? ` · ${record.wins} of ${record.games} won` : ""}
            </button>
          </div>
        </section>
      </div>
      {dialog === "rules" && <RulesDialog onClose={() => setDialog(null)} />}
      {dialog === "record" && <RecordDialog onClose={() => setDialog(null)} />}
      <footer className="home-foot">
        <span>All rights reserved; source is public to read.</span>
        <a href="https://github.com/Zach-Shirley/euchre" target="_blank" rel="noreferrer">GitHub</a>
      </footer>
    </div>
  );
}

const DIFFICULTY_INFO: Record<Difficulty, string> = {
  easy: "They call on a hunch, grab any trick they can and don't count cards.",
  normal: "They count their tricks before calling, lead trumps and help each other.",
  hard: "They imagine dozens of ways the hidden cards could lie before each move."
};

function DifficultyPicker({ value, onChange }: { value: Difficulty; onChange: (d: Difficulty) => void }) {
  return (
    <div className="field">
      <span>Opponents</span>
      <div className="segmented" role="radiogroup" aria-label="Bot difficulty">
        {(["easy", "normal", "hard"] as const).map((d) => (
          <button key={d} role="radio" aria-checked={value === d} className={value === d ? "is-on" : ""} onClick={() => onChange(d)}>
            {d[0].toUpperCase() + d.slice(1)}
          </button>
        ))}
      </div>
      <small className="muted">{DIFFICULTY_INFO[value]} Hollis, your partner, always plays at Normal.</small>
    </div>
  );
}

function Game({ settings, setSettings, resume, onExit }: { settings: Settings; setSettings: (s: Settings) => void; resume: boolean; onExit: () => void }) {
  const [menu, setMenu] = useState(false);
  const [rules, setRules] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [tipsReset, setTipsReset] = useState(false);
  const model = useLocalGame(settings, resume, menu || rules, onExit);
  const close = () => {
    setMenu(false);
    setConfirm(false);
    setTipsReset(false);
  };
  return (
    <>
      <Table model={model} onMenu={() => setMenu(true)} />
      {menu && (
        <Dialog title="Paused" onClose={close}>
          <p className="muted">{model.view.rules.stickDealer ? "Stick the dealer is on. " : ""}Your game is saved in this browser.</p>
          <div className="dialog-actions column">
            <button className="primary-btn" onClick={close}>Keep playing</button>
          </div>
          <div className="menu-section">
            <DifficultyPicker value={model.difficulty} onChange={model.setDifficulty} />
            <label className="toggle">
              <input type="checkbox" checked={settings.pace === 0.5} onChange={(e) => setSettings({ ...settings, pace: e.target.checked ? 0.5 : 1 })} />
              <span>Fast bots</span>
            </label>
            <VolumeControl />
          </div>
          <div className="dialog-actions column">
            <button className="secondary-btn" onClick={() => { setRules(true); close(); }}>How to play</button>
            <button className="secondary-btn" disabled={tipsReset} onClick={() => { resetTips(); setTipsReset(true); }}>
              {tipsReset ? "Tips will show again" : "Show the beginner tips again"}
            </button>
            {confirm ? (
              <button className="secondary-btn danger" onClick={() => { model.newGame(); close(); }}>Yes, throw this game away and restart</button>
            ) : (
              <button className="secondary-btn" onClick={() => setConfirm(true)}>Restart</button>
            )}
            <button className="secondary-btn" onClick={onExit}>Main menu</button>
          </div>
        </Dialog>
      )}
      {rules && <RulesDialog onClose={() => setRules(false)} />}
    </>
  );
}

function VolumeControl() {
  const [vol, setVol] = useState(() => (isMuted() ? 0 : getVolume()));
  useEffect(() => onSoundChange(() => setVol(isMuted() ? 0 : getVolume())), []);
  return (
    <div className="field">
      <span>Sound volume</span>
      <div className="volume-row">
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={Math.round(vol * 100)}
          aria-label="Sound volume"
          onChange={(e) => {
            const v = Number(e.target.value) / 100;
            setVol(v);
            setVolume(v);
            if (v === 0) setMuted(true);
          }}
          onPointerUp={() => sfx.preview()}
          onKeyUp={() => sfx.preview()}
        />
        <output>{vol === 0 ? "Off" : `${Math.round(vol * 100)}%`}</output>
      </div>
    </div>
  );
}
