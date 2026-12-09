function App() {
  const [me, setMe] = useState(null);
  const [checking, setChecking] = useState(!!getToken());
  const [tab, setTab] = useState("users");
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  const notify = useCallback((type, text) => {
    setToast({ type, text });
    clearTimeout(toastTimer.current); // hủy hẹn giờ của thông báo trước
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  }, []);

  const loadMe = useCallback(async () => {
    const { data } = await api.get("/me");
    setMe(data);
    return data;
  }, []);

  // Còn token trong sessionStorage (F5 trang) -> thử lấy lại /me
  useEffect(() => {
    if (!getToken()) return;
    loadMe().catch(() => {}).finally(() => setChecking(false));
  }, [loadMe]);

  // Interceptor báo 401 -> về màn hình đăng nhập
  useEffect(() => {
    const onExpired = () => { setMe(null); notify("error", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại."); };
    window.addEventListener("auth:expired", onExpired);
    return () => window.removeEventListener("auth:expired", onExpired);
  }, [notify]);

  const logout = () => { setToken(null); setMe(null); };

  if (checking) return <div className="container">Đang tải…</div>;

  const tabs = [
    can(me, "users:read") && { key: "users", label: "Người dùng" },
    can(me, "roles:read") && { key: "roles", label: "Vai trò" },
    me && { key: "me", label: "Hồ sơ của tôi" },
  ].filter(Boolean);
  const current = tabs.some((t) => t.key === tab) ? tab : tabs[0]?.key;

  return (
    <div className="container">
      {!me ? (
        <LoginPage onLoggedIn={loadMe} />
      ) : (
        <>
          <Header me={me} logout={logout} />
          <Tabs tabs={tabs} current={current} setTab={setTab} />
          {current === "users" && <UsersPage me={me} notify={notify} reloadMe={loadMe} />}
          {current === "roles" && <RolesPage me={me} notify={notify} reloadMe={loadMe} />}
          {current === "me" && <MyProfile me={me} />}
        </>
      )}
      <Toast toast={toast} />
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(<App />);
