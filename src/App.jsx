import React, { useEffect, useMemo, useState } from "react";

const API_BASE = "https://hvm-backend-jpe1.onrender.com/api1";

const STATIONS = [
  { id: "edu", num: 1, name: "Education", human: { label: "Human Teacher", price: 45 }, ai: { label: "AI Tutor", price: 10 } },
  { id: "art", num: 2, name: "Art", human: { label: "Human Artwork", price: 35 }, ai: { label: "AI Artwork", price: 5 } },
  { id: "doc", num: 3, name: "Doctor", human: { label: "Human Doctor", price: 50 }, ai: { label: "AI Doctor", price: 12 } },
  { id: "mus", num: 4, name: "Music", human: { label: "Human Musician", price: 30 }, ai: { label: "AI Music", price: 4 } },
  { id: "cmp", num: 5, name: "Companionship", human: { label: "Human Companion", price: 40 }, ai: { label: "AI Robot", price: 8 } },
];

export default function App() {
  const [isWall, setIsWall] = useState(window.location.hash === "#results");
  const [step, setStep] = useState("start"); // start | r1 | reflect | r2 | summary
  const [stationIndex, setStationIndex] = useState(0); // 0..4 for one category per page
  const [visitor, setVisitor] = useState(null);
  const [nameInput, setNameInput] = useState("");
  const [r1, setR1] = useState({});
  const [r2, setR2] = useState({});
  const [reflection, setReflection] = useState({ why: "", driver: "", afford: "" });
  const [msg, setMsg] = useState("");
  const [allVisitors, setAllVisitors] = useState([]);

  useEffect(() => {
    const onHash = () => setIsWall(window.location.hash === "#results");
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // Read ?s=1..5&c=human|ai from a scanned QR code and jump to that category page
  useEffect(() => {
    if (!visitor) return;
    const params = new URLSearchParams(window.location.search);
    const sNum = parseInt(params.get("s") || "", 10);
    const side = params.get("c");
    const idx = sNum - 1;
    const station = STATIONS[idx];
    if (station && (side === "human" || side === "ai")) {
      const roundNum = step === "r2" ? 2 : 1;
      setStationIndex(idx);
      handleChoose(station.id, side, roundNum);
      if (step === "start") setStep("r1");
    }
  }, [visitor]);

  // Poll live results from Django backend when on #results wall
  useEffect(() => {
    if (!isWall) return;
    const load = async () => {
      try {
        const res = await fetch(`${API_BASE}/results/`);
        if (res.ok) {
          const data = await res.json();
          setAllVisitors(data.visitors || []);
        }
      } catch (e) {
        console.warn("Django backend not reachable yet.");
      }
    };
    load();
    const timer = setInterval(load, 4000);
    return () => clearInterval(timer);
  }, [isWall]);

  const spent = (map) =>
    STATIONS.reduce((sum, s) => (map[s.id] ? sum + s[map[s.id]].price : sum), 0);

  async function startSession(e) {
    e.preventDefault();
    if (!nameInput.trim()) return;
    try {
      const res = await fetch(`${API_BASE}/visitors/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: nameInput.trim() }),
      });
      const data = await res.json();
      setVisitor(data);
      setStationIndex(0);
      setStep("r1");
    } catch (err) {
      // Fallback for local preview without Django running
      const caps = [60, 100, 300];
      setVisitor({ id: Date.now(), name: nameInput.trim(), budget: caps[Math.floor(Math.random() * caps.length)] });
      setStationIndex(0);
      setStep("r1");
    }
  }

  async function handleChoose(stationId, side, roundNum) {
    const station = STATIONS.find((s) => s.id === stationId);
    const map = roundNum === 1 ? r1 : r2;
    const setMap = roundNum === 1 ? setR1 : setR2;

    if (roundNum === 1) {
      const prev = map[stationId];
      const refund = prev ? station[prev].price : 0;
      if (spent(map) - refund + station[side].price > visitor.budget) {
        setMsg(`Not enough money for ${station[side].label} (€${station[side].price}).`);
        return;
      }
    }
    setMsg("");
    const nextMap = { ...map, [stationId]: side };
    setMap(nextMap);

    try {
      await fetch(`${API_BASE}/visitors/${visitor.id}/choice/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ station_id: stationId, side, round_num: roundNum }),
      });
    } catch (e) {
      // Keep local state if offline
    }
  }

  async function submitReflection() {
    if (!reflection.why.trim() || !reflection.driver || !reflection.afford) {
      setMsg("Please answer all 3 reflection questions before starting Round 2.");
      return;
    }
    setMsg("");
    try {
      await fetch(`${API_BASE}/visitors/${visitor.id}/reflection/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(reflection),
      });
    } catch (e) {
      // Keep local state if offline
    }
    setR2({ ...r1 });
    setStationIndex(0);
    setStep("r2");
  }

  const currentStation = STATIONS[stationIndex] || STATIONS[0];
  const activeMap = step === "r1" ? r1 : r2;
  const activeRoundNum = step === "r1" ? 1 : 2;

  function handleNextCategory() {
    if (!activeMap[currentStation.id]) {
      setMsg(`Please choose ${currentStation.human.label} or ${currentStation.ai.label} before clicking Next.`);
      return;
    }
    setMsg("");
    if (stationIndex < STATIONS.length - 1) {
      setStationIndex((i) => i + 1);
    } else {
      setStep(step === "r1" ? "reflect" : "summary");
    }
  }

  const stats = useMemo(() => {
    const total = allVisitors.length;
    const slots = total * STATIONS.length;
    let h1 = 0, h2 = 0;
    allVisitors.forEach((v) => {
      STATIONS.forEach((s) => {
        if (v.r1?.[s.id] === "human") h1++;
        if (v.r2?.[s.id] === "human") h2++;
      });
    });
    const r1Pct = slots ? Math.round((h1 / slots) * 100) : 0;
    const r2Pct = slots ? Math.round((h2 / slots) * 100) : 0;
    return { total, r1Pct, r2Pct, shift: r2Pct - r1Pct };
  }, [allVisitors]);

  return (
    <div className="min-h-screen bg-[#0E0B09] text-[#F2EAE0] p-4 sm:p-8 font-sans">
      <div className="max-w-4xl mx-auto">
        <header className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-6 border-b border-white/15">
          <h1 className="text-xl font-bold tracking-wide">THE HUMAN VS. MACHINE MARKETPLACE</h1>
          <div className="flex gap-2">
            <button
              onClick={() => { window.location.hash = isWall ? "" : "#results"; }}
              className="px-4 py-2 rounded-full text-xs font-semibold border border-white/20 hover:border-[#CFA268]"
            >
              {isWall ? "← Back to Visitor Flow" : "Live Results Wall (#results)"}
            </button>
          </div>
        </header>

        {isWall ? (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-4 rounded-2xl bg-[#1A1410] border border-white/10">
                <div className="text-xs text-[#B8A996] uppercase">Visitors</div>
                <div className="text-2xl font-bold">{stats.total}</div>
              </div>
              <div className="p-4 rounded-2xl bg-[#1A1410] border border-white/10">
                <div className="text-xs text-[#B8A996] uppercase">R1 Human</div>
                <div className="text-2xl font-bold text-[#D97A5A]">{stats.r1Pct}%</div>
              </div>
              <div className="p-4 rounded-2xl bg-[#1A1410] border border-white/10">
                <div className="text-xs text-[#B8A996] uppercase">R2 Human (∞)</div>
                <div className="text-2xl font-bold text-[#6FB3C8]">{stats.r2Pct}%</div>
              </div>
              <div className="p-4 rounded-2xl bg-[#1A1410] border border-white/10">
                <div className="text-xs text-[#B8A996] uppercase">Shift</div>
                <div className="text-2xl font-bold text-[#CFA268]">{stats.shift >= 0 ? "+" : ""}{stats.shift}%</div>
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-[#1A1410] border border-white/10">
              <h2 className="text-xl font-bold mb-4">Public Reflection Board</h2>
              <div className="grid sm:grid-cols-2 gap-3">
                {allVisitors.filter((v) => v.why).map((v) => (
                  <div key={v.id} className="p-4 rounded-xl bg-black/40 border border-[#CFA268]/30">
                    <p className="text-sm mb-2">“{v.why}”</p>
                    <div className="text-xs text-[#B8A996]">€{v.budget} • {v.driver} • {v.afford}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : step === "start" ? (
          <form onSubmit={startSession} className="p-6 rounded-2xl bg-[#1A1410] border border-white/10 space-y-4">
            <h2 className="text-3xl font-bold">Welcome to the Marketplace</h2>
            <p className="text-[#B8A996]">Enter your name to receive a random budget (€60, €100, or €300).</p>
            <input
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              required
              placeholder="Your name..."
              className="w-full p-3 rounded-xl bg-black/50 border border-white/15"
            />
            <button type="submit" className="w-full py-3 rounded-full bg-[#CFA268] text-[#14100C] font-bold">
              Get My Budget & Start →
            </button>
          </form>
        ) : (step === "r1" || step === "r2") ? (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-[#1A1410] border border-white/10 flex flex-wrap justify-between items-center gap-3">
              <div>
                <div className="text-xs text-[#B8A996]">{visitor.name} • Category {stationIndex + 1} of {STATIONS.length}</div>
                <div className="font-bold">{step === "r1" ? "Round 1: Budget Round" : "Round 2: Unlimited Money (∞)"}</div>
              </div>
              <div className="text-2xl font-bold text-[#CFA268]">
                {step === "r1" ? `€${Math.max(0, visitor.budget - spent(r1))}` : "∞"}
              </div>
            </div>

            {msg && <div className="p-3 rounded-xl bg-[#D97A5A]/20 border border-[#D97A5A] text-sm">{msg}</div>}

            <div className="p-6 rounded-2xl bg-[#1A1410] border border-white/10 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#CFA268] uppercase">
                  Station {currentStation.num} • {currentStation.name}
                </span>
                <span className="text-xs text-[#B8A996]">
                  {activeMap[currentStation.id] ? `Selected: ${activeMap[currentStation.id] === "human" ? currentStation.human.label : currentStation.ai.label}` : "Choose one option"}
                </span>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleChoose(currentStation.id, "human", activeRoundNum)}
                  className={`p-5 rounded-xl text-left border transition ${activeMap[currentStation.id] === "human" ? "border-[#7CE8FF] bg-[#D97A5A]/20" : "border-[#D97A5A]/40 bg-black/30"}`}
                >
                  <div className="text-xs text-[#D97A5A] font-bold">HUMAN</div>
                  <div className="text-lg font-bold">{currentStation.human.label}</div>
                  <div className="text-xl font-bold mt-1">{step === "r1" ? `€${currentStation.human.price}` : "∞"}</div>
                </button>

                <button
                  type="button"
                  onClick={() => handleChoose(currentStation.id, "ai", activeRoundNum)}
                  className={`p-5 rounded-xl text-left border transition ${activeMap[currentStation.id] === "ai" ? "border-[#7CE8FF] bg-[#6FB3C8]/20" : "border-[#6FB3C8]/40 bg-black/30"}`}
                >
                  <div className="text-xs text-[#6FB3C8] font-bold">AI / MACHINE</div>
                  <div className="text-lg font-bold">{currentStation.ai.label}</div>
                  <div className="text-xl font-bold mt-1">{step === "r1" ? `€${currentStation.ai.price}` : "∞"}</div>
                </button>
              </div>
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                disabled={stationIndex === 0}
                onClick={() => { setMsg(""); setStationIndex((i) => Math.max(0, i - 1)); }}
                className="px-5 py-3 rounded-full border border-white/20 font-bold disabled:opacity-40"
              >
                ← Back
              </button>
              <button
                type="button"
                onClick={handleNextCategory}
                className="flex-1 py-3 rounded-full bg-[#CFA268] text-[#14100C] font-bold"
              >
                {stationIndex < STATIONS.length - 1
                  ? `Next: ${STATIONS[stationIndex + 1].name} →`
                  : step === "r1"
                    ? "Continue to Reflection →"
                    : "Finish & Compare →"}
              </button>
            </div>
          </div>
        ) : step === "reflect" ? (
          <div className="p-6 rounded-2xl bg-[#1A1410] border border-white/10 space-y-4">
            <h2 className="text-2xl font-bold">Quick Reflection</h2>
            <textarea
              rows={3}
              value={reflection.why}
              onChange={(e) => setReflection({ ...reflection, why: e.target.value })}
              placeholder="1. Why did you pick those options?"
              className="w-full p-3 rounded-xl bg-black/50 border border-white/15"
            />
            <div className="flex flex-wrap gap-2">
              {["Price", "Quality", "Authenticity", "Emotional Value"].map((d) => (
                <button
                  key={d}
                  onClick={() => setReflection({ ...reflection, driver: d })}
                  className={`px-4 py-2 rounded-full text-xs font-bold border ${reflection.driver === d ? "bg-[#CFA268] text-black border-[#CFA268]" : "border-white/20"}`}
                >
                  {d}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {["What I preferred", "What I could afford", "A mix of both"].map((a) => (
                <button
                  key={a}
                  onClick={() => setReflection({ ...reflection, afford: a })}
                  className={`px-4 py-2 rounded-full text-xs font-bold border ${reflection.afford === a ? "bg-[#CFA268] text-black border-[#CFA268]" : "border-white/20"}`}
                >
                  {a}
                </button>
              ))}
            </div>
            {msg && <div className="text-sm text-[#D97A5A]">{msg}</div>}
            <button onClick={submitReflection} className="w-full py-3 rounded-full bg-[#CFA268] text-[#14100C] font-bold">
              Next: Unlimited Money Round (∞) →
            </button>
          </div>
        ) : (
          <div className="p-6 rounded-2xl bg-[#1A1410] border border-white/10 space-y-4">
            <h2 className="text-2xl font-bold">Your Comparison</h2>
            {STATIONS.map((s) => (
              <div key={s.id} className="flex justify-between py-2 border-b border-white/10 text-sm">
                <span className="font-bold">{s.name}</span>
                <span>R1: {r1[s.id]} → R2: {r2[s.id]}</span>
              </div>
            ))}
            <button onClick={() => { window.location.hash = "#results"; }} className="w-full py-3 rounded-full bg-[#CFA268] text-[#14100C] font-bold">
              Open Live Results Wall →
            </button>
          </div>
        )}
      </div>
    </div>
  );
}