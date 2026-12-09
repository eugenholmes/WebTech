function UsersPage({ me, notify, reloadMe }) {
  const [users, setUsers] = useState([]);
  const [meta, setMeta] = useState({ page: 1, limit: 5, totalItems: 0, totalPages: 1 });
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(5);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [roleId, setRoleId] = useState("");
  const [roles, setRoles] = useState([]);
  const [editing, setEditing] = useState(undefined); // undefined: đóng, null: thêm mới, object: sửa
  const [assigning, setAssigning] = useState(null);
  const canReadRoles = can(me, "roles:read");

  const handleError = useCallback(async (err) => {
    if (err.status === 401) return;
    notify("error", err.message);
    if (err.status === 403) { // quyền có thể vừa bị thay đổi -> đồng bộ giao diện
      try { await reloadMe(); } catch (error) {
        if (error.status !== 401) notify("error", error.message);
      }
    }
  }, [notify, reloadMe]);

  const fetchUsers = useCallback(async () => {
    const params = { page, limit, sort: "-createdAt" };
    if (search.trim().length >= 2) params.q = search.trim(); // backend yêu cầu ≥ 2 ký tự
    if (status) params.status = status;
    if (roleId) params.roleId = roleId;
    try {
      const { data } = await api.get("/users", { params });
      setUsers(data.data);
      setMeta(data.meta);
      if (page > data.meta.totalPages) setPage(data.meta.totalPages); // vd. xóa dòng cuối của trang cuối
    } catch (err) {
      handleError(err);
    }
  }, [page, limit, search, status, roleId, handleError]);

  useEffect(() => { fetchUsers(); }, [fetchUsers]);

  // Danh sách role cho bộ lọc và modal
  useEffect(() => {
    if (!canReadRoles) {
      setRoles([]);
      setRoleId("");
      return;
    }
    (async () => {
      try {
        const { data } = await api.get("/roles", { params: { limit: 100 } });
        setRoles(data.data);
      } catch (err) { handleError(err); }
    })();
  }, [canReadRoles, handleError]);

  // Đổi bộ lọc / số dòng -> quay về trang 1
  const changeFilter = (setter) => (value) => { setter(value); setPage(1); };

  const toggleLock = async (user) => {
    // TODO: PATCH /users/:id { status: "locked" | "active" }, thông báo, fetchUsers()
    try {
      const status = user.status === "locked" ? "active" : "locked";
      await api.patch(`/users/${user.id}`, { status });
      notify("success", status === "locked" ? "Đã khóa người dùng." : "Đã mở khóa người dùng.");
      await fetchUsers();
    } catch (err) {
      await handleError(err);
      if (err.status === 404) await fetchUsers();
    }
  };

  const deleteUser = async (user) => {
    if (!window.confirm(`Bạn có chắc muốn xóa "${user.fullName}"?`)) return;
    // TODO: DELETE /users/:id (204, không có body), thông báo, fetchUsers()
    try {
      await api.delete(`/users/${user.id}`);
      notify("success", "Đã xóa người dùng.");
      await fetchUsers();
    } catch (err) {
      await handleError(err);
      if (err.status === 404) await fetchUsers();
    }
  };

  const handleModalError = async (err) => {
    await handleError(err);
    if (err.status === 404) {
      setEditing(undefined);
      await fetchUsers();
    }
  };

  return (
    <div>
      <div className="toolbar">
        <SearchBar onSearch={changeFilter(setSearch)} />
        {/* TODO: select trạng thái, select vai trò (khi có roles:read), nút Thêm (khi có users:create) */}
        <select aria-label="Lọc theo trạng thái" value={status} onChange={(e) => changeFilter(setStatus)(e.target.value)}>
          <option value="">Tất cả trạng thái</option>
          <option value="active">Hoạt động</option>
          <option value="locked">Đã khóa</option>
        </select>
        {can(me, "roles:read") && (
          <select aria-label="Lọc theo vai trò" value={roleId} onChange={(e) => changeFilter(setRoleId)(e.target.value)}>
            <option value="">Tất cả vai trò</option>
            {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        )}
        {can(me, "users:create") && <button className="primary" onClick={() => setEditing(null)}>+ Thêm người dùng</button>}
      </div>
      <div className="table-scroll">
        <UserTable users={users} me={me} offset={(meta.page - 1) * meta.limit}
          onEdit={setEditing} onAssign={setAssigning} onToggleLock={toggleLock} onDelete={deleteUser} />
      </div>
      <Pagination meta={meta} limit={limit} onPageChange={setPage} onLimitChange={changeFilter(setLimit)} />
      {editing !== undefined && (
        <UserModal user={editing} roles={roles} me={me} notify={notify} onError={handleModalError}
          onClose={() => setEditing(undefined)} onSaved={() => { setEditing(undefined); fetchUsers(); }} />
      )}
      {assigning && (
        <RoleAssignModal user={assigning} roles={roles} me={me} notify={notify}
          onClose={() => setAssigning(null)} onSaved={async (needsReload) => {
            setAssigning(null);
            if (needsReload || sameId(assigning.id, me.id)) {
              try { await reloadMe(); } catch (err) {
                if (err.status !== 401) notify("error", err.message);
              }
            }
            if (getToken()) await fetchUsers();
          }} />
      )}
    </div>
  );
}
