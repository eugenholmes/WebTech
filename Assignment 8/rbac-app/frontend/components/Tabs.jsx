function Tabs({ tabs, current, setTab }) {
  return (
    <div className="tabs">
      {tabs.map((t) => (
        <button key={t.key} className={current === t.key ? "active" : ""} onClick={() => setTab(t.key)}>{t.label}</button>
      ))}
    </div>
  );
}
