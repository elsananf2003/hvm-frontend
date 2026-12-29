import React, { useEffect, useMemo, useState } from "react";

const API_BASE = "https://hvm-backend-jpe1.onrender.com/api";

const STATIONS = [
  {
    id: "edu",
    num: 1,
    name: "Education",
    human: { label: "Human Teacher", price: 45, image: "/images/edu-human.jpg" },
    ai: { label: "AI Tutor", price: 10, image: "/images/edu-ai.jpg" },
  },
  {
    id: "art",
    num: 2,
    name: "Art",
    human: { label: "Human Artwork", price: 35, image: "/images/art-human.jpg" },
    ai: { label: "AI Artwork", price: 5, image: "/images/art-ai.jpg" },
  },
  {
    id: "doc",
    num: 3,
    name: "Doctor",
    human: { label: "Human Doctor", price: 50, image: "/images/doc-human.jpg" },
    ai: { label: "AI Doctor", price: 12, image: "/images/doc-ai.jpg" },
  },
  {
    id: "mus",
    num: 4,
    name: "Music",
    human: { label: "Human Musician", price: 30, image: "/images/mus-human.jpg" },
    ai: { label: "AI Music", price: 4, image: "/images/mus-ai.jpg" },
  },
  {
    id: "cmp",
    num: 5,
    name: "Companionship",
    human: { label: "Human Companion", price: 40, image: "/images/cmp-human.jpg" },
    ai: { label: "AI Robot", price: 8, image: "/images/cmp-ai.jpg" },
  },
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

  const guiltReceipt = useMemo(() => {
    const potentialHumanTotal = STATIONS.reduce((sum, s) => sum + s.human.price, 0);
    const actualR1Spent = spent(r1);
    const savedByAi = Math.max(0, potentialHumanTotal - actualR1Spent);
    const gaveUpHumans = STATIONS
      .filter((s) => r1[s.id] === "ai")
      .map((s) => s.human.label);
    return { savedByAi, gaveUpHumans };
  }, [r1]);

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

    // Station-by-station Round 1 vs Round 2 Human %
    const byStation = STATIONS.map((s) => {
      const c1 = allVisitors.filter((v) => v.r1?.[s.id]).length;
      const c2 = allVisitors.filter((v) => v.r2?.[s.id]).length;
      const human1 = allVisitors.filter((v) => v.r1?.[s.id] === "human").length;
      const human2 = allVisitors.filter((v) => v.r2?.[s.id] === "human").length;
      return {
        id: s.id,
        name: s.name,
        r1Pct: c1 ? Math.round((human1 / c1) * 100) : 0,
        r2Pct: c2 ? Math.round((human2 / c2) * 100) : 0,
      };
    });

    // Wealth-tier comparison: Poor (€60), Middle Class (€100), Rich (€300)
    const tiers = [
      { key: "poor", label: "Poor (€60)", budget: 60, barClass: "bg-[#D97A5A]" },
      { key: "mid", label: "Middle Class (€100)", budget: 100, barClass: "bg-[#CFA268]" },
      { key: "rich", label: "Rich (€300)", budget: 300, barClass: "bg-[#6FB3C8]" },
    ].map((t) => {
      const group = allVisitors.filter((v) => Number(v.budget) === t.budget);
      const gSlots = group.length * STATIONS.length;
      let gH1 = 0, gH2 = 0, spentSum = 0;
      group.forEach((v) => {
        STATIONS.forEach((s) => {
          if (v.r1?.[s.id] === "human") gH1++;
          if (v.r2?.[s.id] === "human") gH2++;
          const side = v.r1?.[s.id];
          if (side) spentSum += s[side].price;
        });
      });
      return {
        ...t,
        count: group.length,
        avgSpent: group.length ? Math.round(spentSum / group.length) : 0,
        r1Pct: gSlots ? Math.round((gH1 / gSlots) * 100) : 0,
        r2Pct: gSlots ? Math.round((gH2 / gSlots) * 100) : 0,
      };
    });

    // Decision drivers & Preferred vs. Affordable breakdowns
    const drivers = ["Price", "Quality", "Authenticity", "Emotional Value"].map((label) => {
      const count = allVisitors.filter((v) => v.driver === label).length;
      return { label, count, pct: total ? Math.round((count / total) * 100) : 0 };
    });

    const affords = ["What I preferred", "What I could afford", "A mix of both"].map((label) => {
      const count = allVisitors.filter((v) => v.afford === label).length;
      return { label, count, pct: total ? Math.round((count / total) * 100) : 0 };
    });

    // Switch rate: how many visitors changed at least 1 station from R1 to R2
    const switchers = allVisitors.filter((v) =>
      STATIONS.some((s) => v.r1?.[s.id] && v.r2?.[s.id] && v.r1[s.id] !== v.r2[s.id])
    ).length;
    const switchPct = total ? Math.round((switchers / total) * 100) : 0;

    // Regret / Switch Heatmap: stations sorted by biggest jump from AI (R1) to Human (R2)
    const switchHeatmap = byStation
      .map((s) => ({ ...s, jump: s.r2Pct - s.r1Pct }))
      .sort((a, b) => b.jump - a.jump);

    return { total, r1Pct, r2Pct, shift: r2Pct - r1Pct, switchPct, switchHeatmap, byStation, tiers, drivers, affords };
  }, [allVisitors]);

  const [tierFilter, setTierFilter] = useState("all");
  const [driverFilter, setDriverFilter] = useState("all");

  const filteredReflections = useMemo(() => {
    return allVisitors.filter((v) => {
      if (!v.why) return false;
      if (tierFilter !== "all" && Number(v.budget) !== Number(tierFilter)) return false;
      if (driverFilter !== "all" && v.driver !== driverFilter) return false;
      return true;
    });
  }, [allVisitors, tierFilter, driverFilter]);

  return (
    <div className="relative min-h-screen text-[#F2EAE0] p-4 sm:p-8 font-sans overflow-x-hidden">
      {/* Looping Background Video + Dark Overlay */}
      <div className="fixed inset-0 -z-10 overflow-hidden pointer-events-none bg-[#0E0B09]">
        <video
          autoPlay
          loop
          muted
          playsInline
          poster="/images/background.jpg"
          className="w-full h-full object-cover"
        >
          <source src="/videos/background.mp4" type="video/mp4" />
        </video>
        <div className="absolute inset-0 bg-[#0E0B09]/70" />
      </div>

      <div className="relative max-w-5xl mx-auto">
        <header className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-6 border-b border-white/15">
          <h1
  className="text-xl font-bold tracking-widest uppercase"
  style={{ fontFamily: '"Orbitron", sans-serif' }}
>
  THE HUMAN VS. MACHINE MARKETPLACE
</h1>
          <div className="flex gap-2">
            <button
              onClick={() => { window.location.hash = isWall ? "" : "#results"; }}
              className="px-4 py-2 rounded-full text-xs font-semibold border border-white/20 hover:border-[#1CCCC5] uppercase"
            >
              {isWall ? "Back to Visitor Flow" : "Live Results Wall"}
            </button>
          </div>
        </header>
        {isWall ? (
          <div className="space-y-6">
            {/* Top KPIs */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="p-4 rounded-2xl bg-[#1A1410]/35 backdrop-blur-md border border-white/15">
                <div className="text-xs text-[#B8A996] uppercase">Visitors</div>
                <div className="text-2xl font-bold">{stats.total}</div>
              </div>
              <div className="p-4 rounded-2xl bg-[#1A1410]/35 backdrop-blur-md border border-white/15">
                <div className="text-xs text-[#B8A996] uppercase">R1 Human</div>
                <div className="text-2xl font-bold text-[#D97A5A]">{stats.r1Pct}%</div>
              </div>
              <div className="p-4 rounded-2xl bg-[#1A1410]/35 backdrop-blur-md border border-white/15">
                <div className="text-xs text-[#B8A996] uppercase">R2 Human (∞)</div>
                <div className="text-2xl font-bold text-[#6FB3C8]">{stats.r2Pct}%</div>
              </div>
              <div className="p-4 rounded-2xl bg-[#1A1410]/35 backdrop-blur-md border border-white/15">
                <div className="text-xs text-[#B8A996] uppercase">Shift</div>
                <div className="text-2xl font-bold text-[#1CCCC5]">{stats.shift >= 0 ? "+" : ""}{stats.shift}%</div>
              </div>
              <div className="p-4 rounded-2xl bg-[#1A1410]/35 backdrop-blur-md border border-white/15">
                <div className="text-xs text-[#B8A996] uppercase">Changed Picks</div>
                <div className="text-2xl font-bold text-[#F2EAE0]">{stats.switchPct}%</div>
              </div>
            </div>

            {/* Graphs: Limited vs Unlimited + Wealth Tiers */}
            <div className="grid lg:grid-cols-2 gap-4">
              <div className="p-6 rounded-2xl bg-[#1A1410]/35 backdrop-blur-md border border-[#AEAEAE]/15 space-y-4">
                <div>
                  <h2 className="text-xl font-bold tracking-widest uppercase"
                  style={{ fontFamily: '"Orbitron", sans-serif' }}>Limited Money vs. Unlimited (∞)</h2>
                  <p className="text-xs text-[#AEAEAE] uppercase">Human choice % per station (R1 top bar, R2 bottom bar).</p>
                </div>
                {stats.byStation.map((row) => (
                  <div key={row.id} className="space-y-1">
                    <div className="flex justify-between text-xs font-semibold">
                      <span>{row.name}</span>
                      <span className="text-[#1CCCC5]">R1 {row.r1Pct}% → R2 {row.r2Pct}%</span>
                    </div>
                    <div className="h-2.5 rounded-full bg-white/10 overflow-hidden">
                      <div className="h-full bg-[#D97A5A]" style={{ width: `${row.r1Pct}%` }} />
                    </div>
                    <div className="h-2.5 rounded-full bg-white/10 overflow-hidden">
                      <div className="h-full bg-[#6FB3C8]" style={{ width: `${row.r2Pct}%` }} />
                    </div>
                  </div>
                ))}
              </div>

              <div className="p-6 rounded-2xl bg-[#1A1410]/35 backdrop-blur-md border border-[#AEAEAE]/15 space-y-4">
                <div>
                  <h2 className="text-xl font-bold tracking-widest uppercase"
                  style={{ fontFamily: '"Orbitron", sans-serif' }}>lower Class vs. Middle Class vs. higher Class</h2>
                  <p className="text-xs text-[#AEAEAE] uppercase">Human choice % by starting budget in Round 1 vs. Round 2.</p>
                </div>
                {stats.tiers.map((t) => (
                  <div key={t.key} className="p-3.5 rounded-xl bg-black/30 backdrop-blur-sm border border-white/15 space-y-2">
                    <div className="flex justify-between text-xs font-bold">
                      <span>{t.label} <span className="text-[#B8A996] font-normal ">({t.count} visitors • avg €{t.avgSpent} spent)</span></span>
                      <span className="text-[#1CCCC5]">+{t.r2Pct - t.r1Pct}%</span>
                    </div>
                    <p className="text-[11px] text-[#B8A996] uppercase">
                      {t.r2Pct - t.r1Pct > 15
                        ? "Tight budget heavily suppressed human choices until ∞ unlocked."
                        : "Choices stayed relatively steady even when money became unlimited."}
                    </p>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-[#B8A996]">
                        <span>R1 Budget</span><span>{t.r1Pct}% Human</span>
                      </div>
                      <div className="h-2.5 rounded-full bg-white/10 overflow-hidden">
                        <div className={`h-full ${t.barClass}`} style={{ width: `${t.r1Pct}%` }} />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-[#B8A996]">
                        <span>R2 Unlimited (∞)</span><span>{t.r2Pct}% Human</span>
                      </div>
                      <div className="h-2.5 rounded-full bg-white/10 overflow-hidden">
                        <div className="h-full bg-[#6FB3C8]" style={{ width: `${t.r2Pct}%` }} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Regret / Switch Heatmap */}
            <div className="p-6 rounded-2xl bg-[#1A1410]/35 backdrop-blur-md border border-white/15 space-y-3">
              <div>
                <h2 className="text-xl font-bold tracking-widest uppercase"
                  style={{ fontFamily: '"Orbitron", sans-serif' }}>Regret / Switch Heatmap</h2>
                <p className="text-xs text-[#B8A996] uppercase">Which stations saw the biggest jump from AI in Round 1 to Human in Round 2.</p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 uppercase">
                {stats.switchHeatmap.map((item) => {
                  const intensity = Math.min(1, Math.max(0.15, item.jump / 60));
                  return (
                    <div
  key={item.id}
  className="p-3.5 rounded-xl border border-[#1CCCC5]/30 backdrop-blur-sm bg-black/60"
>
                      <div className="text-xs font-bold text-[#F2EAE0]">{item.name}</div>
                      <div className="text-2xl font-bold text-[#1CCCC5] mt-1">
                        {item.jump >= 0 ? `+${item.jump}%` : `${item.jump}%`}
                      </div>
                      <div className="text-[11px] text-[#B8A996]">R1 {item.r1Pct}% → R2 {item.r2Pct}%</div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Drivers & Preferred vs Affordable */}
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="p-6 rounded-2xl bg-[#1A1410]/35 backdrop-blur-md border border-white/15 space-y-3">
                <h2 className="text-xl font-bold tracking-widest uppercase"
                  style={{ fontFamily: '"Orbitron", sans-serif' }}>What Drove Decisions?</h2>
                {stats.drivers.map((d) => (
                  <div key={d.label} className="space-y-1">
                    <div className="flex justify-between text-xs uppercase">
                      <span>{d.label}</span><span>{d.count} ({d.pct}%)</span>
                    </div>
                    <div className="h-2.5 rounded-full bg-white/10 overflow-hidden">
                      <div className="h-full bg-[#CFA268]" style={{ width: `${d.pct}%` }} />
                    </div>
                  </div>
                ))}
              </div>

              <div className="p-6 rounded-2xl bg-[#1A1410]/35 backdrop-blur-md border border-white/15 space-y-3">
                <h2 className="text-xl font-bold tracking-widest uppercase"
                  style={{ fontFamily: '"Orbitron", sans-serif' }}>Preferred vs. Affordable</h2>
                {stats.affords.map((a) => (
                  <div key={a.label} className="space-y-1">
                    <div className="flex justify-between text-xs uppercase">
                      <span>{a.label}</span><span>{a.count} ({a.pct}%)</span>
                    </div>
                    <div className="h-2.5 rounded-full bg-white/10 overflow-hidden">
                      <div className="h-full bg-[#D97A5A]" style={{ width: `${a.pct}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-[#1A1410]/35 backdrop-blur-md border border-black/15">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <h2
                  className="text-xl font-bold tracking-widest uppercase text-center"
                  style={{ fontFamily: '"Orbitron", sans-serif' }}
                >
                  Public Reflection Board
                </h2>
                <div className="flex flex-wrap gap-2">
                  <select
                    value={tierFilter}
                    onChange={(e) => setTierFilter(e.target.value)}
                    className="px-3 py-1.5 rounded-full text-xs bg-black/35 backdrop-blur-sm border border-white/15 text-[#F2EAE0]"
                  >
                    <option value="all">All Budgets</option>
                    <option value="60">Lower Class (€60)</option>
                    <option value="100">Middle Class (€100)</option>
                    <option value="300">Higher Class (€300)</option>
                  </select>
                  <select
                    value={driverFilter}
                    onChange={(e) => setDriverFilter(e.target.value)}
                    className="px-3 py-1.5 rounded-full text-xs bg-black/35 backdrop-blur-sm border border-white/15 text-[#F2EAE0]"
                  >
                    <option value="all">All Drivers</option>
                    <option value="Price">Price</option>
                    <option value="Quality">Quality</option>
                    <option value="Authenticity">Authenticity</option>
                    <option value="Emotional Value">Emotional Value</option>
                  </select>
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                {filteredReflections.map((v) => (
                  <div key={v.id} className="p-4 rounded-xl bg-black/30 backdrop-blur-sm border border-[#CFA268]/30">
                    <p className="text-sm mb-2">“{v.why}”</p>
                    <div className="text-xs text-[#B8A996]">€{v.budget} • {v.driver} • {v.afford}</div>
                  </div>
                ))}
                {filteredReflections.length === 0 && (
                  <div className="text-xs text-[#AEAEAE] uppercase">No reflections match those filters yet.</div>
                )}
              </div>
            </div>
          </div>
        
        ) : step === "start" ? (
          <div className="min-h-[70vh] flex items-center justify-center py-8">
            <style>{`
              @keyframes marketplaceDropIn {
                0% {
                  opacity: 0;
                  transform: translateY(-36px) scale(0.97);
                }
                100% {
                  opacity: 1;
                  transform: translateY(0) scale(1);
                }
              }
            `}</style>
            <form
              onSubmit={startSession}
              style={{ animation: "marketplaceDropIn 0.65s cubic-bezier(0.22, 1, 0.36, 1) both" }}
              className="w-full max-w-xl p-8 rounded-2xl bg-[#1A1410]/35 backdrop-blur-md border border-black/15 space-y-5"
            >
              <h2 className="text-xl font-bold tracking-widest uppercase text-center"
  style={{ fontFamily: '"Orbitron", sans-serif' }}
>Welcome to the Marketplace</h2>
              <p className="text-[#AEAEAE] text-center uppercase">
                Enter your name to receive a random budget (€60, €100, or €300).
              </p>
              <input
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                required
                placeholder="Your name..."
                className="w-full p-3 rounded-xl bg-black/35 backdrop-blur-sm border border-white/15 text-center"
              />
              <button
                type="submit"
                className="w-full py-3 rounded-full bg-[#1CCCC5] text-[#14100C] font-medium uppercase"
              >
                Get My Budget & Start 
              </button>
            </form>
          </div>
        ) : (step === "r1" || step === "r2") ? (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-[#1A1410]/35 backdrop-blur-md border border-white/15 flex flex-wrap justify-between items-center gap-3">
              <div>
                <div className="text-xs text-[#B8A996]">{visitor.name} • Category {stationIndex + 1} of {STATIONS.length}</div>
                <div
                  className="text-xl font-bold tracking-widest uppercase text-center"
                  style={{ fontFamily: '"Orbitron", sans-serif' }}
                >
                  {step === "r1" ? "Round 1: Budget Round" : "Round 2: Unlimited Money (∞)"}
                </div>
              </div>
              <div className="text-2xl font-bold text-[#1CCCC5]">
                {step === "r1" ? `€${Math.max(0, visitor.budget - spent(r1))}` : "∞"}
              </div>
            </div>

            {msg && (
              <div className="p-3 rounded-xl bg-[#D97A5A]/20 backdrop-blur-md border border-[#D97A5A] text-sm">
                {msg}
              </div>
            )}

            <div className="p-6 rounded-2xl bg-[#1A1410]/35 backdrop-blur-md border border-white/15 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#1CCCC5] uppercase">
                  Station {currentStation.num} • {currentStation.name}
                </span>
                <span className="text-xs text-[#B8A996]">
                  {activeMap[currentStation.id]
                    ? `Selected: ${activeMap[currentStation.id] === "human" ? currentStation.human.label : currentStation.ai.label}`
                    : "Choose one option"}
                </span>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleChoose(currentStation.id, "human", activeRoundNum)}
                  className={`p-4 rounded-xl text-left border backdrop-blur-sm transition overflow-hidden ${
                    activeMap[currentStation.id] === "human"
                      ? "border-[#7CE8FF] bg-[#D97A5A]/25"
                      : "border-[#D97A5A]/40 bg-black/25"
                  }`}
                >
                  <div className="w-full aspect-[4/3] rounded-lg overflow-hidden mb-3 bg-black/35 border border-white/10">
                    <img
                      src={currentStation.human.image}
                      alt={currentStation.human.label}
                      className="w-full h-full object-cover object-top"
                      onError={(e) => { e.currentTarget.parentElement.style.display = "none"; }}
                    />
                  </div>
                  <div className="text-xs text-[#D97A5A] font-bold">HUMAN</div>
                  <div className="text-lg font-bold">{currentStation.human.label}</div>
                  <div className="text-xl font-bold mt-1">{step === "r1" ? `€${currentStation.human.price}` : "∞"}</div>
                </button>

                <button
                  type="button"
                  onClick={() => handleChoose(currentStation.id, "ai", activeRoundNum)}
                  className={`p-4 rounded-xl text-left border backdrop-blur-sm transition overflow-hidden ${
                    activeMap[currentStation.id] === "ai"
                      ? "border-[#7CE8FF] bg-[#6FB3C8]/25"
                      : "border-[#6FB3C8]/40 bg-black/25"
                  }`}
                >
                  <div className="w-full aspect-[4/3] rounded-lg overflow-hidden mb-3 bg-black/35 border border-white/10">
                    <img
                      src={currentStation.ai.image}
                      alt={currentStation.ai.label}
                      className="w-full h-full object-cover object-top"
                      onError={(e) => { e.currentTarget.parentElement.style.display = "none"; }}
                    />
                  </div>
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
                className="px-5 py-3 rounded-full bg-black/30 backdrop-blur-sm border border-white/20 font-bold disabled:opacity-40"
              >
                ← Back
              </button>
              <button
                type="button"
                onClick={handleNextCategory}
                className="flex-1 py-3 rounded-full bg-[#1CCCC5] text-[#14100C] font-bold"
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
          <div className="p-10 rounded-2xl bg-[#1A1410]/35 backdrop-blur-md border border-black/15 space-y-6">
            <h2 className="text-xl font-bold tracking-widest uppercase"
  style={{ fontFamily: '"Orbitron", sans-serif' }}>Quick Reflection</h2>
            <textarea
              rows={3}
              value={reflection.why}
              onChange={(e) => setReflection({ ...reflection, why: e.target.value })}
              placeholder="1. Why did you pick those options?"
              className="w-full p-3 rounded-xl bg-black/35 backdrop-blur-sm border border-white/15"
            />
            <div className="flex flex-wrap gap-2">
              {["Price", "Quality", "Authenticity", "Emotional Value"].map((d) => (
                <button
                  key={d}
                  onClick={() => setReflection({ ...reflection, driver: d })}
                  className={`px-4 py-2 rounded-full text-xs font-bold border backdrop-blur-sm ${reflection.driver === d ? "bg-[#1CCCC5] text-black border-[#1CCCC5]" : "bg-black/25 border-white/20"}`}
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
                  className={`px-4 py-2 rounded-full text-xs font-bold border backdrop-blur-sm ${reflection.afford === a ? "bg-[#1CCCC5] text-black border-[#1CCCC5]" : "bg-black/25 border-white/20"}`}
                >
                  {a}
                </button>
              ))}
            </div>
            {msg && <div className="text-sm text-[#D97A5A]">{msg}</div>}
            <button onClick={submitReflection} className="w-full py-3 rounded-full bg-[#1CCCC5] text-[#14100C] font-bold uppercase">
              Next: Unlimited Money Round (∞) →
            </button>
          </div>
        ) : (
          <div className="p-6 rounded-2xl bg-[#1A1410]/25 backdrop-blur-md border border-white/15 space-y-4">
            <h2
              className="text-xl font-bold tracking-widest uppercase"
              style={{ fontFamily: '"Orbitron", sans-serif' }}
            >
              Your Comparison
            </h2>

            <div className="p-4 rounded-xl bg-black/25 backdrop-blur-sm border border-[#D97A5A]/40 space-y-1">
              <div className="text-xs font-bold uppercase tracking-wider text-[#D97A5A]">
                Money-Guilt Receipt
              </div>
              <p className="text-sm text-[#F2EAE0]">
                You saved <strong>€{guiltReceipt.savedByAi}</strong> in Round 1 by picking AI
                {guiltReceipt.gaveUpHumans.length > 0
                  ? ` — giving up ${guiltReceipt.gaveUpHumans.join(", ")}.`
                  : " — you kept every human option!"}
              </p>
            </div>

            {STATIONS.map((s) => (
              <div key={s.id} className="flex justify-between py-2 border-b border-white/10 text-sm">
                <span className="font-bold">{s.name}</span>
                <span>R1: {r1[s.id]} → R2: {r2[s.id]}</span>
              </div>
            ))}
            <button
              onClick={() => { window.location.hash = "#results"; }}
              className="w-full py-3 rounded-full bg-[#1CCCC5] text-[#14100C] font-bold uppercase"
            >
              Open Live Results Wall 
            </button>
          </div>
        )}
      </div>
    </div>
  );
}