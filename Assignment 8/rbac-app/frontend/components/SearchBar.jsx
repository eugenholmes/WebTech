function SearchBar({ onSearch }) {
  const [input, setInput] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => onSearch(input), 400);
    return () => clearTimeout(timer);
  }, [input]);
  return <input placeholder="Tìm theo họ tên, email (tối thiểu 2 ký tự)…" value={input} onChange={(e) => setInput(e.target.value)} />;
}
